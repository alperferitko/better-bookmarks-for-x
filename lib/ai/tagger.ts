import { db } from '../db';
import { addToCategory, createCategory, listCategories, normalizeName, setTagStatus, setTags } from '../repo';
import { getSettings, type Provider, type Settings, setSettings } from '../settings';
import { DEFAULT_MODELS } from './models';
import type { Bookmark } from '../types';
import { classifyWithAnthropic } from './anthropic';
import { classifyWithGemini, classifyWithOpenAi } from './others';
import { AiError, type AiErrorKind, type AiRequest, type AiResult, type Classifier } from './prompt';

export const BATCH = 15;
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

async function nextBatch(): Promise<{ posts: Bookmark[]; categories: string[] }> {
  const pending = await db.bookmarks.where('tagStatus').equals('pending').toArray();
  const posts = pending
    .filter((b) => !b.incomplete)
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, BATCH);
  return { posts, categories: (await listCategories()).map((c) => c.name) };
}

/** Writes one batch of answers to the archive. A post the service skipped is not asked about again. */
export async function applyResults(ids: string[], results: AiResult[]): Promise<void> {
  const byId = new Map(results.map((r) => [r.id, r]));
  for (const id of ids) {
    const result = byId.get(id);
    if (!result) continue;
    await setTags(id, result.tags, 'ai');
    if (!result.category) continue;
    const categories = await listCategories();
    const known = categories.some((c) => normalizeName(c.name) === normalizeName(result.category));
    if (!known && categories.length >= MAX_CATEGORIES) continue;
    try {
      const category = await createCategory(result.category);
      // Never moves a post the user (or an earlier run) already filed.
      await addToCategory([id], category.id, 'ai');
    } catch {
      // An unusable name: the post keeps its tags and stays uncategorized.
    }
  }
  await setTagStatus(
    ids.filter((id) => byId.has(id)),
    'done',
  );
  await setTagStatus(
    ids.filter((id) => !byId.has(id)),
    'error',
  );
}

type Scope = <T>(account: unknown, work: () => Promise<T>) => Promise<T>;

/**
 * Tags and files the posts that have not been looked at yet, a batch at a
 * time, for as long as there are any. The archive is only held while reading
 * a batch and while writing its answers, never while waiting for the service.
 */
export function createTagger(scope: Scope, run: Classify = classify) {
  const running = new Set<string>();

  async function loop(account: string): Promise<void> {
    for (;;) {
      const settings = await getSettings();
      if (!settings.autoTag || !isConnected(settings)) return;
      const { posts, categories } = await scope(account, nextBatch);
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
      return loop(account).finally(() => running.delete(account));
    },
  };
}
