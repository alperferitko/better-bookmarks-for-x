import { browser } from 'wxt/browser';
import type { Columns } from './types';

export type Provider = 'anthropic' | 'openai' | 'gemini' | 'custom';

export type Settings = {
  /** The AI service the user connected, if any. Nothing is ever sent without one. */
  provider: Provider | null;
  /** Stored only in this browser. Never exported, logged or sent anywhere but the chosen provider. */
  apiKey: string | null;
  customBaseUrl: string | null;
  model: string | null;
  /** How hard the model is asked to think: more is slower and costs more. */
  effort: 'low' | 'medium' | 'high';
  autoTag: boolean;
  quickToast: boolean;
  /** Show X's own bookmark list instead of the grid. */
  classicView: boolean;
  /** One column reads like X's own list; two is the default. */
  columns: Columns;
  /** The first-visit tips were shown. */
  tourDone: boolean;
  /** X's menu moves to the window's edge on the bookmarks page, so the view gets the empty space beside it. */
  wideView: boolean;
  /** The user was asked once whether to do that. */
  wideOffered: boolean;
  /** Categories and filing are copied to the other computers signed in to the same Chrome (Google account). */
  syncCategories: boolean;
  /** The sound level and mute state the user last chose on a video. */
  volume: number;
  muted: boolean;
  dismissedSuggestions: string[];
  taggerError: 'auth' | 'rate-limit' | 'network' | 'other' | null;
  /** The language X is used in; tags and new categories are written in it. */
  /** What the service said the last time sorting stopped, as it said it. */
  taggerDetail: string | null;
  language: string;
  /** The X accounts that have been through the first-run setup. */
  setupDone: string[];
  lastCaptureOk: number | null;
  lastCaptureError: number | null;
  onboardingDone: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  provider: null,
  apiKey: null,
  customBaseUrl: null,
  model: null,
  effort: 'medium',
  autoTag: true,
  quickToast: true,
  classicView: false,
  columns: 2,
  tourDone: false,
  wideView: false,
  wideOffered: false,
  syncCategories: true,
  volume: 1,
  muted: false,
  dismissedSuggestions: [],
  taggerError: null,
  taggerDetail: null,
  language: 'en',
  setupDone: [],
  lastCaptureOk: null,
  lastCaptureError: null,
  onboardingDone: false,
};

const KEY = 'settings';

export async function getSettings(): Promise<Settings> {
  const stored = (await browser.storage.local.get(KEY))[KEY] as Partial<Settings> | undefined;
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function setSettings(patch: Partial<Settings>): Promise<void> {
  await browser.storage.local.set({ [KEY]: { ...(await getSettings()), ...patch } });
}
