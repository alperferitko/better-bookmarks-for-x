import { useEffect, useRef, useState } from 'preact/hooks';
import { call } from '@/lib/client';
import { t } from '@/lib/i18n';
import type { Media } from '@/lib/types';
import { formatDuration, mediaRatio } from '@/lib/ui/model';
import { ChevronLeft, ChevronRight, FullscreenIcon, MutedIcon, PauseIcon, PlayIcon, VolumeIcon } from './icons';

// --- sound: one level for every video, remembered between visits -------------

type Audio = { volume: number; muted: boolean };
let audio: Audio = { volume: 1, muted: false };
const audioListeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

/** Takes the remembered sound level when the view loads. */
export function initAudio(next: Audio): void {
  if (next.volume === audio.volume && next.muted === audio.muted) return;
  audio = { volume: Math.min(1, Math.max(0, next.volume)), muted: next.muted };
  for (const listener of audioListeners) listener();
}

function setAudio(next: Audio): void {
  audio = next;
  for (const listener of audioListeners) listener();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void call('setSettings', audio).catch(() => {}), 400);
}

function useAudio(): Audio {
  const [, tick] = useState(0);
  useEffect(() => {
    const listener = () => tick((n) => n + 1);
    audioListeners.add(listener);
    return () => void audioListeners.delete(listener);
  }, []);
  return audio;
}

/** How far ahead of the screen a video starts loading its start. */
const NEAR_MARGIN = '900px 0px';

/**
 * How close the element has come to the screen; it never goes back.
 * - far: never near the screen, nothing is downloaded.
 * - near: about a screen away. Only the start of the file is loaded (preload
 *   metadata): its index, which is about 1 KB per second of video, so several
 *   MB for a long one, and nothing can play before it is in.
 * - seen: on screen, buffered ahead (preload auto), so hovering or pressing
 *   play starts it at once.
 */
function useNearness(ref: { current: Element | null }): 'far' | 'near' | 'seen' {
  const [state, setState] = useState<'far' | 'near' | 'seen'>('far');
  useEffect(() => {
    const el = ref.current;
    if (!el || state === 'seen' || typeof IntersectionObserver === 'undefined') return;
    // The view scrolls inside its own box, which clips what lies outside it:
    // the margin has to be measured from that box, not from the window.
    let root: Element | null = el.parentElement;
    while (root && !/(auto|scroll)/.test(getComputedStyle(root).overflowY)) root = root.parentElement;
    const watch = (options: IntersectionObserverInit, next: 'near' | 'seen') => {
      const observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setState((now) => (now === 'seen' ? now : next));
      }, options);
      observer.observe(el);
      return observer;
    };
    const near = state === 'far' ? watch({ root, rootMargin: NEAR_MARGIN }, 'near') : null;
    const seen = watch({ root, threshold: 0.5 }, 'seen');
    return () => {
      near?.disconnect();
      seen.disconnect();
    };
  }, [state]);
  return state;
}

/** Only one video plays at a time, like on X. */
function pauseOthers(current: HTMLVideoElement) {
  const root = current.getRootNode() as ParentNode;
  for (const video of root.querySelectorAll('video')) if (video !== current) video.pause();
}

/**
 * A video with X-style controls. It plays silently while the pointer rests on
 * it (a preview), and with sound and controls once the user presses play.
 * Loading starts as it comes near the screen (see useNearness).
 */
export function VideoPlayer({ media }: { media: Media }) {
  const ref = useRef<HTMLVideoElement>(null);
  const sound = useAudio();
  /** idle: poster only. preview: playing silently under the pointer. engaged: the user pressed play. */
  const [mode, setMode] = useState<'idle' | 'preview' | 'engaged'>('idle');
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState((media.durationMs ?? 0) / 1000);
  const nearness = useNearness(ref);
  /** Playing was asked for but the picture has not moved yet: a long video can take a moment. */
  const [loading, setLoading] = useState(false);
  /** On the full screen the sharper copy plays; it keeps playing after, as it is already loaded. */
  const [sharp, setSharp] = useState(false);
  /** Where to carry on once the sharper copy has loaded. */
  const resume = useRef<{ at: number; playing: boolean } | null>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || !media.videoUrlHd) return;
    const onFull = () => {
      const root = video.getRootNode() as Document | ShadowRoot;
      if (root.fullscreenElement !== video && document.fullscreenElement !== video) return;
      if (sharp) return;
      resume.current = { at: video.currentTime, playing: !video.paused };
      setSharp(true);
    };
    video.addEventListener('fullscreenchange', onFull);
    return () => video.removeEventListener('fullscreenchange', onFull);
  }, [media.videoUrlHd, sharp]);

  const silent = mode !== 'engaged' || sound.muted;
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.volume = sound.volume;
    video.muted = silent;
  }, [sound.volume, silent]);

  const play = () => void ref.current?.play().catch(() => {});

  const engage = () => {
    const video = ref.current;
    if (!video) return;
    if (mode !== 'engaged') {
      setMode('engaged');
      video.muted = sound.muted;
      video.volume = sound.volume;
      if (video.paused) play();
    } else if (video.paused) play();
    else video.pause();
  };

  const seek = (event: Event) => {
    const video = ref.current;
    if (video) video.currentTime = Number((event.currentTarget as HTMLInputElement).value);
  };

  return (
    <div
      class="video"
      data-playing={playing}
      data-mode={mode}
      onMouseEnter={() => {
        if (mode !== 'idle' || !ref.current) return;
        setMode('preview');
        ref.current.muted = true;
        play();
      }}
      onMouseLeave={(event) => {
        if (mode !== 'preview') return;
        // The arrows and the counter lie over the video: moving onto them is not leaving it.
        const to = event.relatedTarget as Element | null;
        if (to?.closest?.('.arrow, .counter')) return;
        ref.current?.pause();
        setMode('idle');
      }}
    >
      <video
        ref={ref}
        src={sharp && media.videoUrlHd ? media.videoUrlHd : media.videoUrl}
        poster={media.previewUrl}
        preload={nearness === 'seen' ? 'auto' : nearness === 'near' ? 'metadata' : 'none'}
        playsInline
        muted={silent}
        onClick={engage}
        onPlay={(e) => {
          setPlaying(true);
          setLoading(e.currentTarget.readyState < HTMLMediaElement.HAVE_FUTURE_DATA);
          pauseOthers(e.currentTarget);
        }}
        onPlaying={() => setLoading(false)}
        onWaiting={() => setLoading(true)}
        onPause={() => {
          setPlaying(false);
          setLoading(false);
        }}
        onEnded={() => {
          setPlaying(false);
          setLoading(false);
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const video = e.currentTarget;
          if (Number.isFinite(video.duration)) setDuration(video.duration);
          const from = resume.current;
          if (!from) return;
          resume.current = null;
          video.currentTime = from.at;
          if (from.playing) play();
        }}
      />
      {mode === 'idle' && (
        <button class="bigplay" type="button" aria-label={t('ui.play')} onClick={engage}>
          <PlayIcon />
        </button>
      )}
      {mode !== 'idle' && loading && <span class="spinner video-wait" aria-hidden="true" />}
      {mode !== 'engaged' && media.durationMs !== undefined && (
        <span class="duration">{formatDuration(mode === 'preview' ? Math.max(0, duration - time) * 1000 : media.durationMs) || '0:00'}</span>
      )}
      {mode === 'engaged' && (
        <div class="controls">
          <input
            class="seek"
            type="range"
            min="0"
            max={duration || 0}
            step="0.1"
            value={time}
            aria-label={t('ui.seek')}
            style={{ '--played': `${duration ? (time / duration) * 100 : 0}%` }}
            onInput={seek}
          />
          <div class="controls-row">
            <button class="ctl" type="button" aria-label={playing ? t('ui.pause') : t('ui.play')} onClick={engage}>
              {playing ? <PauseIcon /> : <PlayIcon />}
            </button>
            <span class="time">
              {formatDuration(time * 1000) || '0:00'} / {formatDuration(duration * 1000) || '0:00'}
            </span>
            <div class="vol push">
              <input
                class="seek volume"
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={sound.muted ? 0 : sound.volume}
                aria-label={t('ui.volume')}
                style={{ '--played': `${(sound.muted ? 0 : sound.volume) * 100}%` }}
                onInput={(e) => {
                  const volume = Number(e.currentTarget.value);
                  setAudio({ volume: volume || sound.volume, muted: volume === 0 });
                }}
              />
              <button class="ctl" type="button" aria-label={sound.muted ? t('ui.unmute') : t('ui.mute')} onClick={() => setAudio({ ...sound, muted: !sound.muted })}>
                {sound.muted ? <MutedIcon /> : <VolumeIcon />}
              </button>
            </div>
            <button class="ctl" type="button" aria-label={t('ui.fullscreen')} onClick={() => void ref.current?.requestFullscreen?.().catch(() => {})}>
              <FullscreenIcon />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Slide({ media }: { media: Media }) {
  if (media.type === 'video' && media.videoUrl) return <VideoPlayer media={media} />;
  if (media.type === 'gif' && media.videoUrl) {
    return (
      <div class="video">
        <video
          src={media.videoUrl}
          poster={media.previewUrl}
          preload="none"
          loop
          muted
          playsInline
          onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})}
          onMouseLeave={(e) => e.currentTarget.pause()}
        />
        <span class="duration">GIF</span>
      </div>
    );
  }
  return <img src={media.previewUrl} alt="" loading="lazy" decoding="async" />;
}

/** One attachment, or several that can be swiped and stepped through like on X. */
export function MediaStrip({ media }: { media: Media[] }) {
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const first = media[0];
  if (!first) return null;

  /** Leaving an arrow for somewhere outside the attachment ends a preview the arrow kept going. */
  const stopPreview = (event: MouseEvent) => {
    const to = event.relatedTarget as Element | null;
    if (to && strip.current?.parentElement?.contains(to)) return;
    for (const video of strip.current?.querySelectorAll<HTMLElement>('.video[data-mode="preview"]') ?? []) video.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: null }));
  };

  const step = (delta: number) => {
    const el = strip.current;
    if (el) el.scrollBy({ left: delta * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <div class="media" style={{ aspectRatio: String(mediaRatio(first)) }}>
      <div
        class="strip"
        ref={strip}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.clientWidth > 0) setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
      >
        {media.map((item, i) => (
          <div class="slide" key={i}>
            <Slide media={item} />
          </div>
        ))}
      </div>
      {media.length > 1 && (
        <>
          <span class="counter">
            {index + 1} / {media.length}
          </span>
          {index > 0 && (
            <button class="arrow prev" type="button" aria-label={t('ui.previous')} onClick={() => step(-1)} onMouseLeave={stopPreview}>
              <ChevronLeft />
            </button>
          )}
          {index < media.length - 1 && (
            <button class="arrow next" type="button" aria-label={t('ui.next')} onClick={() => step(1)} onMouseLeave={stopPreview}>
              <ChevronRight />
            </button>
          )}
        </>
      )}
    </div>
  );
}
