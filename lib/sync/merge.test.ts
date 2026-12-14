import { describe, expect, it } from 'vitest';
import { type Base, fit, type LocalView, merge, SEED } from './merge';
import { encodeState, type SyncState } from './state';

type Here = { cats: [string, string][]; posts: Record<string, string[]>; deleted?: Record<string, number> };

const view = ({ cats, posts, deleted = {} }: Here): LocalView => ({
  cats: cats.map(([id, name], i) => ({ id, name, order: i })),
  posts: Object.fromEntries(Object.entries(posts).map(([id, c]) => [id, { c, ai: false }])),
  deleted,
});

/** Two computers taking turns with one sync storage, as Chrome would carry it. */
function world() {
  let shared: SyncState | null = null;
  const computer = (here: Here) => {
    let base: Base | null = null;
    return {
      here,
      sync(now: number) {
        const plan = merge(view(here), base, shared, now);
        for (const c of plan.putCats) {
          const at = here.cats.findIndex(([id]) => id === c.id);
          if (at >= 0) here.cats[at] = [c.id, c.name];
          else here.cats.push([c.id, c.name]);
        }
        for (const [id, { c }] of Object.entries(plan.setPosts)) here.posts[id] = c;
        here.cats = here.cats.filter(([id]) => !plan.dropCats.some((d) => d.id === id));
        here.deleted = {};
        base = { state: plan.next, local: plan.local };
        shared = plan.next;
        return plan;
      },
    };
  };
  return { computer, shared: () => shared };
}

describe('category sync', () => {
  it('files a post on the other computer the way it was filed here', () => {
    const w = world();
    const a = w.computer({ cats: [['games', 'games']], posts: { '1': [] } });
    const b = w.computer({ cats: [['games', 'games']], posts: { '1': [] } });
    a.sync(100);
    b.sync(110);
    a.here.posts['1'] = ['games'];
    a.sync(200);
    b.sync(210);
    expect(b.here.posts['1']).toEqual(['games']);
  });

  it('files a post that arrives later, once it is there', () => {
    const w = world();
    const a = w.computer({ cats: [['games', 'games']], posts: { '1': ['games'] } });
    const b = w.computer({ cats: [], posts: {} });
    a.sync(100);
    b.sync(110);
    expect(b.here.cats.map(([id]) => id)).toEqual(['games']);
    b.here.posts['1'] = []; // captured from X, unfiled
    b.sync(120);
    expect(b.here.posts['1']).toEqual(['games']);
  });

  it('lets the latest change win', () => {
    const w = world();
    const a = w.computer({ cats: [['x', 'x'], ['y', 'y']], posts: { '1': ['x'] } });
    const b = w.computer({ cats: [['x', 'x'], ['y', 'y']], posts: { '1': ['x'] } });
    a.sync(100);
    b.sync(110);
    a.here.posts['1'] = ['y'];
    a.sync(200);
    b.here.posts['1'] = [];
    b.sync(300);
    a.sync(310);
    expect(a.here.posts['1']).toEqual([]);
  });

  it('adds up what two computers had before they ever synced', () => {
    const w = world();
    const a = w.computer({ cats: [['x', 'x']], posts: { '1': ['x'], '2': [] } });
    const b = w.computer({ cats: [['y', 'y']], posts: { '1': ['y'], '2': ['y'] } });
    a.sync(100);
    b.sync(110);
    a.sync(120);
    expect(new Set(a.here.posts['1'])).toEqual(new Set(['x', 'y']));
    expect(a.here.posts['2']).toEqual(['y']);
    expect(b.here.posts['1']).toEqual(expect.arrayContaining(['x', 'y']));
  });

  it('makes one category of two with the same name', () => {
    const w = world();
    const a = w.computer({ cats: [['id-b', 'Games']], posts: { '1': ['id-b'] } });
    const b = w.computer({ cats: [['id-a', 'games']], posts: { '2': ['id-a'], '1': [] } });
    a.sync(100);
    b.sync(110);
    a.sync(120);
    expect(a.here.cats.map(([id]) => id)).toEqual(['id-a']);
    expect(b.here.cats.map(([id]) => id)).toEqual(['id-a']);
    expect(a.here.posts['1']).toEqual(['id-a']);
    expect(b.here.posts['1']).toEqual(['id-a']);
  });

  it('deletes a category on the other computer when the user deleted it', () => {
    const w = world();
    const a = w.computer({ cats: [['x', 'x']], posts: { '1': ['x'] } });
    const b = w.computer({ cats: [['x', 'x']], posts: { '1': ['x'] } });
    a.sync(100);
    b.sync(110);
    a.here.cats = [];
    a.here.posts['1'] = [];
    a.here.deleted = { x: 200 };
    a.sync(200);
    b.sync(210);
    expect(b.here.cats).toEqual([]);
    expect(b.here.posts['1']).toEqual([]);
  });

  it('does not delete elsewhere a category that only closed here because it was empty', () => {
    const w = world();
    const a = w.computer({ cats: [['x', 'x']], posts: { '1': ['x'] } });
    const b = w.computer({ cats: [], posts: {} });
    a.sync(100);
    b.sync(110);
    b.here.cats = []; // closed: none of its posts are here yet
    b.sync(120);
    a.sync(130);
    expect(a.here.cats.map(([id]) => id)).toEqual(['x']);
    expect(a.here.posts['1']).toEqual(['x']);
    // and it is not opened again here until one of its posts arrives
    b.sync(140);
    expect(b.here.cats).toEqual([]);
    b.here.posts['1'] = [];
    b.sync(150);
    expect(b.here.cats.map(([id]) => id)).toEqual(['x']);
    expect(b.here.posts['1']).toEqual(['x']);
  });

  it('carries renames', () => {
    const w = world();
    const a = w.computer({ cats: [['x', 'old']], posts: {} });
    const b = w.computer({ cats: [['x', 'old']], posts: {} });
    a.sync(100);
    b.sync(110);
    a.here.cats = [['x', 'new']];
    a.sync(200);
    b.sync(210);
    expect(b.here.cats).toEqual([['x', 'new']]);
  });

  it('changes nothing when nothing changed', () => {
    const w = world();
    const a = w.computer({ cats: [['x', 'x']], posts: { '1': ['x'] } });
    a.sync(100);
    const before = encodeState(w.shared()!);
    const plan = a.sync(200);
    expect(plan.putCats).toEqual([]);
    expect(plan.setPosts).toEqual({});
    expect(encodeState(plan.next)).toBe(before);
  });

  it('counts a computer’s first sync as older than any change', () => {
    const plan = merge(view({ cats: [['x', 'x']], posts: { '1': ['x'] } }), null, null, 500);
    expect(plan.next.posts['1']!.t).toBe(SEED);
  });
});

describe('fit', () => {
  it('leaves out unfiled posts first, then the oldest', () => {
    const state: SyncState = { cats: { x: { id: 'x', name: 'x', order: 0, icon: '', t: 1, gone: false } }, posts: {} };
    for (let i = 0; i < 400; i++) state.posts[String(1000 + i)] = { c: i < 100 ? [] : ['x'], t: i, ai: false };
    const limit = encodeState(state).length - 3000;
    const fitted = fit(state, limit);
    expect(encodeState(fitted).length).toBeLessThanOrEqual(limit);
    expect(fitted.posts['1399']).toBeDefined();
    expect(Object.values(fitted.posts).some((p) => p.c.length === 0)).toBe(false);
  });
});
