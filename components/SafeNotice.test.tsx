// @vitest-environment jsdom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SafeNotice } from './SafeNotice';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('SafeNotice', () => {
  it('says X changed its page, offers the archive and a report the user starts, and can be closed', () => {
    const root = document.createElement('div');
    document.body.append(root);
    const onArchive = vi.fn();
    const onDismiss = vi.fn();
    act(() => render(<SafeNotice theme="dark" onArchive={onArchive} reportUrl="https://github.com/example/issues/new" onDismiss={onDismiss} />, root));
    expect(root.textContent).toContain('X changed its page');
    expect(root.textContent).toContain('Your categories and saved posts are safe');
    const report = root.querySelector('a')!;
    expect(report.getAttribute('href')).toBe('https://github.com/example/issues/new');
    expect(report.getAttribute('target')).toBe('_blank');
    act(() => root.querySelector<HTMLButtonElement>('.pill')!.click());
    expect(onArchive).toHaveBeenCalledTimes(1);
    act(() => root.querySelector<HTMLButtonElement>('.close')!.click());
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
