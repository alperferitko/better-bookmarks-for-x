import { installInterceptor } from '@/lib/x/interceptor';

// Runs in the page's own JavaScript world so it can see the responses X's web
// app receives. It only copies and forwards; see lib/x/interceptor.ts.
// It starts before the HTML is parsed, because the new web client streams its
// first page inside inline scripts that are gone once they have run (lib/x/ssr.ts).
// The new client calls api.x.com from this x.com page, so no other match is needed.
export default defineContentScript({
  matches: ['*://x.com/*', '*://twitter.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installInterceptor(window, (message) => window.postMessage(message, window.location.origin));
  },
});
