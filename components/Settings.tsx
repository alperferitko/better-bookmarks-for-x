import { useEffect } from 'preact/hooks';
import type { RafApi } from '@/lib/api';
import type { MyLink } from '@/lib/shared';
import { t } from '@/lib/i18n';
import type { Columns } from '@/lib/types';
import { CheckIcon, ChevronRight, CloseIcon, TrashIcon } from './icons';

const DAY = 86_400_000;
import type { SetupStep } from './Setup';

type Settings = Awaited<ReturnType<RafApi['getSettings']>>;

const LAYOUTS: { columns: Columns; key: 'ui.layout1' | 'ui.layout2' | 'ui.layout3' }[] = [
  { columns: 1, key: 'ui.layout1' },
  { columns: 2, key: 'ui.layout2' },
  { columns: 3, key: 'ui.layout3' },
];

type Props = {
  settings: Settings;
  onSet: (patch: Partial<Pick<Settings, 'columns' | 'quickToast' | 'classicView' | 'wideView'>>) => void;
  /** Opens one of the longer screens: import, AI, privacy. */
  onStep: (step: SetupStep) => void;
  onClose: () => void;
  /** The short links made in this browser. */
  links: MyLink[];
  onRemoveLink: (id: string) => void;
  onRestoreLink: (id: string) => void;
};

/** Every setting in one window that takes the room it needs, so nothing hides below a fold. */
export function Settings({ settings, onSet, onStep, onClose, links, onRemoveLink, onRestoreLink }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const live = links.filter((link) => link.trashedUntil === null);
  const removed = links.filter((link) => link.trashedUntil !== null);

  const step = (name: SetupStep, label: string) => (
    <button class="item" type="button" onClick={() => onStep(name)}>
      <span class="item-label wrap">{label}</span>
      <ChevronRight />
    </button>
  );

  return (
    <div class="modal-back" onPointerDown={(event) => event.target === event.currentTarget && onClose()}>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <button class="mini modal-close" type="button" aria-label={t('setup.close')} title={t('setup.close')} onClick={onClose}>
          <CloseIcon />
        </button>
        <div class="modal-body settings">
          <h2 id="settings-title">{t('ui.settings')}</h2>

          <h3>{t('ui.layout')}</h3>
          <div class="segmented flat" role="radiogroup" aria-label={t('ui.layout')}>
            {LAYOUTS.map(({ columns, key }) => (
              <button key={columns} type="button" role="radio" aria-checked={settings.columns === columns} onClick={() => onSet({ columns })}>
                {t(key)}
              </button>
            ))}
          </div>
          <p class="note">{t('ui.layoutNote')}</p>

          <div class="set-list">
            <button class="item" type="button" role="switch" aria-checked={settings.quickToast} onClick={() => onSet({ quickToast: !settings.quickToast })}>
              <span class="item-label wrap">{t('ui.quickToast')}</span>
              <span class="box" data-on={settings.quickToast}>
                {settings.quickToast && <CheckIcon />}
              </span>
            </button>
            <button class="item" type="button" role="switch" aria-checked={settings.wideView} onClick={() => onSet({ wideView: !settings.wideView })}>
              <span class="item-label wrap">{t('ui.wideView')}</span>
              <span class="box" data-on={settings.wideView}>
                {settings.wideView && <CheckIcon />}
              </span>
            </button>
            {step('intro', t('ui.importAll'))}
            {step('ai', t('ui.aiSettings'))}
            {step('privacy', t('ui.privacy'))}
            <button
              class="item"
              type="button"
              onClick={() => {
                onClose();
                onSet({ classicView: true });
              }}
            >
              <span class="item-label wrap">
                {t('ui.classicView')}
                <small>{t('ui.classicNote')}</small>
              </span>
            </button>
          </div>

          {live.length > 0 && (
            <>
              <h3 class="set-head">{t('share.mine')}</h3>
              <p class="note">{t('share.mineNote')}</p>
              <ul class="links">
                {live.map((link) => (
                  <li key={link.id}>
                    <span class="item-label">
                      {link.name}
                      {link.old && <em>{t('share.oldVersion')}</em>}
                      <small>{link.link.replace(/^https:\/\//, '')}</small>
                    </span>
                    <button class="mini" type="button" aria-label={`${t('share.unshare')}: ${link.name}`} title={t('share.unshare')} onClick={() => onRemoveLink(link.id)}>
                      <TrashIcon />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {removed.length > 0 && (
            <>
              <h3 class="set-head">{t('share.trash')}</h3>
              <p class="note">{t('share.trashNote')}</p>
              <ul class="links">
                {removed.map((link) => (
                  <li key={link.id}>
                    <span class="item-label">
                      {link.name}
                      <small>{t('share.daysLeft', { n: String(Math.max(1, Math.ceil(((link.trashedUntil ?? 0) - Date.now()) / DAY))) })}</small>
                    </span>
                    <button class="pill ghost" type="button" onClick={() => onRestoreLink(link.id)}>
                      {t('share.restore')}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div class="settings-foot">
            <p class="note">{t('ui.savedAsYouGo')}</p>
            <button class="pill" type="button" onClick={onClose}>
              {t('ui.saveSettings')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
