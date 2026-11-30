const test = require('node:test');
const assert = require('node:assert/strict');
const { relayAzureSse } = require('../lib/chat/sse');
const { CHAT_PLAN_START, CHAT_PLAN_END } = require('@sui/contracts');
const plan = {
  title: 'Preparar demo',
  milestones: [1, 2, 3].map((n) => ({ id: `p${n}`, title: `Paso ${n}`, estimatedMinutes: 10 })),
};
const delta = (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
const stop = 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
const relay = async (source, enabled = true, broken = false, responses = false) => {
  const bytes = new TextEncoder().encode(source);
  const stream = new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
      if (broken) controller.error(new Error('fallo'));
      else controller.close();
    },
  });
  let result = '';
  await relayAzureSse(
    new Response(stream),
    {
      write: (text) => {
        result += text;
      },
      end() {},
    },
    enabled,
    responses,
  );
  return result;
};
const content = (result) =>
  result
    .split('\n')
    .filter((line) => line.startsWith('data: {'))
    .map((line) => JSON.parse(line.slice(6)))
    .filter((event) => event.content)
    .map((event) => event.content)
    .join('');

test('conversación normal mantiene texto SSE con ambos clientes', async () => {
  for (const enabled of [false, true]) {
    const result = await relay(delta('Acá te acompaño.') + stop, enabled);
    assert.equal(content(result), 'Acá te acompaño.');
    assert.equal(result.includes('event: proposal'), false);
    assert.equal(result.includes('"error"'), false);
  }
});

test('retiene delimitador dividido en cualquier posición y emite propuesta antes de DONE', async () => {
  const block = `${CHAT_PLAN_START}${JSON.stringify(plan)}${CHAT_PLAN_END}`;
  for (let split = 1; split < CHAT_PLAN_START.length; split++) {
    const result = await relay(
      delta('Revisá estos pasos. ') +
        delta(block.slice(0, split)) +
        delta(block.slice(split)) +
        stop,
    );
    assert.equal(content(result), 'Revisá estos pasos. ');
    const match = result.match(/event: proposal\ndata: (.+)\n/);
    assert.deepEqual(JSON.parse(match[1]), plan);
    assert.ok(result.indexOf('event: proposal') < result.indexOf('data: [DONE]'));
    assert.equal(content(result).includes('sui_goal'), false);
  }
});

test('descarta JSON inválido, bloque truncado, finish length y fin ausente', async () => {
  const block = `${CHAT_PLAN_START}${JSON.stringify(plan)}${CHAT_PLAN_END}`;
  for (const suffix of [
    delta(CHAT_PLAN_START + '{') + stop,
    delta(block),
    delta(block) + stop.replace('stop', 'length'),
    delta(CHAT_PLAN_START + 'mal' + CHAT_PLAN_END) + stop,
    delta(CHAT_PLAN_START.slice(0, 10)) + stop,
    delta(block + 'texto extra') + stop,
  ]) {
    const result = await relay(delta('Texto conservado.') + suffix);
    assert.equal(content(result), 'Texto conservado.');
    assert.equal(result.includes('event: proposal'), false);
    assert.ok(result.includes('proposal_incomplete'));
  }
});

test('generación no admite hitos mayores de 20 min ni estructura fuera de contrato', async () => {
  for (const value of [
    { ...plan, milestones: plan.milestones.slice(0, 1) },
    { ...plan, milestones: plan.milestones.map((step) => ({ ...step, estimatedMinutes: 21 })) },
  ]) {
    const result = await relay(
      delta(CHAT_PLAN_START + JSON.stringify(value) + CHAT_PLAN_END) + stop,
    );
    assert.equal(result.includes('event: proposal'), false);
    assert.ok(result.includes('proposal_incomplete'));
  }
});

test('cliente anterior conserva protocolo sin evento nuevo', async () => {
  const result = await relay(delta('Respuesta anterior') + 'data: [DONE]\n\n', false);
  assert.equal(content(result), 'Respuesta anterior');
  assert.equal(result, 'data: {"content":"Respuesta anterior"}\n\ndata: [DONE]\n\n');
});

test('error de transporte nunca publica propuesta parcial', async () => {
  const result = await relay(delta(CHAT_PLAN_START + JSON.stringify(plan)), true, true);
  assert.equal(result.includes('event: proposal'), false);
  assert.ok(result.includes('stream_interrupted'));
});

const responseEvent = (type, fields = {}) =>
  `event: ${type}\r\ndata: ${JSON.stringify({ type, ...fields })}\r\n\r\n`;

test('Responses separa resumen público, respuesta y propuesta en un stream fragmentado', async () => {
  const summary = (text, output_index = 0) =>
    responseEvent('response.reasoning_summary_text.delta', {
      delta: text,
      output_index,
      summary_index: 0,
    });
  const result = await relay(
    responseEvent('response.reasoning_text.delta', { delta: 'oculto' }) +
      summary('Revisé ') +
      summary('opciones.') +
      summary('Elegí un paso.', 2) +
      responseEvent('response.output_text.delta', { delta: 'Acá tenés un paso. ' }) +
      responseEvent('response.output_text.delta', {
        delta: CHAT_PLAN_START + JSON.stringify(plan) + CHAT_PLAN_END,
      }) +
      responseEvent('response.completed'),
    true,
    false,
    true,
  );
  const items = Array.from(result.matchAll(/event: reasoning_summary\ndata: (.+)\n/g), (match) =>
    JSON.parse(match[1]),
  );
  assert.deepEqual(items, [
    { delta: 'Revisé ', part: 0 },
    { delta: 'opciones.', part: 0 },
    { delta: 'Elegí un paso.', part: 1 },
  ]);
  assert.equal(result.includes('oculto'), false);
  assert.equal(content(result), 'Acá tenés un paso. ');
  assert.ok(result.indexOf('event: reasoning_summary') < result.indexOf('data: {"content"'));
  assert.ok(result.indexOf('event: proposal') < result.indexOf('data: [DONE]'));
});

test('Responses conserva texto parcial y no publica propuestas tras un fin incompleto o perdido', async () => {
  const chunk = responseEvent('response.output_text.delta', {
    delta: 'Texto parcial. ' + CHAT_PLAN_START + JSON.stringify(plan) + CHAT_PLAN_END,
  });
  for (const [suffix, error] of [
    [responseEvent('response.incomplete'), 'response_incomplete'],
    [responseEvent('response.failed'), 'stream_interrupted'],
    ['', 'stream_interrupted'],
  ]) {
    const result = await relay(chunk + suffix, true, false, true);
    assert.equal(content(result), 'Texto parcial. ');
    assert.match(result, new RegExp(error));
    assert.doesNotMatch(result, /event: proposal/);
    assert.match(result, /data: \[DONE\]\n\n$/);
  }
});

test('Calendar emite solo propuestas válidas para las referencias autorizadas', async () => {
  const { ProposalBuffer } = require('../lib/chat/proposal');
  const { CALENDAR_PLAN_START, CALENDAR_PLAN_END } = require('@sui/contracts');
  const context = {
    purpose: 'move',
    start: '2026-11-28T00:00:00Z',
    end: '2026-11-29T00:00:00Z',
    timeZone: 'UTC',
    windows: [{ ref: 1, start: '2026-11-28T08:00:00Z', end: '2026-11-28T09:00:00Z' }],
    partial: false,
  };
  const valid = {
    ref: 1,
    title: 'Reunión',
    start: '2026-11-28T09:00:00Z',
    end: '2026-11-28T10:00:00Z',
  };
  for (const proposal of [valid, { ...valid, ref: 2 }]) {
    const buffer = new ProposalBuffer(context);
    const text = 'Preparé el cambio.';
    const prefix = CALENDAR_PLAN_START.slice(0, 7);
    assert.equal(buffer.push(text + prefix), text);
    assert.equal(
      buffer.push(CALENDAR_PLAN_START.slice(7) + JSON.stringify(proposal) + CALENDAR_PLAN_END),
      '',
    );
    assert.deepEqual(buffer.finish().proposal, proposal.ref === 1 ? valid : null);
  }
});
