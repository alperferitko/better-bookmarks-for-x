// @vitest-environment jsdom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@/lib/settings';
import type { ImportOutcome } from '@/lib/x/import';
import { Setup, type SetupStep } from './Setup';

const { apiKey: _key, ...rest } = DEFAULT_SETTINGS;
const settings = { ...rest, hasApiKey: false, aiConnected: false };

function show(step: SetupStep, first: boolean, outcome: Promise<ImportOutcome> = new Promise(() => {})) {
  const host = document.createElement('div');
  document.body.append(host);
  const spies = { onAnswered: vi.fn(), onClose: vi.fn(), run: vi.fn(() => outcome), stop: vi.fn() };
  act(() => {
    render(
      <Setup
        step={step}
        first={first}
        settings={settings}
        total={1234}
        progress={{ pending: 0, done: 0 }}
        importer={{ run: spies.run, stop: spies.stop }}
        onAnswered={spies.onAnswered}
        onClose={spies.onClose}
      />,
      host,
    );
  });
  const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === label)!;
  const click = (label: string) => act(() => button(label).click());
  return { host, spies, button, click };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Setup', () => {
  it('asks once whether to bring every bookmark in, and says what that means', () => {
    const { host } = show('intro', true);
    const text = host.textContent!;
    expect(text).toContain('one-time step');
    expect(text).toContain('does not say in advance how many');
    expect(text).toContain('about a minute per 1,000');
    expect(text).toContain('No password, no login');
    expect(text).toContain('No AI service is ever used behind your back');
    // The first question has to be answered; it cannot be dismissed unseen.
    expect(host.querySelector('.modal-close')).toBeNull();
  });

  it('“Not now” records the answer and imports nothing', () => {
    const { spies, click } = show('intro', true);
    click('Not now');
    expect(spies.onAnswered).toHaveBeenCalledOnce();
    expect(spies.onClose).toHaveBeenCalledOnce();
    expect(spies.run).not.toHaveBeenCalled();
  });

  it('asks about AI sorting before the first import, with nothing chosen by default', () => {
    const { host, spies, click } = show('intro', true);
    click('Import all my bookmarks');
    expect(spies.onAnswered).toHaveBeenCalledOnce();
    expect(spies.run).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Sort them automatically? (optional)');
    expect(host.textContent).toContain('straight from your browser to the service');
    expect(host.querySelector('select')!.value).toBe('');
    expect(host.querySelector('input[type="password"]')).toBeNull();
  });

  it('never shows the browser a password field, so the key is not offered to the password manager', () => {
    const { host } = show('ai', false);
    const select = host.querySelector('select')!;
    act(() => {
      select.value = 'openai';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.querySelector('input[type="password"]')).toBeNull();
    expect(host.querySelector('input.secret')!.getAttribute('autocomplete')).toBe('off');
  });

  it('started again from the settings, it imports straight away and reports the result', async () => {
    let finish!: (outcome: ImportOutcome) => void;
    const { host, spies, click, button } = show('intro', false, new Promise((resolve) => (finish = resolve)));
    click('Import all my bookmarks');
    expect(spies.run).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('Importing… 1,234 bookmarks so far');
    expect(button('Close')).toBeUndefined();
    click('Stop');
    expect(spies.stop).toHaveBeenCalled();
    await act(async () => finish('paused'));
    expect(host.textContent).toContain('X asked for a pause after 1,234 bookmarks');
    expect(button('Continue importing')).toBeDefined();
  });
});
