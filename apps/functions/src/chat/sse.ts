import type { ChatCalendarContext } from '@sui/contracts';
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
  responses = false,
  disconnected?: AbortSignal,
  calendar: ChatCalendarContext | null = null,
): Promise<void> {
  const decoder = new TextDecoder();
  const proposalBuffer = proposals || calendar ? new ProposalBuffer(calendar) : null;
  let buffer = '';
  let completed = false;
  let stopped = false;
  let failed = false;
  let remainingSummary = 8000;
  const summaryParts = new Map<string, number>();
  const send = (payload: unknown): void => {
    response.write(`data: ${JSON.stringify(payload)}\n\n`);
  };
  const output = (delta: string) => {
    const content = proposalBuffer ? proposalBuffer.push(delta) : delta;
    if (content) send({ content });
  };
  const event = (raw: string) => {
    if (completed || failed || disconnected?.aborted) return;
    for (const line of raw.split('\n')) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data) continue;
      if (!responses && data === '[DONE]') {
        completed = true;
        continue;
      }
      try {
        const json = JSON.parse(data);
        if (responses) {
          if (json?.type === 'response.completed') {
            completed = true;
            stopped = true;
          } else if (
            json?.type === 'response.incomplete' ||
            json?.type === 'response.failed' ||
            json?.type === 'error'
          ) {
            failed = true;
            send({
              error:
                json.type === 'response.incomplete' ? 'response_incomplete' : 'stream_interrupted',
            });
          } else if (
            json?.type === 'response.output_text.delta' &&
            typeof json.delta === 'string'
          ) {
            output(json.delta);
          } else if (
            json?.type === 'response.reasoning_summary_text.delta' &&
            typeof json.delta === 'string' &&
            remainingSummary > 0
          ) {
            const delta = json.delta.slice(0, remainingSummary);
            remainingSummary -= delta.length;
            const key = `${json.output_index ?? 0}:${json.summary_index ?? 0}`;
            const part = summaryParts.get(key) ?? summaryParts.size;
            summaryParts.set(key, part);
            if (delta)
              response.write(
                `event: reasoning_summary\ndata: ${JSON.stringify({ delta, part })}\n\n`,
              );
          }
          if (completed || failed) return;
          continue;
        }
        const choice = json?.choices?.[0];
        if (choice?.finish_reason === 'stop') stopped = true;
        const delta = choice?.delta?.content;
        if (typeof delta === 'string') output(delta);
      } catch {
        continue;
      }
    }
  };
  try {
    for await (const chunk of upstream.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      let separator: RegExpExecArray | null;
      while ((separator = /\r?\n\r?\n/.exec(buffer))) {
        event(buffer.slice(0, separator.index));
        buffer = buffer.slice(separator.index + separator[0].length);
      }
      if (disconnected?.aborted || (responses && (completed || failed))) break;
    }
    buffer += decoder.decode();
    if (buffer.trim()) event(buffer);
    if (failed || disconnected?.aborted) return;
    if (responses && !completed) send({ error: 'stream_interrupted' });
    else if (proposalBuffer) {
      const result = proposalBuffer.finish();
      if (!completed || !stopped || result.invalid) send({ error: 'proposal_incomplete' });
      else if (result.proposal)
        response.write(
          `event: ${calendar ? 'calendar_proposal' : 'proposal'}\ndata: ${JSON.stringify(result.proposal)}\n\n`,
        );
    }
  } catch (error) {
    if (disconnected?.aborted) return;
    const timeout = isUpstreamTimeout(error);
    logger.error('Stream interrupted', { isTimeout: timeout });
    send({ error: timeout ? 'stream_timeout' : 'stream_interrupted' });
  } finally {
    if (!disconnected?.aborted) {
      response.write('data: [DONE]\n\n');
      response.end();
    }
  }
}
