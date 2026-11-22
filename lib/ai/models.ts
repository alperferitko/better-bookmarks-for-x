import type { Provider } from '../settings';

// Kept apart from the clients so the interface can show these names without
// loading any AI code into the page.

/** The model each service is asked for unless the user names another. */
export const DEFAULT_MODELS: Record<Provider, string> = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.0-flash',
  custom: '',
};

/** Claude models offered as a list; the first is the default. */
export const ANTHROPIC_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'] as const;

export const PROVIDER_NAMES: Record<Exclude<Provider, 'custom'>, string> = {
  anthropic: 'Claude (Anthropic)',
  openai: 'OpenAI',
  gemini: 'Gemini (Google)',
};
