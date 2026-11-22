import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { type MessageKey, t } from '@/lib/i18n';

export type TipStep = {
  /** Selector of the thing the tip is about. A step whose target is not on the page is skipped. */
  anchor: string;
  key: MessageKey;
  /** Where the bubble sits relative to its target. */
  side: 'left' | 'above' | 'below';
};

/** Every tip there is. `TOUR` picks the ones that are shown, in order; keep it to four at most. */
export const TIPS = {
  settings: { anchor: '[data-tip="settings"]', key: 'tip.settings', side: 'left' },
  categories: { anchor: '[data-tip="new-category"]', key: 'tip.categories', side: 'left' },
  categorize: { anchor: '.card [data-tip="categorize"]', key: 'tip.categorize', side: 'above' },
  open: { anchor: '.card [data-tip="open"]', key: 'tip.open', side: 'below' },
  pin: { anchor: '.card [data-tip="pin"]', key: 'tip.pin', side: 'above' },
  remove: { anchor: '.card [data-tip="remove"]', key: 'tip.remove', side: 'above' },
  video: { anchor: '.card .video', key: 'tip.video', side: 'above' },
} satisfies Record<string, TipStep>;

export const TOUR: TipStep[] = [TIPS.settings, TIPS.categories, TIPS.categorize, TIPS.pin];

const GAP = 14;
const EDGE = 8;

/**
 * First-visit tips. Each one points at the thing it explains, shows which tip
 * of how many it is, and moves on by itself when its bar runs out or when the
 * user presses "Got it".
 */
export function Coach({ steps, onDone }: { steps: TipStep[]; onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState<TipStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<{ left: number; top: number; arrow: number } | null>(null);

  const root = () => ref.current?.getRootNode() as ShadowRoot | undefined;

  useEffect(() => {
    const found = steps.filter((step) => root()?.querySelector(step.anchor));
    setAvailable(found);
  }, [steps]);

  const step = available?.[index];

  useLayoutEffect(() => {
    const shadow = root();
    const bubble = ref.current;
    if (!step || !shadow || !bubble) return;
    const anchor = shadow.querySelector(step.anchor);
    if (!anchor) return setIndex((i) => i + 1);
    anchor.scrollIntoView({ block: 'center' });

    const measure = () => {
      const host = shadow.host.getBoundingClientRect();
      const target = anchor.getBoundingClientRect();
      const width = bubble.offsetWidth;
      const height = bubble.offsetHeight;
      const centerX = target.left + target.width / 2 - host.left;
      const centerY = target.top + target.height / 2 - host.top;
      const clampTop = (value: number) => Math.min(Math.max(EDGE, value), Math.max(EDGE, host.height - height - EDGE));
      if (step.side === 'left') {
        const top = clampTop(centerY - 28);
        setBox({ left: target.left - host.left - width - GAP, top, arrow: centerY - top });
      } else {
        const left = Math.min(Math.max(EDGE, centerX - width / 2), Math.max(EDGE, host.width - width - EDGE));
        const top = step.side === 'above' ? target.top - host.top - height - GAP : target.bottom - host.top + GAP;
        setBox({ left, top, arrow: centerX - left });
      }
    };
    measure();
    shadow.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      shadow.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [step]);

  useEffect(() => {
    if (available && index >= available.length && available.length > 0) onDone();
  }, [available, index, onDone]);

  const next = () => {
    setBox(null);
    setIndex((i) => i + 1);
  };

  return (
    <div
      class="coach"
      ref={ref}
      role="status"
      data-side={step?.side}
      style={{ left: `${box?.left ?? 0}px`, top: `${box?.top ?? 0}px`, visibility: step && box ? 'visible' : 'hidden' }}
    >
      {step && available && (
        <>
          <i class="coach-arrow" style={step.side === 'left' ? { top: `${box?.arrow ?? 0}px` } : { left: `${box?.arrow ?? 0}px` }} />
          <p>{t(step.key)}</p>
          <div class="coach-row">
            <span class="coach-count">{t('ui.tipCount', { n: String(index + 1), total: String(available.length) })}</span>
            <button class="coach-ok" type="button" onClick={next}>
              {t('ui.gotIt')}
            </button>
          </div>
          <div class="coach-bar">
            <i key={index} onAnimationEnd={next} />
          </div>
        </>
      )}
    </div>
  );
}
