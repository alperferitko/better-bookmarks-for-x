import { useEffect, useRef, useState } from 'preact/hooks';
import { ANTHROPIC_MODELS, DEFAULT_MODELS, EFFORTS, PROVIDER_NAMES } from '@/lib/ai/models';
import type { BbxApi } from '@/lib/api';
import { call, startTagging } from '@/lib/client';
import { formatNumber, type MessageKey, t } from '@/lib/i18n';
import type { Provider, Settings } from '@/lib/settings';
import type { CatchUp, ImportOutcome } from '@/lib/x/import';
import { CloseIcon } from './icons';

export type SetupStep = 'intro' | 'ai' | 'run' | 'privacy';

/** Scrolls X's own list to its end; supplied by the page script. */
export type Importer = { run: (catchUp?: CatchUp) => Promise<ImportOutcome>; stop: () => void };

type Props = {
  step: SetupStep;
  /** The first-run conversation: import question, then the AI question, then the import. */
  first: boolean;
  settings: Awaited<ReturnType<BbxApi['getSettings']>>;
  /** Bookmarks in the archive right now. */
  total: number;
  progress: { pending: number; done: number };
  importer: Importer;
  /** The user answered the first-run question, whichever way. */
  onAnswered: () => void;
  onClose: () => void;
};

const ERRORS: Record<string, MessageKey> = { auth: 'setup.errAuth', 'rate-limit': 'setup.errRate', network: 'setup.errNetwork', other: 'setup.errOther' };
const EFFORT_LABELS: Record<Settings['effort'], MessageKey> = { low: 'setup.effortLow', medium: 'setup.effortMedium', high: 'setup.effortHigh' };
const PRIVACY: MessageKey[] = ['setup.privacy1', 'setup.privacy2', 'setup.privacy3', 'setup.privacy4', 'setup.privacy5'];

function Privacy() {
  return (
    <section class="privacy">
      <h3>{t('setup.privacyTitle')}</h3>
      <ul>
        {PRIVACY.map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ul>
    </section>
  );
}

export function Setup({ step: start, first, settings, total, progress, importer, onAnswered, onClose }: Props) {
  const [step, setStep] = useState<SetupStep>(start);
  const [provider, setProvider] = useState<Provider | ''>(settings.provider ?? '');
  const [key, setKey] = useState('');
  const [model, setModel] = useState(settings.model ?? '');
  const [baseUrl, setBaseUrl] = useState(settings.customBaseUrl ?? '');
  const [effort, setEffort] = useState(settings.effort);
  /** What the service itself said, shown under our own explanation. */
  const [detail, setDetail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  /** null while the import runs. */
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const alive = useRef(true);
  const importing = step === 'run' && outcome === null;

  useEffect(
    () => () => {
      alive.current = false;
      importer.stop();
    },
    [importer],
  );

  const runImport = () => {
    setStep('run');
    setOutcome(null);
    void importer.run().then(
      (result) => alive.current && setOutcome(result),
      () => alive.current && setOutcome('stopped'),
    );
  };

  const saveAi = async (event: Event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setDetail(null);
    try {
      await call('setSettings', {
        provider: provider || null,
        model: model.trim() || null,
        customBaseUrl: provider === 'custom' ? baseUrl.trim() || null : null,
        effort,
        autoTag: Boolean(provider),
        taggerError: null,
        taggerDetail: null,
        // Choosing no service also forgets the key.
        ...(provider ? (key.trim() ? { apiKey: key.trim() } : {}) : { apiKey: null }),
      });
      if (provider) {
        const test = await call('testAi');
        if (test.result === 'auth' || test.result === 'network' || test.result === 'other') {
          setError(ERRORS[test.result]!);
          setDetail(test.detail);
          return;
        }
        startTagging();
      }
      if (first) runImport();
      else onClose();
    } catch {
      setError('setup.errOther');
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const canSave = !provider || (provider === 'custom' ? Boolean(baseUrl.trim()) : Boolean(key.trim()) || (settings.hasApiKey && settings.provider === provider));
  const sorting = settings.aiConnected && settings.autoTag;
  const sortTotal = progress.pending + progress.done;
  const n = { n: formatNumber(total) };

  return (
    <div class="modal-back">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="setup-title">
        {!importing && !(first && step === 'intro') && (
          <button class="mini modal-close" type="button" aria-label={t('setup.close')} title={t('setup.close')} onClick={onClose}>
            <CloseIcon />
          </button>
        )}

        <div class="modal-body">
        {step === 'intro' && (
          <>
            <h2 id="setup-title">{t('setup.title')}</h2>
            <p>{t('setup.intro')}</p>
            <ul class="facts">
              <li>
                <strong>{t('setup.once')}</strong>
              </li>
              <li>{t('setup.count')}</li>
              <li>{t('setup.time')}</li>
              <li>{t('setup.how')}</li>
            </ul>
            <Privacy />
            <div class="modal-actions">
              <span class="note">{t('setup.laterNote')}</span>
              <button
                class="pill ghost"
                type="button"
                onClick={() => {
                  onAnswered();
                  onClose();
                }}
              >
                {t('setup.later')}
              </button>
              <button
                class="pill accent"
                type="button"
                onClick={() => {
                  onAnswered();
                  if (first) setStep('ai');
                  else runImport();
                }}
              >
                {t('setup.start')}
              </button>
            </div>
          </>
        )}

        {step === 'ai' && (
          <form onSubmit={saveAi} autocomplete="off">
            <h2 id="setup-title">{t('setup.aiTitle')}</h2>
            <p>{t('setup.aiWhat')}</p>
            <ul class="facts">
              <li>{t('setup.aiHow')}</li>
              <li>{t('setup.aiTime')}</li>
              <li>{t('setup.aiKeyNote')}</li>
            </ul>
            <p class="note caution">{t('setup.aiRisk')}</p>
            <label class="form-row">
              <span>{t('setup.provider')}</span>
              <select
                class="field"
                value={provider}
                onChange={(e) => {
                  setProvider(e.currentTarget.value as Provider | '');
                  setModel('');
                  setError(null);
                }}
              >
                <option value="">{t('setup.providerNone')}</option>
                {(Object.keys(PROVIDER_NAMES) as (keyof typeof PROVIDER_NAMES)[]).map((id) => (
                  <option key={id} value={id}>
                    {PROVIDER_NAMES[id]}
                  </option>
                ))}
                <option value="custom">{t('setup.providerCustom')}</option>
              </select>
            </label>
            {provider === 'custom' && (
              <label class="form-row">
                <span>{t('setup.baseUrl')}</span>
                <input class="field" type="url" value={baseUrl} placeholder="https://…/v1" spellcheck={false} onInput={(e) => setBaseUrl(e.currentTarget.value)} />
              </label>
            )}
            {provider && (
              <>
                <label class="form-row">
                  <span>{t('setup.apiKey')}</span>
                  {/* Not a password field: the browser must not offer to save the key as the X password. */}
                  <input
                    class="field secret"
                    type="text"
                    name="bbx-service-key"
                    value={key}
                    autocomplete="off"
                    autocorrect="off"
                    autocapitalize="off"
                    data-1p-ignore
                    data-lpignore="true"
                    data-form-type="other"
                    spellcheck={false}
                    placeholder={settings.hasApiKey && settings.provider === provider ? t('setup.keySaved') : ''}
                    onInput={(e) => setKey(e.currentTarget.value)}
                  />
                </label>
                <label class="form-row">
                  <span>{t('setup.model')}</span>
                  {provider === 'anthropic' ? (
                    <select class="field" value={model || DEFAULT_MODELS.anthropic} onChange={(e) => setModel(e.currentTarget.value)}>
                      {ANTHROPIC_MODELS.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      class="field"
                      value={model}
                      spellcheck={false}
                      placeholder={DEFAULT_MODELS[provider] ? t('setup.modelDefault', { model: DEFAULT_MODELS[provider] }) : ''}
                      onInput={(e) => setModel(e.currentTarget.value)}
                    />
                  )}
                </label>
                <div class="form-row">
                  <span>{t('setup.effort')}</span>
                  <div class="segmented flat" role="radiogroup" aria-label={t('setup.effort')}>
                    {EFFORTS.map((level) => (
                      <button key={level} type="button" role="radio" aria-checked={effort === level} onClick={() => setEffort(level)}>
                        {t(EFFORT_LABELS[level])}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            {busy && provider && <p class="note">{t('setup.testing')}</p>}
            {error && (
              <p class="warn" role="alert">
                {t(error)}
                {detail && <small>{detail}</small>}
              </p>
            )}
            <div class="modal-actions">
              <button class="pill accent" type="submit" disabled={busy || !canSave}>
                {t('setup.next')}
              </button>
            </div>
          </form>
        )}

        {step === 'run' && (
          <>
            <h2 id="setup-title">{t('setup.title')}</h2>
            <p class="big" aria-live="polite">
              {outcome === null ? t('setup.importing', n) : outcome === 'done' ? t('setup.imported', n) : outcome === 'paused' ? t('setup.paused', n) : t('setup.stopped', n)}
            </p>
            {outcome === null && (
              <div class="running">
                <i />
              </div>
            )}
            {sorting && sortTotal > 0 && (
              <>
                <p aria-live="polite">{progress.pending > 0 ? t('setup.sorting', { done: formatNumber(progress.done), total: formatNumber(sortTotal) }) : t('setup.sorted')}</p>
                {progress.pending > 0 && (
                  <div class="meter">
                    <i style={{ width: `${Math.round((progress.done / sortTotal) * 100)}%` }} />
                  </div>
                )}
                {outcome !== null && progress.pending > 0 && <p class="note">{t('setup.sortingNote')}</p>}
              </>
            )}
            {settings.taggerError && (
              <p class="warn" role="alert">
                {t(ERRORS[settings.taggerError] ?? 'setup.errOther')}
                {settings.taggerDetail && <small>{settings.taggerDetail}</small>}
              </p>
            )}
            <div class="modal-actions">
              {outcome === null ? (
                <button class="pill ghost" type="button" onClick={() => importer.stop()}>
                  {t('setup.stop')}
                </button>
              ) : (
                <>
                  {outcome !== 'done' && (
                    <button class="pill ghost" type="button" onClick={runImport}>
                      {t('setup.resume')}
                    </button>
                  )}
                  <button class="pill accent" type="button" onClick={onClose}>
                    {t('setup.close')}
                  </button>
                </>
              )}
            </div>
          </>
        )}

        {step === 'privacy' && (
          <>
            <h2 id="setup-title">{t('app.name')}</h2>
            <Privacy />
            <div class="modal-actions">
              <button class="pill accent" type="button" onClick={onClose}>
                {t('setup.close')}
              </button>
            </div>
          </>
        )}
        </div>
      </div>
    </div>
  );
}
