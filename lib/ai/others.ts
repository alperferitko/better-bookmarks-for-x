import { AiError, type Classifier, errorForStatus, readResults, SYSTEM, userMessage } from './prompt';

// Clients for the other services a user can connect. Each request goes straight
// from this browser to the chosen service with the user's own key.

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  } catch {
    throw new AiError('network');
  }
  if (!response.ok) throw errorForStatus(response.status);
  try {
    return await response.json();
  } catch {
    throw new AiError('other', 'The AI service did not answer with JSON');
  }
}

export const OPENAI_BASE = 'https://api.openai.com/v1';

/** OpenAI, and any service that speaks the same chat-completions protocol (a local model server, for example). */
export const classifyWithOpenAi: Classifier = async ({ apiKey, model, baseUrl }, request) => {
  const base = (baseUrl ?? OPENAI_BASE).replace(/\/+$/, '');
  const answer = (await post(
    `${base}/chat/completions`,
    apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    {
      model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: userMessage(request) },
      ],
    },
  )) as { choices?: { message?: { content?: unknown; refusal?: unknown } }[] };
  const message = answer.choices?.[0]?.message;
  if (message?.refusal) throw new AiError('refused');
  return readResults(
    message?.content,
    request.posts.map((p) => p.id),
  );
};

export const classifyWithGemini: Classifier = async ({ apiKey, model }, request) => {
  const answer = (await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { 'x-goog-api-key': apiKey },
    {
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: userMessage(request) }] }],
      generationConfig: { responseMimeType: 'application/json' },
    },
  )) as { candidates?: { content?: { parts?: { text?: unknown }[] } }[]; promptFeedback?: { blockReason?: unknown } };
  if (answer.promptFeedback?.blockReason) throw new AiError('refused');
  return readResults(
    answer.candidates?.[0]?.content?.parts?.[0]?.text,
    request.posts.map((p) => p.id),
  );
};
