// @vitest-environment jsdom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Media } from '@/lib/types';
import { MediaStrip } from './Media';

const video = (n: number): Media => ({ type: 'video', previewUrl: `https://pbs.twimg.com/${n}.jpg`, videoUrl: `https://video.twimg.com/${n}.mp4`, width: 1280, height: 720, durationMs: 6000 });

let root: HTMLElement;
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  vi.restoreAllMocks();
});

const leave = (from: Element, to: Element | null) => act(() => void from.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: to })));

describe('a video preview among several attachments', () => {
  it('keeps playing while the pointer is on the arrow over it, and stops once it leaves', () => {
    act(() => render(<MediaStrip media={[video(1), video(2)]} />, root));
    const first = root.querySelector('.video')!;
    act(() => void first.dispatchEvent(new MouseEvent('mouseenter')));
    expect(first.getAttribute('data-mode')).toBe('preview');

    const arrow = root.querySelector('.arrow.next')!;
    leave(first, arrow);
    expect(first.getAttribute('data-mode')).toBe('preview');

    leave(arrow, document.body);
    expect(first.getAttribute('data-mode')).toBe('idle');
  });
});
