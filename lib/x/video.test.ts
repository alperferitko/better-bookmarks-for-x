import { describe, expect, it } from 'vitest';
import { pickVideo, pickVideos } from './video';

const v = (size: string, bitrate: number) => ({ content_type: 'video/mp4', bitrate, url: `https://video.twimg.com/a/vid/avc1/${size}/f.mp4` });

describe('the video played in a card', () => {
  it('is the best one at most 720p', () => {
    expect(pickVideo([v('640x360', 832_000), v('1920x1080', 10_368_000), v('1280x720', 2_176_000), v('3840x2160', 25_128_000)])).toContain('1280x720');
    expect(pickVideo([v('720x900', 2_176_000), v('1440x1800', 10_368_000)])).toContain('720x900');
  });

  it('has a sharper copy up to 1080p for the full screen, when there is one', () => {
    const all = [v('640x360', 832_000), v('1280x720', 2_176_000), v('1920x1080', 10_368_000), v('3840x2160', 25_128_000)];
    const got = pickVideos(all);
    expect(got.videoUrl).toContain('1280x720');
    expect(got.videoUrlHd).toContain('1920x1080');
    expect(pickVideos([v('640x360', 832_000), v('1280x720', 2_176_000)])).toEqual({ videoUrl: expect.stringContaining('1280x720') });
  });

  it('is the smallest one when every one is larger', () => {
    expect(pickVideo([v('2160x2160', 25_000_000), v('1080x1080', 8_768_000)])).toContain('1080x1080');
  });

  it('goes by bitrate when the sizes are not in the address, and skips what is not an mp4', () => {
    const plain = (name: string, bitrate: number) => ({ content_type: 'video/mp4', bitrate, url: `https://video.twimg.com/${name}.mp4` });
    expect(pickVideo([plain('high', 9_000_000), plain('mid', 2_000_000), { content_type: 'application/x-mpegURL', url: 'x.m3u8' }])).toContain('mid');
    expect(pickVideo([{ content_type: 'application/x-mpegURL', url: 'x.m3u8' }])).toBeNull();
  });
});
