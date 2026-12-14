import { AiError, type Classifier, readResults, SYSTEM, userMessage } from './prompt';

// Clients for the other services a user can connect. Each request goes straight
// from this browser to the chosen service with the user's own key.

type Reply = { status: number; json: unknown; text: string };

/** How long to wait before asking once more when the service could not be reached. */
const RETRY_MS = 2000;

async function post(url: string, headers: Record<string, string>, body: unknown, retry = RETRY_MS): Promise<Reply> {
  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  } catch (error) {
    // A service can turn the browser away for a moment (a failed CORS check, a dropped
    // connection); one more try a little later usually gets through.
    if (retry > 0) {
      await new Promise((resolve) => setTimeout(resolve, retry));
      return post(url, headers, body, 0);
    }
    throw new AiError('network', error instanceof Error ? error.message : undefined);
  }
  const text = await response.text().catch(() => '');
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Left as text; the caller decides what that means.
  }
  return { status: response.status, json, text };
}

/** Turns a refusal by the service to answer at all into the matching error. */
function check(reply: Reply): unknown {
  if (reply.status >= 200 && reply.status < 300) {
    if (reply.json === null) throw new AiError('other', 'The AI service did not answer with JSON');
    return reply.json;
  }
  const said = (reply.json as { error?: { message?: unknown } } | null)?.error?.message;
  const detail = `${reply.status} ${typeof said === 'string' ? said : reply.text}`.trim().slice(0, 300);
  if (reply.status === 401 || reply.status === 403) throw new AiError('auth', detail);
  if (reply.status === 429) throw new AiError('rate-limit', detail);
  throw new AiError('other', detail);
}

/**
 * Sends the request with its optional extras; if the service says the request
 * itself is wrong (a model that does not know an extra), tries once without them.
 */
async function send(url: string, headers: Record<string, string>, body: object, extras: object): Promise<unknown> {
  const first = await post(url, headers, { ...body, ...extras });
  if (first.status !== 400 || Object.keys(extras).length === 0) return check(first);
  return check(await post(url, headers, body));
}

export const OPENAI_BASE = 'https://api.openai.com/v1';

/**
 * OpenAI, and any service that speaks the same chat-completions protocol:
 * a local model server, or a hosted one such as Baseten, Groq or OpenRouter.
 */
export const classifyWithOpenAi: Classifier = async ({ apiKey, model, baseUrl, effort }, request) => {
  const base = (baseUrl ?? OPENAI_BASE).replace(/\/+$/, '');
  const answer = (await send(
    `${base}/chat/completions`,
    apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    {
      model,
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: userMessage(request) },
      ],
    },
    // Not every compatible service knows these two; they are dropped if refused.
    { response_format: { type: 'json_object' }, ...(baseUrl ? {} : { reasoning_effort: effort }) },
  )) as { choices?: { message?: { content?: unknown; refusal?: unknown } }[] };
  const message = answer.choices?.[0]?.message;
  if (message?.refusal) throw new AiError('refused');
  return readResults(
    message?.content,
    request.posts.map((p) => p.id),
  );
};

export const classifyWithGemini: Classifier = async ({ apiKey, model, effort }, request) => {
  const answer = (await send(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { 'x-goog-api-key': apiKey },
    {
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: userMessage(request) }] }],
      generationConfig: { responseMimeType: 'application/json' },
    },
    { generationConfig: { responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: effort } } },
  )) as { candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[]; promptFeedback?: { blockReason?: unknown } };
  if (answer.promptFeedback?.blockReason) throw new AiError('refused');
  // The answer is the last part that is not the model thinking aloud.
  const parts = answer.candidates?.[0]?.content?.parts ?? [];
  const text = [...parts].reverse().find((part) => !part.thought && typeof part.text === 'string')?.text;
  return readResults(
    text,
    request.posts.map((p) => p.id),
  );
};
