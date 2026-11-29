// @vitest-environment jsdom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Quick } from './Quick';

function show() {
  const outer = document.createElement('div');
  document.body.append(outer);
  const shadow = outer.attachShadow({ mode: 'open' });
  const onClose = vi.fn();
  act(() => {
    render(<Quick tweetId="1" theme="dark" categories={[]} initial={[]} onClose={onClose} />, shadow);
  });
  return { onClose };
}

function scrollTo(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true, writable: true });
  document.dispatchEvent(new Event('scroll'));
}

beforeEach(() => {
  vi.useFakeTimers();
  scrollTo(1000);
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('Quick', () => {
  it('stays open while the scroll that was going on when it opened settles', () => {
    const { onClose } = show();
    for (let i = 1; i <= 8; i++) {
      vi.advanceTimersByTime(40);
      scrollTo(1000 - i * 120);
    }
    expect(onClose).not.toHaveBeenCalled();
  });

  it('stays open for the small moves X makes to the page on its own', () => {
    const { onClose } = show();
    vi.advanceTimersByTime(2000);
    scrollTo(1020);
    scrollTo(990);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('goes away once the user scrolls the page on', () => {
    const { onClose } = show();
    vi.advanceTimersByTime(40);
    scrollTo(700); // still settling
    vi.advanceTimersByTime(2000);
    scrollTo(600);
    expect(onClose).toHaveBeenCalled();
  });

  it('goes away during a slow scroll made after it opened', () => {
    const { onClose } = show();
    vi.advanceTimersByTime(2000);
    for (let i = 1; i <= 5; i++) {
      vi.advanceTimersByTime(30);
      scrollTo(1000 + i * 20);
    }
    expect(onClose).toHaveBeenCalled();
  });

  it('goes away on Escape and on a press elsewhere', () => {
    const { onClose } = show();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
