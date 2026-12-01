import { isRtl, t } from '@/lib/i18n';
import type { Theme } from '@/lib/ui/model';
import { CloseIcon, Logo } from './icons';

type Props = {
  theme: Theme;
  /** Opens the archive page, which does not need x.com. */
  onArchive: () => void;
  /** The feedback form on GitHub. Opened only when the user clicks it; nothing is attached to it. */
  reportUrl: string;
  onDismiss: () => void;
};

/**
 * Shown, alone, on the bookmarks page when X's page could not be understood
 * (see lib/ui/health.ts). Everything else the extension adds stays out of the
 * page, so X works as it would without it.
 */
export function SafeNotice({ theme, onArchive, reportUrl, onDismiss }: Props) {
  return (
    <div class="root" data-theme={theme} dir={isRtl() ? 'rtl' : 'ltr'}>
      <section class="safe" role="status" aria-live="polite">
        <h2>
          <Logo size={18} />
          {t('safe.title')}
        </h2>
        <p>{t('safe.body')}</p>
        <div class="safe-actions">
          <button class="pill" type="button" onClick={onArchive}>
            {t('safe.openArchive')}
          </button>
          <a href={reportUrl} target="_blank" rel="noopener noreferrer">
            {t('safe.report')}
          </a>
        </div>
        <button class="close" type="button" aria-label={t('safe.dismiss')} title={t('safe.dismiss')} onClick={onDismiss}>
          <CloseIcon />
        </button>
      </section>
    </div>
  );
}
