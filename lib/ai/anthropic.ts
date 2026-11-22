import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { AiError, type Classifier, readResults, SYSTEM, userMessage } from './prompt';

const Answer = z.object({
  results: z.array(z.object({ id: z.string(), tags: z.array(z.string()), category: z.string(), emoji: z.string(), nsfw: z.boolean() })),
});

/** What Anthropic said was wrong, short enough to show. */
const detail = (error: InstanceType<typeof Anthropic.APIError>) => `${error.status ?? ''} ${error.message}`.trim().slice(0, 300);

/**
 * Claude, through Anthropic's own SDK. The request goes straight from this
 * browser to Anthropic with the user's own key; there is no server in between.
 */
export const classifyWithAnthropic: Classifier = async ({ apiKey, model, effort }, request) => {
  // The key is the user's own and lives only in this extension, which is the case this switch exists for.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
  const base = {
    model,
    max_tokens: 16000,
    output_config: { effort, format: zodOutputFormat(Answer) },
    system: SYSTEM,
    messages: [{ role: 'user' as const, content: userMessage(request) }],
  };
  try {
    let response;
    try {
      // If the model declines a batch, Anthropic retries it on another model in the same call.
      response = await client.beta.messages.create({ ...base, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
    } catch (error) {
      // An account or model that does not take the fallback option still gets its answer.
      if (!(error instanceof Anthropic.BadRequestError)) throw error;
      response = await client.messages.create(base);
    }
    if (response.stop_reason === 'refusal') throw new AiError('refused');
    const text = response.content.find((block) => block.type === 'text');
    if (!text || text.type !== 'text') throw new AiError('other', `Claude returned no text (stop reason: ${response.stop_reason})`);
    return readResults(
      text.text,
      request.posts.map((post) => post.id),
    );
  } catch (error) {
    if (error instanceof AiError) throw error;
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) throw new AiError('auth', detail(error));
    if (error instanceof Anthropic.RateLimitError) throw new AiError('rate-limit', detail(error));
    if (error instanceof Anthropic.APIConnectionError) throw new AiError('network', error.message);
    if (error instanceof Anthropic.APIError) throw new AiError('other', detail(error));
    throw new AiError('other', error instanceof Error ? error.message : String(error));
  }
};
