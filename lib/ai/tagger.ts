import { db } from '../db';
import { addToCategory, createCategory, listCategories, normalizeName, setCategoryIcon, setTagStatus, setTags } from '../repo';
import { getSettings, type Provider, type Settings, setSettings } from '../settings';
import type { Bookmark } from '../types';
import { classifyWithAnthropic } from './anthropic';
import { DEFAULT_MODELS } from './models';
import { classifyWithGemini, classifyWithOpenAi } from './others';
import { AiError, type AiErrorKind, type AiRequest, type AiResult, type Classifier, NSFW_CATEGORY } from './prompt';

export const BATCH = 15;
/** Batches sent at the same time. More is faster but meets the services' limits sooner. */
export const PARALLEL = 2;
/** The AI may add categories, but not without end. */
export const MAX_CATEGORIES = 40;

const CLIENTS: Record<Provider, Classifier> = {
  anthropic: classifyWithAnthropic,
  openai: classifyWithOpenAi,
  gemini: classifyWithGemini,
  custom: classifyWithOpenAi,
};

export type Classify = (settings: Settings, request: AiRequest) => Promise<AiResult[]>;

/** Sends one batch to the service the user connected. */
export const classify: Classify = (settings, request) => {
  const provider = settings.provider;
  if (!provider || (!settings.apiKey && provider !== 'custom')) return Promise.reject(new AiError('auth'));
  const model = settings.model || DEFAULT_MODELS[provider];
  if (!model) return Promise.reject(new AiError('other', 'No model chosen'));
  return CLIENTS[provider]({ apiKey: settings.apiKey ?? '', model, baseUrl: provider === 'custom' ? settings.customBaseUrl : null, effort: settings.effort }, request);
};

export const isConnected = (settings: Settings): boolean =>
  settings.provider !== null && (Boolean(settings.apiKey) || (settings.provider === 'custom' && Boolean(settings.customBaseUrl)));

/** Checks the connection with one tiny request, so a wrong key is found before a long run. */
export async function testConnection(run: Classify = classify): Promise<{ result: 'ok' | AiErrorKind; detail: string | null }> {
  try {
    await run(await getSettings(), { posts: [{ id: '1', author: 'test', text: 'A quick test post about typography.' }], categories: [], language: 'en' });
    return { result: 'ok', detail: null };
  } catch (error) {
    if (error instanceof AiError) return { result: error.kind, detail: error.message === error.kind ? null : error.message };
    return { result: 'other', detail: error instanceof Error ? error.message : String(error) };
  }
}

/** Files posts under the category for adult content, which is made the first time it is needed. */
async function fileAsNsfw(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const category = await createCategory(NSFW_CATEGORY);
  await addToCategory(ids, category.id, 'ai');
}

/**
 * The next posts to send, none of them already on their way. Posts X itself
 * marks as sensitive are never sent to an AI service: they are filed here, in
 * the browser, and that is the end of it.
 */
async function nextBatch(claimed: Set<string>): Promise<{ posts: Bookmark[]; categories: string[] }> {
  const pending = (await db.bookmarks.where('tagStatus').equals('pending').toArray()).filter((b) => !b.incomplete);
  const sensitive = pending.filter((b) => b.sensitive).map((b) => b.id);
  if (sensitive.length > 0) {
    await fileAsNsfw(sensitive);
    await setTagStatus(sensitive, 'skipped');
  }
  const posts = pending
    .filter((b) => !b.sensitive && !claimed.has(b.id))
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, BATCH);
  for (const post of posts) claimed.add(post.id);
  return { posts, categories: (await listCategories()).map((c) => c.name).filter((name) => name !== NSFW_CATEGORY) };
}

/** Writes one batch of answers to the archive, a post at a time. A post the service skipped is not asked about again. */
export async function applyResults(ids: string[], results: AiResult[]): Promise<void> {
  const byId = new Map(results.map((r) => [r.id, r]));
  for (const id of ids) {
    const result = byId.get(id);
    if (!result) continue;
    await setTags(id, result.tags, 'ai');
    if (result.nsfw) {
      await fileAsNsfw([id]);
    } else if (result.category && normalizeName(result.category) !== normalizeName(NSFW_CATEGORY)) {
      const categories = await listCategories();
      const known = categories.some((c) => normalizeName(c.name) === normalizeName(result.category));
      if (known || categories.length < MAX_CATEGORIES) {
        try {
          const category = await createCategory(result.category);
          // A category the AI just made starts with the emoji it suggested, so it is easy to tell apart.
          if (!known && !category.icon && result.emoji) await setCategoryIcon(category.id, result.emoji).catch(() => {});
          // Never moves a post the user (or an earlier run) already filed.
          await addToCategory([id], category.id, 'ai');
        } catch {
          // An unusable name: the post keeps its tags and stays uncategorized.
        }
      }
    }
    await setTagStatus([id], 'done');
  }
  await setTagStatus(
    ids.filter((id) => !byId.has(id)),
    'error',
  );
}

type Scope = <T>(account: unknown, work: () => Promise<T>) => Promise<T>;

/**
 * Tags and files the posts that have not been looked at yet, a few batches at
 * a time, for as long as there are any. The archive is only held while reading
 * a batch and while writing its answers, never while waiting for the service.
 */
export function createTagger(scope: Scope, run: Classify = classify) {
  const running = new Set<string>();

  async function worker(account: string, claimed: Set<string>, state: { stopped: boolean; picking: Promise<unknown> }): Promise<void> {
    while (!state.stopped) {
      const settings = await getSettings();
      if (!settings.autoTag || !isConnected(settings)) return;
      // One worker picks at a time, whatever the scope allows, so no post or category is made twice.
      const pick = state.picking.then(() => scope(account, () => nextBatch(claimed)));
      state.picking = pick.catch(() => {});
      const { posts, categories } = await pick;
      if (posts.length === 0) return;
      const ids = posts.map((p) => p.id);
      let results: AiResult[];
      try {
        results = await run(settings, {
          language: settings.language,
          categories,
          posts: posts.map((p) => ({ id: p.id, author: p.author.name, text: p.translation?.text ?? p.text })),
        });
      } catch (error) {
        const kind = error instanceof AiError ? error.kind : 'other';
        if (kind === 'refused') {
          // The service will not look at this batch; do not ask again.
          await scope(account, () => setTagStatus(ids, 'skipped'));
          continue;
        }
        state.stopped = true;
        await setSettings({ taggerError: kind, taggerDetail: error instanceof Error && error.message !== kind ? error.message.slice(0, 300) : null });
        return;
      }
      await scope(account, () => applyResults(ids, results));
      if (settings.taggerError !== null) await setSettings({ taggerError: null, taggerDetail: null });
    }
  }

  return {
    /** Starts a run for an account unless one is already going. */
    start(account: string): Promise<void> {
      if (running.has(account)) return Promise.resolve();
      running.add(account);
      const claimed = new Set<string>();
      const state = { stopped: false, picking: Promise.resolve() as Promise<unknown> };
      return Promise.all(Array.from({ length: PARALLEL }, () => worker(account, claimed, state)))
        .then(() => {})
        .finally(() => running.delete(account));
    },
  };
}
