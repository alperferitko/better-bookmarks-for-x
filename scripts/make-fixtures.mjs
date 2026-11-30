// Turns a raw capture dump (fixtures-raw/dump.json, never committed) into
// small anonymised fixtures under lib/x/fixtures/. Structure is kept exactly;
// ids, names, handles, text and media URLs are replaced, with string lengths
// preserved so X's character offsets stay valid.
//
// This one reads the old web client's captures; scripts/make-fixtures-new.mjs
// does the same for the new client's samples.
//
// Usage: node scripts/make-fixtures.mjs fixtures-raw/dump.json
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { anonymise, pick, pruneMedia, pruneShared, pruneUrls, pruneUser } from './fixture-anon.mjs';

const dump = JSON.parse(readFileSync(process.argv[2] ?? 'fixtures-raw/dump.json', 'utf8'));
const OUT = 'lib/x/fixtures';
mkdirSync(OUT, { recursive: true });

// --- pruning: keep only what the parser reads ------------------------------

function pruneResult(result) {
  if (!result || typeof result !== 'object') return result;
  if (result.tweet) return { ...pick(result, ['__typename']), tweet: pruneResult(result.tweet) };
  const out = pick(result, ['__typename', 'rest_id']);
  if (result.core?.user_results) out.core = { user_results: { result: pruneUser(result.core.user_results.result) } };
  if (result.legacy) {
    const l = result.legacy;
    out.legacy = pick(l, ['id_str', 'conversation_id_str', 'created_at', 'full_text', 'display_text_range', 'user_id_str', 'is_quote_status', 'lang', 'reply_count', 'retweet_count', 'quote_count', 'favorite_count', 'bookmark_count']);
    if (l.entities) {
      out.legacy.entities = {
        ...(l.entities.urls ? { urls: pruneUrls(l.entities.urls) } : {}),
        ...(l.entities.media ? { media: l.entities.media.map((m) => pick(m, ['url', 'indices'])) } : {}),
      };
    }
    if (l.extended_entities?.media) out.legacy.extended_entities = { media: l.extended_entities.media.map(pruneMedia) };
    if (l.retweeted_status_result) out.legacy.retweeted_status_result = { result: pruneResult(l.retweeted_status_result.result) };
  }
  pruneShared(result, out);
  if (result.quoted_status_result?.result) out.quoted_status_result = { result: pruneResult(result.quoted_status_result.result) };
  return out;
}

function pruneEntry(entry) {
  const c = entry.content ?? {};
  const content = pick(c, ['__typename', 'entryType', 'cursorType', 'value']);
  if (c.itemContent) {
    content.itemContent = pick(c.itemContent, ['__typename', 'itemType']);
    if (c.itemContent.promotedMetadata) content.itemContent.promotedMetadata = {};
    if (c.itemContent.tweet_results) content.itemContent.tweet_results = { result: pruneResult(c.itemContent.tweet_results.result) };
  }
  return { entryId: entry.entryId, sortIndex: entry.sortIndex, content };
}

const pruneInstructions = (instructions, keep = () => true) =>
  instructions.map((i) => (i.entries ? { type: i.type, entries: i.entries.filter(keep).map(pruneEntry) } : { type: i.type }));

const write = (name, data) => {
  writeFileSync(`${OUT}/${name}.json`, JSON.stringify(anonymise(data), null, 1) + '\n');
  console.log('wrote', name);
};

// --- fixtures ----------------------------------------------------------------

const body = (operation, urlPart) => {
  const capture = dump.captures.find((c) => c.operation === operation && (!urlPart || c.url.includes(urlPart)));
  return capture ? JSON.parse(capture.responseText) : null;
};

const bookmarks = body('Bookmarks');
if (bookmarks) {
  const timeline = bookmarks.data.bookmark_timeline_v2.timeline;
  write('bookmarks', { data: { bookmark_timeline_v2: { timeline: { instructions: pruneInstructions(timeline.instructions) } } } });
}

const home = body('Timeline', 'HomeTimeline');
if (home) {
  // A small slice: every retweet and promoted entry, plus the first few plain ones.
  let plain = 0;
  const keep = (entry) => {
    const item = entry.content?.itemContent;
    if (!item?.tweet_results) return Boolean(entry.content?.cursorType);
    if (item.promotedMetadata || item.tweet_results.result?.legacy?.retweeted_status_result) return true;
    return plain++ < 4;
  };
  write('home-timeline', { data: { home: { home_timeline_urt: { instructions: pruneInstructions(home.data.home.home_timeline_urt.instructions, keep) } } } });
}

const folders = body('BookmarkFoldersSlice');
if (folders) write('folders-slice', folders);
