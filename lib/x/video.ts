/** The largest size a video in a card is played at: more is never visible there, and only slower to start. */
const MAX_SHORT_SIDE = 720;

type Variant = { content_type?: unknown; bitrate?: unknown; url?: unknown };

/** The short side of a variant, read from X's address (`…/vid/avc1/1280x720/…`); null when it is not there. */
function shortSide(url: string): number | null {
  const size = /\/(\d{2,5})x(\d{2,5})\//.exec(url);
  return size ? Math.min(Number(size[1]), Number(size[2])) : null;
}

/**
 * The mp4 to play in a card: the best one at most 720p, so it starts quickly.
 * When X does not say the sizes, a bitrate that 720p does not exceed stands in for them.
 */
export function pickVideo(variants: Variant[], accept: (url: string) => boolean = () => true): string | null {
  const mp4 = variants
    .filter((v): v is Variant & { url: string } => v.content_type === 'video/mp4' && typeof v.url === 'string' && accept(v.url))
    .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
  if (mp4.length === 0) return null;
  const fits = mp4.find((v) => {
    const side = shortSide(v.url);
    return side === null ? (Number(v.bitrate) || 0) <= 2_500_000 : side <= MAX_SHORT_SIDE;
  });
  // Everything larger: the smallest there is.
  return (fits ?? mp4[mp4.length - 1]!).url;
}
