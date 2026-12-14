import { normalizeName } from '../repo';
import { encodeState, type SyncCategory, type SyncPost, type SyncState, emptyState } from './state';

/** What this computer has now. */
export type LocalView = {
  cats: { id: string; name: string; order: number; icon?: string }[];
  /** Only the posts in this computer's archive. */
  posts: Record<string, { c: string[]; ai: boolean }>;
  /** Categories the user deleted here, and when. One that simply closed because it was empty is not in it. */
  deleted: Record<string, number>;
};

/** What this computer and sync last agreed on: the shared state, and how each post here was filed then. */
export type Base = { state: SyncState; local: Record<string, string[]> };

export type Plan = {
  /** The new shared state: written to sync when it differs from what is there. */
  next: SyncState;
  /** How each post here is filed once the plan is carried out (only the filed ones). */
  local: Record<string, string[]>;
  /** Categories to create here, or to change. */
  putCats: SyncCategory[];
  /** Categories to delete here; `into` is the one with the same name they are merged into. */
  dropCats: { id: string; into?: string }[];
  /** Posts here to file differently. */
  setPosts: Record<string, { c: string[]; ai: boolean }>;
};

/**
 * Before this computer ever synced, what it has counts as older than any change made since:
 * a computer joining keeps nothing from being taken out, and two computers joining add up.
 */
export const SEED = 1;
/** A deleted category is remembered this long, for computers that were away. */
const TOMBSTONE_MS = 90 * 86_400_000;

const isPicture = (icon: string | undefined) => icon?.startsWith('data:') ?? false;
const emojiOf = (icon: string | undefined) => (icon && !isPicture(icon) ? icon : '');
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const unique = (list: string[]) => [...new Set(list)];

/** The newer of two versions; on a tie the one kept is the same on every computer. */
function newerCat(a: SyncCategory | undefined, b: SyncCategory | undefined): SyncCategory | undefined {
  if (!a || !b) return a ?? b;
  if (a.t !== b.t) return a.t > b.t ? a : b;
  if (a.gone !== b.gone) return a.gone ? b : a;
  const key = (c: SyncCategory) => `${c.name}\u0000${c.order}\u0000${c.icon}`;
  return key(a) >= key(b) ? a : b;
}

/** The newer of two filings; two made at the same moment (two computers joining) are added together. */
function newerPost(a: SyncPost | undefined, b: SyncPost | undefined): SyncPost | undefined {
  if (!a || !b) return a ?? b;
  if (a.t !== b.t) return a.t > b.t ? a : b;
  if (sameSet(a.c, b.c)) return a.ai === b.ai ? a : { ...a, ai: false };
  return { c: unique([...a.c, ...b.c]), t: a.t, ai: a.ai && b.ai };
}

/**
 * Three-way merge of this computer, what it last agreed with sync, and what sync holds now.
 * For each category and each post the latest change wins, wherever it was made. Pure: it
 * only says what to do.
 */
export function merge(local: LocalView, base: Base | null, remote: SyncState | null, now: number): Plan {
  const agreed = base?.state ?? emptyState();
  const before = base?.local ?? {};
  const shared = remote ?? emptyState();
  const stamp = base ? now : SEED;

  // --- categories ---
  const here = new Map(local.cats.map((c) => [c.id, c]));
  const cats: Record<string, SyncCategory> = {};
  for (const id of unique([...here.keys(), ...Object.keys(agreed.cats), ...Object.keys(shared.cats), ...Object.keys(local.deleted)])) {
    const a = agreed.cats[id];
    const l = here.get(id);
    let mine: SyncCategory | undefined = a;
    if (l) {
      const fields = { name: l.name, order: l.order, icon: emojiOf(l.icon) };
      if (!a || a.gone || a.name !== fields.name || a.order !== fields.order || a.icon !== fields.icon) mine = { id, ...fields, t: stamp, gone: false };
    } else if (local.deleted[id] !== undefined) {
      const was = a ?? shared.cats[id];
      mine = { id, name: was?.name ?? '', order: was?.order ?? 0, icon: was?.icon ?? '', t: Math.max(local.deleted[id]!, a?.t ?? 0), gone: true };
    }
    const winner = newerCat(mine, shared.cats[id]);
    if (winner) cats[id] = winner;
  }

  // Two computers that each made a category with the same name end up with one: the smaller id.
  const alias: Record<string, string> = {};
  const byName = new Map<string, SyncCategory[]>();
  for (const c of Object.values(cats)) {
    if (c.gone) continue;
    const key = normalizeName(c.name);
    byName.set(key, [...(byName.get(key) ?? []), c]);
  }
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    const survivor = group.reduce((a, b) => (b.id < a.id ? b : a)).id;
    const latest = group.reduce((a, b) => (newerCat(a, b) === b ? b : a));
    for (const c of group) {
      if (c.id === survivor) cats[c.id] = { ...latest, id: survivor };
      else {
        alias[c.id] = survivor;
        cats[c.id] = { ...c, t: latest.t, gone: true };
      }
    }
  }
  const live = (id: string) => cats[id] !== undefined && !cats[id]!.gone;
  const resolve = (list: string[]) => unique(list.map((id) => alias[id] ?? id).filter(live));

  // --- posts ---
  const posts: Record<string, SyncPost> = {};
  const after: Record<string, string[]> = {};
  const setPosts: Plan['setPosts'] = {};
  for (const id of unique([...Object.keys(local.posts), ...Object.keys(agreed.posts), ...Object.keys(shared.posts)])) {
    const l = local.posts[id];
    let mine = agreed.posts[id];
    if (l) {
      const was = before[id];
      // A post that just arrived here unfiled has no say yet: it takes how the other computers filed it.
      const changed = was ? !sameSet(l.c, was) : l.c.length > 0;
      if (changed) mine = { c: l.c, t: stamp, ai: l.ai };
    }
    let winner = newerPost(mine, shared.posts[id]);
    if (winner) {
      winner = { ...winner, c: resolve(winner.c) };
      posts[id] = winner;
    }
    if (!l) continue;
    const c = winner ? winner.c : l.c;
    if (!sameSet(l.c, c) || (winner && c.length > 0 && l.ai !== winner.ai)) setPosts[id] = { c, ai: winner?.ai ?? l.ai };
    if (c.length > 0) after[id] = c;
  }

  // --- what to change here ---
  const filedHere = new Set(Object.values(after).flat());
  const putCats: SyncCategory[] = [];
  for (const c of Object.values(cats)) {
    if (c.gone) continue;
    const l = here.get(c.id);
    if (l) {
      if (l.name !== c.name || l.order !== c.order || (!isPicture(l.icon) && (l.icon ?? '') !== c.icon)) putCats.push(c);
    } else {
      // A category that closed here because it was empty stays closed, unless it changed since or a post here is in it.
      const a = agreed.cats[c.id];
      if (!a || a.gone || c.t > a.t || filedHere.has(c.id)) putCats.push(c);
    }
  }
  const dropCats = local.cats.filter((c) => !live(c.id)).map((c) => (alias[c.id] ? { id: c.id, into: alias[c.id] } : { id: c.id }));

  for (const [id, c] of Object.entries(cats)) if (c.gone && now - c.t > TOMBSTONE_MS && c.t !== SEED) delete cats[id];
  return { next: { cats, posts }, local: after, putCats, dropCats, setPosts };
}

/**
 * Leaves out what does not fit in sync storage: first posts taken out of every category, then
 * the ones filed longest ago. They stay filed on every computer; only later changes to them
 * stop travelling.
 */
export function fit(state: SyncState, limit: number): SyncState {
  let text = encodeState(state);
  if (text.length <= limit) return state;
  const posts = { ...state.posts };
  const order = Object.entries(posts).sort(([, a], [, b]) => Number(a.c.length > 0) - Number(b.c.length > 0) || a.t - b.t);
  // Roughly 30 characters a post; drop a batch, then check again.
  let i = 0;
  while (text.length > limit && i < order.length) {
    const batch = Math.max(1, Math.ceil((text.length - limit) / 25));
    for (const [id] of order.slice(i, i + batch)) delete posts[id];
    i += batch;
    text = encodeState({ cats: state.cats, posts });
  }
  return { cats: state.cats, posts };
}
