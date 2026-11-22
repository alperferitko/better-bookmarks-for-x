/** The largest size a video in a card is played at: more is never visible there, and only slower to start. */
export const CARD_SIDE = 720;
/** The largest size played on the full screen. */
export const FULL_SIDE = 1080;

type Variant = { content_type?: unknown; bitrate?: unknown; url?: unknown };

/** The short side of a variant, read from X's address (`…/vid/avc1/1280x720/…`); null when it is not there. */
function shortSide(url: string): number | null {
  const size = /\/(\d{2,5})x(\d{2,5})\//.exec(url);
  return size ? Math.min(Number(size[1]), Number(size[2])) : null;
}

/**
 * The best mp4 no larger than `maxSide` (720p in a card, so it starts quickly).
 * When X does not say the sizes, a bitrate that size does not exceed stands in for them.
 */
export function pickVideo(variants: Variant[], accept: (url: string) => boolean = () => true, maxSide = CARD_SIDE): string | null {
  const mp4 = variants
    .filter((v): v is Variant & { url: string } => v.content_type === 'video/mp4' && typeof v.url === 'string' && accept(v.url))
    .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
  if (mp4.length === 0) return null;
  const fits = mp4.find((v) => {
    const side = shortSide(v.url);
    return side === null ? (Number(v.bitrate) || 0) <= (maxSide > CARD_SIDE ? 6_000_000 : 2_500_000) : side <= maxSide;
  });
  // Everything larger: the smallest there is.
  return (fits ?? mp4[mp4.length - 1]!).url;
}

/** The video for a card and, when X has a sharper one, the one for the full screen. */
export function pickVideos(variants: Variant[], accept?: (url: string) => boolean): { videoUrl?: string; videoUrlHd?: string } {
  const card = pickVideo(variants, accept, CARD_SIDE);
  if (!card) return {};
  const full = pickVideo(variants, accept, FULL_SIDE);
  return full && full !== card ? { videoUrl: card, videoUrlHd: full } : { videoUrl: card };
}
