// Turns a raw capture dump (fixtures-raw/raf-dump.json, never committed) into
// small anonymised fixtures under lib/x/fixtures/. Structure is kept exactly;
// ids, names, handles, text and media URLs are replaced, with string lengths
// preserved so X's character offsets stay valid.
//
// Usage: node scripts/make-fixtures.mjs fixtures-raw/raf-dump.json
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const dump = JSON.parse(readFileSync(process.argv[2] ?? 'fixtures-raw/raf-dump.json', 'utf8'));
const OUT = 'lib/x/fixtures';
mkdirSync(OUT, { recursive: true });

// --- pruning: keep only what the parser reads ------------------------------

const pick = (obj, keys) => {
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  for (const key of keys) if (obj[key] !== undefined) out[key] = obj[key];
  return out;
};

function pruneUser(user) {
  if (!user) return user;
  return {
    ...pick(user, ['__typename', 'rest_id']),
    ...(user.core ? { core: pick(user.core, ['name', 'screen_name']) } : {}),
    ...(user.avatar ? { avatar: pick(user.avatar, ['image_url']) } : {}),
    ...(user.legacy ? { legacy: pick(user.legacy, ['name', 'screen_name', 'profile_image_url_https']) } : {}),
  };
}

function pruneMedia(media) {
  return {
    ...pick(media, ['type', 'url', 'indices', 'media_url_https']),
    ...(media.original_info ? { original_info: pick(media.original_info, ['width', 'height']) } : {}),
    ...(media.video_info
      ? {
          video_info: {
            ...pick(media.video_info, ['duration_millis', 'aspect_ratio']),
            variants: media.video_info.variants.map((v) => pick(v, ['bitrate', 'content_type', 'url'])),
          },
        }
      : {}),
  };
}

const pruneUrls = (urls) => urls?.map((u) => pick(u, ['url', 'expanded_url', 'display_url', 'indices']));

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
  if (result.views) out.views = pick(result.views, ['count', 'state']);
  const translated = result.grok_translated_post_with_availability;
  if (translated) {
    out.grok_translated_post_with_availability = {
      is_available: translated.is_available,
      ...(translated.data
        ? { data: { ...pick(translated.data, ['translation', 'source_language', 'destination_language']), entities: { urls: pruneUrls(translated.data.entities?.urls) ?? [] } } }
        : {}),
    };
  }
  const note = result.note_tweet?.note_tweet_results?.result;
  if (note) {
    out.note_tweet = { note_tweet_results: { result: { text: note.text, entity_set: { urls: pruneUrls(note.entity_set?.urls) ?? [] } } } };
  }
  if (result.quoted_status_result?.result) out.quoted_status_result = { result: pruneResult(result.quoted_status_result.result) };
  const article = result.article?.article_results?.result;
  if (article) out.article = { article_results: { result: pick(article, ['rest_id', 'title', 'preview_text']) } };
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

// --- anonymising -------------------------------------------------------------

const idMap = new Map();
const fakeId = (id) => {
  if (!idMap.has(id)) idMap.set(id, '9' + String(idMap.size + 1).padStart(id.length - 1, '0'));
  return idMap.get(id);
};
const handleMap = new Map();
const fakeHandle = (handle) => {
  if (!handleMap.has(handle)) handleMap.set(handle, `user_${handleMap.size + 1}`);
  return handleMap.get(handle);
};
const tcoMap = new Map();
const fakeTco = (url) => {
  if (!tcoMap.has(url)) tcoMap.set(url, 'https://t.co/' + String(tcoMap.size + 1).padStart(url.length - 13, 'a'));
  return tcoMap.get(url);
};
let fileCount = 0;
let statCount = 0;
let pageCount = 0;

const KEEP_SEGMENTS = /^(media|vid|pl|img|avc1|hevc|amplify_video|amplify_video_thumb|ext_tw_video|ext_tw_video_thumb|tweet_video|tweet_video_thumb|profile_images|\d+x\d+)$/;

function fakeTwimg(url) {
  const u = new URL(url);
  const segments = u.pathname.split('/').map((segment, index, all) => {
    if (!segment || KEEP_SEGMENTS.test(segment)) return segment;
    if (/^\d+$/.test(segment)) return fakeId(segment);
    if (index === all.length - 1) {
      const ext = /\.[a-z0-9]+$/i.exec(segment)?.[0] ?? '';
      return `file${++fileCount}${segment.includes('_normal') ? '_normal' : ''}${ext}`;
    }
    return `seg${++fileCount}`;
  });
  return `${u.protocol}//${u.host}${segments.join('/')}`;
}

/** Same length, same whitespace, punctuation, emoji and t.co links; letters and digits replaced. */
function fakeText(text) {
  const parts = text.split(/(https:\/\/t\.co\/\w+)/);
  return parts
    .map((part, i) => (i % 2 === 1 ? fakeTco(part) : part.replace(/[\p{L}\p{M}]/gu, (ch) => (ch.length === 1 ? 'x' : 'x'.repeat(ch.length))).replace(/\p{N}/gu, '0')))
    .join('');
}

function anonymise(value, key) {
  if (Array.isArray(value)) return value.map((v) => anonymise(v, key));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = anonymise(v, k);
    return out;
  }
  if (typeof value === 'number' && /_count$/.test(key ?? '')) return 100 + ++statCount;
  if (typeof value !== 'string') return value;
  if (key === 'count') return String(10000 + ++statCount);
  if (key === 'translation') return fakeText(value);
  if (key === 'screen_name') return fakeHandle(value);
  if (key === 'name') return 'User Name';
  if (key === 'full_text' || key === 'text' || key === 'title' || key === 'preview_text') return fakeText(value);
  if (key === 'value') return `cursor-${++pageCount}`;
  if (/^https:\/\/t\.co\//.test(value)) return fakeTco(value);
  if (/^https:\/\/(pbs|video)\.twimg\.com\//.test(value)) return fakeTwimg(value);
  if (key === 'expanded_url') return `https://example.com/page-${++pageCount}`;
  if (key === 'display_url') return `example.com/page-${pageCount}`;
  if (/^\d{6,}$/.test(value)) return fakeId(value);
  return value.replace(/\d{6,}/g, (id) => fakeId(id));
}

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
