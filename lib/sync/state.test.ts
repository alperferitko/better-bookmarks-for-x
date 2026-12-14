import { describe, expect, it } from 'vitest';
import { accountOfKey, decodeState, encodeState, fromChunks, type SyncState, toChunks } from './state';

const state: SyncState = {
  cats: {
    'b-id': { id: 'b-id', name: 'Yapay zekâ | araçlar', order: -2.5, icon: '🤖', t: 1765000000000, gone: false },
    'a-id': { id: 'a-id', name: 'old', order: 0, icon: '', t: 5, gone: true },
  },
  posts: {
    '1866000000000000001': { c: ['b-id'], t: 1765000000001, ai: true },
    '42': { c: [], t: 9, ai: false },
  },
};

describe('sync state', () => {
  it('reads back what it wrote', () => {
    expect(decodeState(encodeState(state))).toEqual({ cats: state.cats, posts: state.posts });
  });

  it('needs nothing escaped, so its size in sync storage is its length', () => {
    const text = encodeState(state);
    expect(JSON.stringify(text).length).toBe(text.length + 2);
  });

  it('turns down text that is not a state', () => {
    expect(decodeState('hello')).toBeNull();
  });

  it('splits into items and puts them back together', () => {
    const big: SyncState = { cats: state.cats, posts: {} };
    for (let i = 0; i < 1000; i++) big.posts[String(1866000000000000000n + BigInt(i))] = { c: ['b-id'], t: 1765000000000 + i, ai: false };
    const text = encodeState(big);
    const items = toChunks('123', text, 'w1');
    expect(Object.keys(items).length).toBeGreaterThan(1);
    for (const [key, value] of Object.entries(items)) expect(key.length + JSON.stringify(value).length).toBeLessThan(8192);
    expect(fromChunks('123', items)).toBe(text);
    expect(fromChunks('999', items)).toBeNull();
  });

  it('waits while only part of a write has arrived', () => {
    const text = 'x'.repeat(20_000);
    const items: Record<string, unknown> = toChunks('123', text, 'new');
    const old = toChunks('123', 'y'.repeat(20_000), 'old');
    items['bbx.123.1'] = old['bbx.123.1'];
    expect(fromChunks('123', items)).toBeUndefined();
    delete items['bbx.123.1'];
    expect(fromChunks('123', items)).toBeUndefined();
  });

  it('knows which account a key is for', () => {
    expect(accountOfKey('bbx.123.0')).toBe('123');
    expect(accountOfKey('settings')).toBeNull();
  });
});
