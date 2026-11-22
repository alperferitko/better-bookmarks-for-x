import { installInterceptor } from '@/lib/x/interceptor';

// Runs in the page's own JavaScript world so it can see the responses X's web
// app receives. It only copies and forwards; see lib/x/interceptor.ts.
export default defineContentScript({
  matches: ['*://x.com/*', '*://twitter.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installInterceptor(window, (message) => window.postMessage(message, window.location.origin));
  },
});
