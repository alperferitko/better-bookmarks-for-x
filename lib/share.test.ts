import { describe, expect, it } from 'vitest';
import { cleanShare, decodeShare, encodeShare, MAX_SHARED, payloadFromHash, shareId, shareLink, syndicationUrl, tweetFromSyndication, keepShare, takeShare } from './share';

const category = { name: 'Landing pages', icon: '🎨', by: { handle: 'someone', name: 'Some One' }, ids: ['1859000000000000001', '1859000000000000002'] };

describe('share links', () => {
  it('carries a category through a link and back', async () => {
    const payload = await encodeShare(category);
    expect(payload).toMatch(/^[\w-]+$/);
    const link = shareLink(payload);
    expect(link.startsWith('https://x.com/i/bookmarks#bbx=')).toBe(true);
    expect(await decodeShare(payloadFromHash(new URL(link).hash)!)).toEqual(category);
  });

  it('stays short enough to send: about a dozen characters a post', async () => {
    const ids = Array.from({ length: MAX_SHARED }, (_, i) => String(1859000000000000000n + BigInt(i * 7919_000_000)));
    const payload = await encodeShare({ name: 'Big', ids });
    expect(payload.length).toBeLessThan(MAX_SHARED * 14);
    expect((await decodeShare(payload))!.ids).toEqual(ids);
  });

  it('packs the ids as numbers: about 11 characters a post, even for ids that do not compress', async () => {
    let seed = 7n;
    const ids = Array.from({ length: 100 }, () => String(1_700_000_000_000_000_000n + (seed = (seed * 6364136223846793005n + 1442695040888963407n) % 2n ** 60n)));
    const payload = await encodeShare({ name: 'Yazılım', ids });
    expect(payload.length).toBeLessThan(100 * 11 + 40);
    expect((await decodeShare(payload))!.ids).toEqual(ids);
  });

  it('still opens a link made in the older form', async () => {
    const json = JSON.stringify({ v: 1, n: 'Old', p: '1859000000000000001,1859000000000000002' });
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    const payload = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(await decodeShare(payload)).toEqual({ name: 'Old', ids: ['1859000000000000001', '1859000000000000002'] });
  });

  it('leads to the post that introduces the extension once there is one, and still opens', async () => {
    const payload = await encodeShare(category);
    const link = shareLink(payload, '1990000000000000001');
    expect(link.startsWith('https://x.com/i/status/1990000000000000001#bbx=')).toBe(true);
    expect(await decodeShare(payloadFromHash(new URL(link).hash)!)).toEqual(category);
    expect(shareLink(payload, null).startsWith('https://x.com/i/bookmarks#bbx=')).toBe(true);
  });

  it('shares no picture, only an emoji', () => {
    expect(cleanShare({ name: 'A', ids: ['1'], icon: 'data:image/webp;base64,AAAA' })!.icon).toBeUndefined();
    expect(cleanShare({ name: 'A', ids: ['1'], icon: 'https://evil.example/x.png' })!.icon).toBeUndefined();
    expect(cleanShare({ name: 'A', ids: ['1'], icon: '🚀' })!.icon).toBe('🚀');
  });

  it('keeps only real post ids, a plain name and a real handle from a link', () => {
    const clean = cleanShare({
      name: '  <b>Hi</b>\n there ' + 'x'.repeat(200),
      ids: ['12', 'abc', '12', '9'.repeat(30), 5, '34'],
      by: { handle: 'not a handle!', name: 'N' },
    })!;
    expect(clean.ids).toEqual(['12', '34']);
    expect(clean.name.startsWith('<b>Hi</b> there x')).toBe(true);
    expect([...clean.name]).toHaveLength(60);
    expect(clean.by).toBeUndefined();
    expect(cleanShare({ name: '', ids: ['1'] })).toBeNull();
    expect(cleanShare({ name: 'A', ids: [] })).toBeNull();
  });

  it('cuts a list that is too long for a link', () => {
    const ids = Array.from({ length: MAX_SHARED + 50 }, (_, i) => String(1000 + i));
    expect(cleanShare({ name: 'A', ids })!.ids).toHaveLength(MAX_SHARED);
  });

  it('reads nothing from a broken or hostile link', async () => {
    expect(await decodeShare('')).toBeNull();
    expect(await decodeShare('not/base64!')).toBeNull();
    expect(await decodeShare('AAAAAAAAAAAAAAAA')).toBeNull();
    expect(await decodeShare('a'.repeat(50_000))).toBeNull();
    expect(payloadFromHash('#other=1')).toBeNull();
    expect(payloadFromHash('#bbx=')).toBeNull();
  });

  it('gives the same link the same name', async () => {
    const payload = await encodeShare(category);
    expect(shareId(payload)).toBe(shareId(payload));
    expect(shareId(payload)).not.toBe(shareId(await encodeShare({ ...category, name: 'Other' })));
  });
});

describe('shared posts', () => {
  it('asks X’s public service with the token it expects', () => {
    expect(syndicationUrl('20')).toBe('https://cdn.syndication.twimg.com/tweet-result?id=20&lang=en&token=' + ((20 / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, ''));
  });

  const raw = {
    __typename: 'Tweet',
    id_str: '20',
    text: 'just &amp; setting up https://t.co/abc https://t.co/media',
    display_text_range: [0, 56],
    created_at: '2006-03-21T20:50:14.000Z',
    entities: { urls: [{ url: 'https://t.co/abc', expanded_url: 'https://example.com/page' }] },
    user: { id_str: '12', name: 'jack', screen_name: 'jack', profile_image_url_https: 'https://pbs.twimg.com/profile_images/1/a_normal.jpg' },
    mediaDetails: [
      { type: 'photo', url: 'https://t.co/media', media_url_https: 'https://pbs.twimg.com/media/a.jpg', original_info: { width: 1200, height: 800 } },
      {
        type: 'video',
        media_url_https: 'https://pbs.twimg.com/thumb/b.jpg',
        original_info: { width: 1280, height: 720 },
        video_info: {
          duration_millis: 14000,
          variants: [
            { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/v.m3u8' },
            { content_type: 'video/mp4', bitrate: 800, url: 'https://video.twimg.com/low.mp4' },
            { content_type: 'video/mp4', bitrate: 2000, url: 'https://video.twimg.com/high.mp4' },
            { content_type: 'video/mp4', bitrate: 9000, url: 'https://evil.example/x.mp4' },
          ],
        },
      },
    ],
    quoted_tweet: { id_str: '19', text: 'quoted', user: { screen_name: 'biz', name: 'Biz' } },
  };

  it('reads a post, its links, pictures, video and the post it quotes', () => {
    const tweet = tweetFromSyndication(raw)!;
    expect(tweet.url).toBe('https://x.com/jack/status/20');
    expect(tweet.text).toBe('just & setting up https://example.com/page');
    expect(tweet.createdAt).toBe(Date.UTC(2006, 2, 21, 20, 50, 14));
    expect(tweet.media).toEqual([
      { type: 'photo', previewUrl: 'https://pbs.twimg.com/media/a.jpg', width: 1200, height: 800 },
      { type: 'video', previewUrl: 'https://pbs.twimg.com/thumb/b.jpg', width: 1280, height: 720, videoUrl: 'https://video.twimg.com/high.mp4', durationMs: 14000 },
    ]);
    expect(tweet.quoted!.url).toBe('https://x.com/biz/status/19');
    expect(tweet.quoted!.quoted).toBeUndefined();
  });

  it('gives nothing for a deleted post or an answer it does not understand', () => {
    expect(tweetFromSyndication({ __typename: 'TweetTombstone' })).toBeNull();
    expect(tweetFromSyndication(null)).toBeNull();
    expect(tweetFromSyndication({ ...raw, user: { screen_name: '../../evil' } })).toBeNull();
    expect(tweetFromSyndication({ ...raw, mediaDetails: [{ type: 'photo', media_url_https: 'https://evil.example/a.jpg' }] })!.media).toEqual([]);
  });
});

describe('a link X drops while loading', () => {
  const store = () => {
    const kept = new Map<string, string>();
    return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  };

  it('is put aside first and found once', () => {
    const s = store();
    keepShare('#bbx=abcdefgh', s);
    expect(takeShare('', s)).toBe('abcdefgh');
    expect(takeShare('', s)).toBeNull();
  });

  it('prefers the address when it still has the link, and ignores other hashes', () => {
    const s = store();
    keepShare('#somewhere', s);
    expect(takeShare('', s)).toBeNull();
    keepShare('#bbx=old12345', s);
    expect(takeShare('#bbx=new12345', s)).toBe('new12345');
  });

  it('survives a browser without storage', () => {
    const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => {} };
    expect(() => keepShare('#bbx=abcdefgh', broken)).not.toThrow();
    expect(takeShare('#bbx=abcdefgh', broken)).toBe('abcdefgh');
  });
});
