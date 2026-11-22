import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { AiError, type Classifier, readResults, SYSTEM, userMessage } from './prompt';

const Answer = z.object({
  results: z.array(z.object({ id: z.string(), tags: z.array(z.string()), category: z.string() })),
});

/**
 * Claude, through Anthropic's own SDK. The request goes straight from this
 * browser to Anthropic with the user's own key; there is no server in between.
 */
export const classifyWithAnthropic: Classifier = async ({ apiKey, model }, request) => {
  // The key is the user's own and lives only in this extension, which is the case this switch exists for.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
  try {
    const response = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      // Sorting posts into topics is light work; ask for little reasoning.
      output_config: { effort: 'low', format: zodOutputFormat(Answer) },
      // If the model declines a batch, Anthropic retries it on another model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content: userMessage(request) }],
    });
    if (response.stop_reason === 'refusal') throw new AiError('refused');
    const text = response.content.find((block) => block.type === 'text');
    if (!text || text.type !== 'text') throw new AiError('other', 'Claude returned no text');
    return readResults(
      text.text,
      request.posts.map((post) => post.id),
    );
  } catch (error) {
    if (error instanceof AiError) throw error;
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) throw new AiError('auth');
    if (error instanceof Anthropic.RateLimitError) throw new AiError('rate-limit');
    if (error instanceof Anthropic.APIConnectionError) throw new AiError('network');
    if (error instanceof Anthropic.APIError) throw new AiError('other', `Anthropic answered with status ${error.status}`);
    throw new AiError('other', error instanceof Error ? error.message : String(error));
  }
};
