import * as logger from 'firebase-functions/logger';
import { isUpstreamTimeout } from './azure';
import { ProposalBuffer } from './proposal';

interface StreamResponse {
  write: (chunk: string) => unknown;
  end: () => unknown;
}

export async function relayAzureSse(
  upstream: Response,
  response: StreamResponse,
  proposals = false,
): Promise<void> {
  const decoder = new TextDecoder();
  const proposalBuffer = proposals ? new ProposalBuffer() : null;
  let buffer = '';
  let completed = false;
  let stopped = false;
  const send = (payload: unknown): void => {
    response.write(`data: ${JSON.stringify(payload)}\n\n`);
  };
  const event = (raw: string) => {
    for (const line of raw.split('\n')) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      if (data === '[DONE]') {
        completed = true;
        continue;
      }
      try {
        const json = JSON.parse(data);
        const choice = json?.choices?.[0];
        if (choice?.finish_reason === 'stop') stopped = true;
        const delta = choice?.delta?.content;
        if (typeof delta === 'string') {
          const content = proposalBuffer ? proposalBuffer.push(delta) : delta;
          if (content) send({ content });
        }
      } catch {
        continue;
      }
    }
  };
  try {
    for await (const chunk of upstream.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      let separator: number;
      while ((separator = buffer.indexOf('\n\n')) !== -1) {
        event(buffer.slice(0, separator));
        buffer = buffer.slice(separator + 2);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) event(buffer);
    if (proposalBuffer) {
      const result = proposalBuffer.finish();
      if (!completed || !stopped || result.invalid) send({ error: 'proposal_incomplete' });
      else if (result.proposal)
        response.write(`event: proposal\ndata: ${JSON.stringify(result.proposal)}\n\n`);
    }
  } catch (error) {
    const timeout = isUpstreamTimeout(error);
    logger.error('Stream interrupted', { isTimeout: timeout });
    send({ error: timeout ? 'stream_timeout' : 'stream_interrupted' });
  } finally {
    response.write('data: [DONE]\n\n');
    response.end();
  }
}
