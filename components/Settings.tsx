import { useEffect } from 'preact/hooks';
import type { BbxApi } from '@/lib/api';
import { t } from '@/lib/i18n';
import { openArchive } from '@/lib/client';
import { feedbackUrl } from '@/lib/links';
import type { Columns } from '@/lib/types';
import { CheckIcon, ChevronRight, CloseIcon } from './icons';
import type { SetupStep } from './Setup';

type Settings = Awaited<ReturnType<BbxApi['getSettings']>>;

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
  onBackup: () => void;
  onRestore: (file: File) => void;
};

/** Every setting in one window that takes the room it needs, so nothing hides below a fold. */
export function Settings({ settings, onSet, onStep, onClose, onBackup, onRestore }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);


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
                openArchive();
              }}
            >
              <span class="item-label wrap">
                {t('ui.openArchive')}
                <small>{t('ui.openArchiveNote')}</small>
              </span>
              <ChevronRight />
            </button>
            <a class="item" href={feedbackUrl(browser.runtime.getManifest().version, document.documentElement.lang || 'en')} target="_blank" rel="noopener noreferrer">
              <span class="item-label wrap">
                {t('ui.feedback')}
                <small>{t('ui.feedbackNote')}</small>
              </span>
              <ChevronRight />
            </a>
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

          <h3 class="set-head">{t('ui.backup')}</h3>
          <p class="note">{t('ui.backupNote')}</p>
          <div class="backup-row">
            <button class="pill ghost" type="button" onClick={onBackup}>
              {t('ui.backupSave')}
            </button>
            <label class="pill ghost">
              {t('ui.backupRestore')}
              <input
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = '';
                  if (file) onRestore(file);
                }}
              />
            </label>
          </div>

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
