import { render } from 'preact';
import { Archive } from '@/components/Archive';
import { styles } from '@/components/styles';
import { isAccountId } from '@/lib/account-id';
import { chooseAccount } from '@/lib/client';
import { t } from '@/lib/i18n';
import { loadLocale } from '@/lib/locale';
import type { Theme } from '@/lib/ui/model';

// The archive page: the user's archive on a page of the extension's own. It reads
// through the background like the view on x.com does, but needs nothing from x.com,
// so it still works when X has changed its page or is not open at all.

const ACCOUNTS_KEY = 'accounts';
const CHOSEN_KEY = 'bbx-archive-account';

/** The X accounts that have an archive here (see lib/account.ts), the first one seen first. */
async function knownAccounts(): Promise<string[]> {
  const known = (await browser.storage.local.get(ACCOUNTS_KEY))[ACCOUNTS_KEY] as Record<string, string> | undefined;
  return Object.keys(known ?? {}).filter(isAccountId);
}

const themeNow = (): Theme => (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');

/** Posts open on x.com, in a tab of their own. */
const openOnX = (url: string) => {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol === 'https:' && /^(www\.)?(x|twitter)\.com$/.test(hostname)) void browser.tabs.create({ url });
  } catch {
    // Not an address to open.
  }
};

async function main() {
  const app = document.getElementById('app')!;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;';
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = styles;
  root.append(style);
  app.append(host);

  const accounts = await knownAccounts();
  const remembered = localStorage.getItem(CHOSEN_KEY);
  let account = remembered && accounts.includes(remembered) ? remembered : (accounts[0] ?? null);
  chooseAccount(account);

  // The browser's language: there is no X page here to take it from.
  const language = navigator.language || 'en';
  if (account) await loadLocale(language);
  document.documentElement.lang = language;
  document.title = `${t('archive.title')} · ${t('app.name')}`;

  const draw = () =>
    render(
      <Archive
        theme={themeNow()}
        accounts={accounts}
        account={account}
        onAccount={(next) => {
          account = next;
          localStorage.setItem(CHOSEN_KEY, next);
          chooseAccount(next);
          draw();
        }}
        onOpen={openOnX}
      />,
      root,
    );
  draw();
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', draw);
}

void main();
