/**
 * X's new web client renders the first page on the server and streams the
 * answers to its first API calls inside the HTML, as inline scripts (TanStack
 * Start with seroval). The first page of bookmarks, or of a post page, never
 * goes through fetch, so the interceptor reads it here instead.
 *
 * The scripts look like this, with each answer kept as a JS string literal:
 *   $R[19]={kind:0,requestId:2,key:"<queryId>{…variables…}",name:"BookmarkTimeline"}
 *   $R[36]={kind:1,requestId:2,key:"<queryId>{…}",result:$R[37]={kind:"Result.Ok",value:"{\"data\":…}"}}
 * Nothing here runs page code: the literals are decoded by hand.
 */

/** One API answer found in the page. */
export type SsrResponse = {
  requestId: number;
  queryId: string;
  /** The request's variables, as JSON text. */
  variables: string;
  /** X's operation name, when it could be told; null otherwise. */
  name: string | null;
  responseText: string;
};

const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '0': '\0' };

/**
 * Decodes the JS string literal whose opening quote is at `start`. Returns the
 * text and the position just after the closing quote, or null when the literal
 * is not complete (the script is still arriving) or is not one at all.
 */
export function readLiteral(source: string, start: number): { value: string; end: number } | null {
  if (source[start] !== '"') return null;
  const special = /["\\]/g;
  let out = '';
  let i = start + 1;
  while (i < source.length) {
    special.lastIndex = i;
    const next = special.exec(source);
    if (!next) return null;
    out += source.slice(i, next.index);
    i = next.index;
    if (source[i] === '"') return { value: out, end: i + 1 };
    const escaped = escape(source, i + 1);
    if (!escaped) return null;
    out += escaped.text;
    i = escaped.end;
  }
  return null;
}

/** One escape sequence, starting just after its backslash. */
function escape(source: string, at: number): { text: string; end: number } | null {
  const ch = source[at];
  if (ch === undefined) return null;
  if (ch === 'x') return hex(source.slice(at + 1, at + 3), 2, at + 3);
  if (ch === 'u') {
    if (source[at + 1] === '{') {
      const close = source.indexOf('}', at + 2);
      return close < 0 ? null : hex(source.slice(at + 2, close), 0, close + 1);
    }
    return hex(source.slice(at + 1, at + 5), 4, at + 5);
  }
  // A backslash before a line break continues the literal on the next line.
  if (ch === '\r') return { text: '', end: source[at + 1] === '\n' ? at + 2 : at + 1 };
  if (ch === '\n' || ch === '\u2028' || ch === '\u2029') return { text: '', end: at + 1 };
  return { text: ESCAPES[ch] ?? ch, end: at + 1 };
}

function hex(digits: string, length: number, end: number): { text: string; end: number } | null {
  if (!/^[0-9a-fA-F]+$/.test(digits) || (length > 0 && digits.length !== length)) return null;
  const code = parseInt(digits, 16);
  return code > 0x10ffff ? null : { text: String.fromCodePoint(code), end };
}

/** When a response's request was never announced, what it holds still tells which one it is. */
const ROOT_NAMES: Record<string, string> = {
  bookmark_timeline_v2: 'BookmarkTimeline',
  threaded_conversation_with_injections_v2: 'TweetDetail',
  tweet_result_by_rest_id: 'TweetResultByRestId',
};

function nameFromData(responseText: string): string | null {
  const root = /^\s*\{\s*"data"\s*:\s*\{\s*"(\w+)"/.exec(responseText)?.[1];
  return root && Object.hasOwn(ROOT_NAMES, root) ? ROOT_NAMES[root]! : null;
}

const RECORD = /kind:([01]),requestId:(\d+),key:(?=")/g;
const NAME = /,name:(?=")/y;
const RESULT = /,result:(?:\$R\[\d+\]=)?\{kind:"Result\.Ok",value:(?=")/y;

/**
 * Reads the streamed scripts of one page load. It remembers the operation
 * names announced in earlier scripts, and reports every answer once.
 */
export function createSsrReader() {
  const names = new Map<number, string>();
  const queryNames = new Map<string, string>();
  const reported = new Set<number>();

  return {
    /** The answers this script completes. Safe to call again with more of the same script. */
    read(text: string): SsrResponse[] {
      const found: SsrResponse[] = [];
      for (const match of text.matchAll(RECORD)) {
        const requestId = Number(match[2]);
        const key = readLiteral(text, match.index + match[0].length);
        if (!key) continue;
        const brace = key.value.indexOf('{');
        const queryId = brace < 0 ? key.value : key.value.slice(0, brace);
        const variables = brace < 0 ? '{}' : key.value.slice(brace);
        if (match[1] === '0') {
          NAME.lastIndex = key.end;
          const name = NAME.test(text) ? readLiteral(text, NAME.lastIndex) : null;
          if (name && /^\w+$/.test(name.value)) {
            names.set(requestId, name.value);
            queryNames.set(queryId, name.value);
          }
          continue;
        }
        if (reported.has(requestId)) continue;
        RESULT.lastIndex = key.end;
        const value = RESULT.test(text) ? readLiteral(text, RESULT.lastIndex) : null;
        if (!value) continue;
        reported.add(requestId);
        const name = names.get(requestId) ?? queryNames.get(queryId) ?? nameFromData(value.value);
        found.push({ requestId, queryId, variables, name, responseText: value.value });
      }
      return found;
    },
  };
}

type WatchWindow = { document: Document; MutationObserver: typeof MutationObserver; addEventListener: Window['addEventListener'] };

/**
 * Calls back with the text of every inline script the HTML parser adds, until
 * the page has been parsed. X removes these scripts right after they run, so
 * they must be caught as they arrive; a long script can arrive in pieces, so it
 * is read again whenever its text grows.
 * Returns a function that stops watching.
 */
export function watchInlineScripts(win: WatchWindow, onScript: (text: string) => void): () => void {
  const lengths = new WeakMap<Node, number>();
  const visit = (node: Node | null) => {
    if (!node || node.nodeName !== 'SCRIPT' || (node as HTMLScriptElement).src) return;
    const text = node.textContent ?? '';
    if (!text || lengths.get(node) === text.length) return;
    lengths.set(node, text.length);
    onScript(text);
  };
  const handle = (records: MutationRecord[]) => {
    for (const record of records) {
      // A script added, text added to a script, or a script's text growing.
      visit(record.type === 'characterData' ? record.target.parentNode : record.target);
      for (const node of record.addedNodes) visit(node);
    }
  };
  const observer = new win.MutationObserver(handle);
  observer.observe(win.document, { childList: true, subtree: true, characterData: true });
  const stop = () => {
    handle(observer.takeRecords());
    observer.disconnect();
  };
  // Once the HTML is parsed there is nothing more to stream; watching longer would only cost the page.
  win.addEventListener('DOMContentLoaded', () => {
    for (const script of win.document.querySelectorAll('script:not([src])')) visit(script);
    stop();
  });
  return stop;
}
