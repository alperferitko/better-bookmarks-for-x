// Turns samples of X's NEW web client (kept in fixtures-raw/new/, never
// committed) into small anonymised fixtures under lib/x/fixtures/new/.
// Structure is kept; ids, names, handles, text and media URLs are replaced,
// with string lengths preserved so X's character offsets stay valid.
//
// Input files (as saved from a browser session on the new client):
//   BookmarkTimeline.json  the response of the first bookmarks page
//   TweetDetail.json       [{op, t}]: TweetResultByRestId and TweetDetail response texts
//   ssr-scripts.json       {scripts[]}: the inline scripts of the server-rendered /i/history
//
// Usage: node scripts/make-fixtures-new.mjs fixtures-raw/new
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { anonymise, pick, pruneMedia, pruneShared, pruneUrls, pruneUser } from './fixture-anon.mjs';

const IN = process.argv[2] ?? 'fixtures-raw/new';
const OUT = 'lib/x/fixtures/new';
mkdirSync(OUT, { recursive: true });
const read = (name) => JSON.parse(readFileSync(`${IN}/${name}`, 'utf8'));

// --- pruning: keep only what the parser reads ------------------------------
// X's GraphQL `id` fields are base64 of the real ids, so they are never kept.

function pruneResult(result) {
  if (!result || typeof result !== 'object') return result;
  if (result.tweet) return { ...pick(result, ['__typename']), tweet: pruneResult(result.tweet) };
  const out = pick(result, ['__typename', 'rest_id']);
  if (result.core?.user_results) out.core = { user_results: { result: pruneUser(result.core.user_results.result) } };
  if (result.details) out.details = pick(result.details, ['full_text', 'created_at_ms', 'display_text_range']);
  if (result.counts) out.counts = pick(result.counts, ['reply_count', 'retweet_count', 'favorite_count', 'quote_count', 'bookmark_count']);
  if (result.legacy) {
    const l = result.legacy;
    out.legacy = pick(l, ['conversation_id_str', 'lang', 'possibly_sensitive']);
    if (l.entities) {
      out.legacy.entities = {
        ...(l.entities.urls ? { urls: l.entities.urls.map((u) => pick(u, ['url', 'expanded_url'])) } : {}),
        ...(l.entities.media ? { media: l.entities.media.map((m) => pick(m, ['url', 'expanded_url'])) } : {}),
      };
    }
  }
  if (Array.isArray(result.media_entities2)) out.media_entities2 = result.media_entities2.map((m) => ({ ...pruneMedia(m), ...pick(m, ['expanded_url']) }));
  if (Array.isArray(result.url_entities)) out.url_entities = pruneUrls(result.url_entities);
  if (result.perspective) out.perspective = pick(result.perspective, ['bookmarked', 'favorited', 'retweeted']);
  pruneShared(result, out);
  for (const key of ['quoted_tweet_results', 'nested_quoted_tweet_results']) {
    if (result[key]?.result) out[key] = { ...pick(result[key], ['rest_id']), result: pruneResult(result[key].result) };
  }
  return out;
}

function pruneContent(c = {}) {
  const content = pick(c, ['__typename', 'display_type', 'cursor_type', 'value', 'stop_on_empty_response']);
  if (c.content) content.content = pruneContent(c.content);
  if (c.tweet_results) content.tweet_results = { ...pick(c.tweet_results, ['rest_id']), result: pruneResult(c.tweet_results.result) };
  if (Array.isArray(c.items)) content.items = c.items.map((i) => ({ entry_id: i.entry_id, item: pruneContent(i.item) }));
  return content;
}

const pruneEntry = (entry) => ({ entry_id: entry.entry_id, sort_index: entry.sort_index, content: pruneContent(entry.content) });

const pruneInstructions = (instructions, keep = () => true) =>
  instructions.map((i) => (i.entries ? { __typename: i.__typename, entries: i.entries.filter(keep).map(pruneEntry) } : pick(i, ['__typename', 'direction'])));

const write = (name, data) => {
  writeFileSync(`${OUT}/${name}.json`, JSON.stringify(data, null, 1) + '\n');
  console.log('wrote', name);
};

// --- fixtures ----------------------------------------------------------------

const rawBookmarks = read('BookmarkTimeline.json');
const bookmarks = anonymise({
  data: { bookmark_timeline_v2: { timeline: { instructions: pruneInstructions(rawBookmarks.data.bookmark_timeline_v2.timeline.instructions) } } },
});
write('bookmarks', bookmarks);

const pages = Object.fromEntries(read('TweetDetail.json').map(({ op, t }) => [op, JSON.parse(t)]));
if (pages.TweetResultByRestId) {
  const r = pages.TweetResultByRestId.data.tweet_result_by_rest_id;
  write('tweet-result', anonymise({ data: { tweet_result_by_rest_id: { rest_id: r.rest_id, result: pruneResult(r.result) } } }));
}
if (pages.TweetDetail) {
  // The post itself, its first few replies, any reply whose text X sent
  // HTML-escaped (&amp; and the like), and the cursor.
  let replies = 0;
  const escaped = (entry) => /&(?:amp|lt|gt);/.test(JSON.stringify(entry));
  const keep = (entry) => !entry.entry_id.startsWith('conversationthread-') || replies++ < 4 || escaped(entry);
  const { threaded_conversation_with_injections_v2: thread, tweet_result_by_rest_id: own } = pages.TweetDetail.data;
  const data = { threaded_conversation_with_injections_v2: { instructions: pruneInstructions(thread.instructions, keep) } };
  // The new client also sends its own, slimmer copy of the opened post (no
  // perspective, no bookmark count) after the entries.
  if (own?.result) data.tweet_result_by_rest_id = { rest_id: own.rest_id, result: pruneResult(own.result) };
  write('tweet-detail', anonymise({ data }));
}

// The server-rendered page: rebuilt in the same streamed form (TanStack Start
// with seroval), carrying the anonymised bookmarks and a made-up viewer, since
// the real scripts also hold the account's settings.
const keys = read('ssr-scripts.json').scripts.flatMap((script) => [...script.matchAll(/kind:0,requestId:\d+,key:"((?:[^"\\]|\\.)*)",name:"(\w+)"/g)]);
const keyOf = (name) => {
  const found = keys.find((m) => m[2] === name);
  return found ? JSON.parse(`"${found[1]}"`) : null;
};
/** A JS string literal the way seroval writes one: JSON quoting, with `<` escaped so no `</script>` can appear. */
const literal = (text) => JSON.stringify(text).replace(/</g, '\\x3C');
const viewerKey = keyOf('viewerQuery') ?? 'viewerQueryId{}';
const bookmarksKey = keyOf('BookmarkTimeline') ?? 'bookmarksQueryId{"count":20,"cursor":null}';
const viewer = { data: { viewer: { user_results: { result: { __typename: 'User', rest_id: '9000000000000000999', core: { name: 'User Name', screen_name: 'viewer_1' } } } } } };
const scripts = [
  `(self.$R=self.$R||{})["tsr"]=[];$_TSR.router=($R=>$R[0]={manifest:void 0,dehydratedData:$R[10]={messagesBeforeDehydration:$R[18]=[` +
    `$R[19]={kind:0,requestId:0,key:${literal(viewerKey)},name:"viewerQuery"},` +
    `$R[23]={kind:1,requestId:0,key:${literal(viewerKey)},result:$R[24]={kind:"Result.Ok",value:${literal(JSON.stringify(viewer))}}},` +
    `$R[25]={kind:0,requestId:2,key:${literal(bookmarksKey)},name:"BookmarkTimeline"}]}})($R["tsr"]);document.currentScript.remove()`,
  `($R=>$R[28].next($R[32]={kind:1,requestId:4,key:"BUZkiYD5wBj-LUHk_OMtTA{}",result:$R[33]={kind:"Result.Ok",value:${literal('{"data":{"viewer":{"get_client_education_flags":[]}}}')}}}))($R["tsr"]);document.currentScript.remove()`,
  `($R=>$R[28].next($R[36]={kind:1,requestId:2,key:${literal(bookmarksKey)},result:$R[37]={kind:"Result.Ok",value:${literal(JSON.stringify(bookmarks))}}}))($R["tsr"]);document.currentScript.remove()`,
];
write('ssr-scripts', { scripts });
