const test = require('node:test');
const assert = require('node:assert/strict');
const { parseChatPlan, isChatPlanDate } = require('../dist');
const { isGoal } = require('../dist/validation');
const proposal = () => ({
  title: 'Preparar demo',
  milestones: [1, 2, 3].map((n) => ({ id: `p-${n}`, title: `Paso ${n}`, estimatedMinutes: 10 })),
});

test('propuesta requiere 3–5 hitos; selección confirmada permite uno', () => {
  assert.ok(parseChatPlan(proposal()));
  assert.equal(
    parseChatPlan({ ...proposal(), milestones: proposal().milestones.slice(0, 1) }),
    null,
  );
  assert.ok(parseChatPlan({ ...proposal(), milestones: proposal().milestones.slice(0, 1) }, 1));
  assert.equal(
    parseChatPlan({ ...proposal(), milestones: Array(6).fill(proposal().milestones[0]) }),
    null,
  );
});

test('rechaza títulos vacíos/largos, IDs duplicados, minutos inválidos y fechas imposibles', () => {
  for (const title of ['', '   ', 'x'.repeat(241)])
    assert.equal(parseChatPlan({ ...proposal(), title }), null);
  for (const estimatedMinutes of [0, 181, 1.5, '10', null]) {
    const value = proposal();
    value.milestones[0].estimatedMinutes = estimatedMinutes;
    assert.equal(parseChatPlan(value), null);
  }
  const duplicate = proposal();
  duplicate.milestones[1].id = duplicate.milestones[0].id;
  assert.equal(parseChatPlan(duplicate), null);
  assert.equal(parseChatPlan({ ...proposal(), deadline: '2026-02-30' }), null);
  assert.ok(isChatPlanDate('2028-02-29'));
  assert.ok(parseChatPlan({ ...proposal(), deadline: '2026-12-01' }));
});

test('normaliza contrato y conserva ausencia de fecha', () => {
  const parsed = parseChatPlan({ ...proposal(), title: ' Demo ', destination: 'no-se-acepta' });
  assert.equal(parsed.title, 'Demo');
  assert.equal(Object.hasOwn(parsed, 'deadline'), false);
  assert.equal(Object.hasOwn(parsed, 'destination'), false);
});

test('sync acepta hitos viejos y duración opcional 1–180', () => {
  const goal = {
    id: 'g',
    title: 'Demo',
    deadline: '2026-12-01',
    progress: 0,
    milestones: [{ id: 'm', title: 'Paso', completed: false }],
    completed: false,
    gravity: 'low',
    createdAt: '2026-10-21',
  };
  assert.ok(isGoal(goal));
  for (const value of [1, 20, 180])
    assert.ok(
      isGoal({ ...goal, milestones: [{ ...goal.milestones[0], estimatedMinutes: value }] }),
    );
  for (const value of [0, 181, 1.5, '10'])
    assert.equal(
      isGoal({ ...goal, milestones: [{ ...goal.milestones[0], estimatedMinutes: value }] }),
      false,
    );
});
