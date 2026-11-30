import {
  AZURE_MODEL,
  AZURE_OPENAI_API_KEY,
  AZURE_URL,
  AZURE_RESPONSES_URL,
  MAX_OUTPUT_TOKENS,
  UPSTREAM_TIMEOUT_MS,
} from './config';
import type { ChatMessage } from './validation';

export async function openAzureStream(
  messages: ChatMessage[],
  proposals = false,
  responses = false,
  disconnect?: AbortSignal,
): Promise<Response> {
  const timeout = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
  const body = responses
    ? {
        input: messages,
        store: false,
        reasoning: { effort: 'medium', summary: 'auto' },
        max_output_tokens: proposals ? 6144 : 4096,
      }
    : {
        messages,
        reasoning_effort: 'low',
        max_completion_tokens: proposals ? 1800 : MAX_OUTPUT_TOKENS,
      };
  return fetch(responses ? AZURE_RESPONSES_URL : AZURE_URL, {
    method: 'POST',
    headers: {
      'api-key': AZURE_OPENAI_API_KEY.value(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: AZURE_MODEL.value(),
      stream: true,
      ...body,
    }),
    signal: disconnect ? AbortSignal.any([timeout, disconnect]) : timeout,
  });
}

export const isUpstreamTimeout = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
