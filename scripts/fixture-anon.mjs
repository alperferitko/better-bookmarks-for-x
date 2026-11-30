// Shared by the fixture scripts: pruning helpers and the anonymiser that
// replaces ids, names, handles, text and media URLs while keeping structure
// and string lengths (so X's character offsets stay valid).

export const pick = (obj, keys) => {
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  for (const key of keys) if (obj[key] !== undefined) out[key] = obj[key];
  return out;
};

export function pruneUser(user) {
  if (!user) return user;
  return {
    ...pick(user, ['__typename', 'rest_id']),
    ...(user.core ? { core: pick(user.core, ['name', 'screen_name']) } : {}),
    ...(user.avatar ? { avatar: pick(user.avatar, ['image_url']) } : {}),
    ...(user.legacy ? { legacy: pick(user.legacy, ['name', 'screen_name', 'profile_image_url_https']) } : {}),
  };
}

export function pruneMedia(media) {
  return {
    ...pick(media, ['type', 'url', 'indices', 'media_url_https']),
    ...(media.original_info ? { original_info: pick(media.original_info, ['width', 'height']) } : {}),
    ...(media.video_info
      ? {
          video_info: {
            ...pick(media.video_info, ['duration_millis', 'aspect_ratio']),
            // Some media (a photo with a stray video_info, say) has no variants at all.
            variants: (Array.isArray(media.video_info.variants) ? media.video_info.variants : []).map((v) => pick(v, ['bitrate', 'content_type', 'url'])),
          },
        }
      : {}),
  };
}

export const pruneUrls = (urls) => urls?.map((u) => pick(u, ['url', 'expanded_url', 'display_url', 'indices']));

/** The blocks both clients share: views, X's translation, long-post text and articles. */
export function pruneShared(result, out) {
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
  const article = result.article?.article_results?.result;
  if (article) out.article = { article_results: { result: pick(article, ['rest_id', 'title', 'preview_text']) } };
  return out;
}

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

/**
 * Same length, same whitespace, punctuation, emoji and t.co links; letters and
 * digits replaced. The HTML escapes X puts in post text (&amp; &lt; &gt;) are
 * kept as they are, so the parser's unescaping is tested on real shapes.
 */
function fakeText(text) {
  const parts = text.split(/(https:\/\/t\.co\/\w+|&(?:amp|lt|gt);)/);
  const fake = (part) => (part.startsWith('&') ? part : fakeTco(part));
  return parts
    .map((part, i) => (i % 2 === 1 ? fake(part) : part.replace(/[\p{L}\p{M}]/gu, (ch) => (ch.length === 1 ? 'x' : 'x'.repeat(ch.length))).replace(/\p{N}/gu, '0')))
    .join('');
}

export function anonymise(value, key) {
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
