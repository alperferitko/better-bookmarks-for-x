import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';

// Fixed public key: keeps the extension ID (and therefore the stored archive)
// stable when the unpacked folder moves. The Chrome Web Store assigns its own
// key, so store builds (BBX_STORE=1) leave it out.
const DEV_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAs3ecYCSYqKmFeXyCUp7YZs6SxJ+yjqDiK1DUWLBW6EM4QPRAjIZe0wK7uHgBFvea9UOXWDJ8UVHSeAOejmapilrP2D8WOy+xEojujcClnGv/znFVGQU8KiXhpmTolKxhsR1BPFFgmcnmCN7hFJ+spG3Qop/AqBczF86kkQ32pbMC+8SwKTh2eADaupMjx8reecFkN88akp9u9XpIsUByxT10tag6lg6CPw9/+87qssl8fotnaIXCq04Kian/cyA8D0vcVrmE9f1nhIUu7g++gzdOS06dgH4OnmXDaRx4SYsMo0/tikaCd7rQoBQLL6JD4Fjl4FOKpGgdk36iNUJbcwIDAQAB';

export default defineConfig({
  modules: ['@wxt-dev/i18n/module'],
  vite: () => ({ plugins: [preact()] }),
  manifest: {
    name: '__MSG_app_name__',
    description: '__MSG_app_description__',
    default_locale: 'en',
    permissions: ['storage', 'unlimitedStorage', 'scripting', 'contextMenus'],
    // The last one is X's public "embedded post" service: it shows the posts of a category someone shared.
    host_permissions: ['*://x.com/*', '*://twitter.com/*', 'https://cdn.syndication.twimg.com/*'],
    optional_host_permissions: [
      'https://api.anthropic.com/*',
      'https://api.openai.com/*',
      'https://generativelanguage.googleapis.com/*',
      'http://localhost/*',
      'http://127.0.0.1/*',
    ],
    action: {},
    ...(process.env.BBX_STORE ? {} : { key: DEV_KEY }),
  },
});
