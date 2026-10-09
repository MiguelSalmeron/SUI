import { suggestDisablingPrepare } from '../model/prepareSuggestion';
import type { FollowUpFact } from '../model/accountabilityTypes';

const opened = (cycleId: string, stage: 'prepare' | 'due', occurredAt: string): FollowUpFact => ({
  id: `${cycleId}:${stage}`,
  cycleId,
  kind: 'opened',
  occurredAt,
  source: 'notification',
  value: stage,
});

describe('suggestDisablingPrepare', () => {
  it('pregunta tras tres due seguidos sin abrir el prepare', () => {
    const facts = [
      opened('c1', 'due', '2026-09-01T19:00:00.000Z'),
      opened('c2', 'due', '2026-09-02T19:00:00.000Z'),
      opened('c3', 'due', '2026-09-03T19:00:00.000Z'),
    ];
    expect(suggestDisablingPrepare(facts)).toBe(true);
  });

  it('un prepare reciente corta la racha', () => {
    const facts = [
      opened('c1', 'due', '2026-09-01T19:00:00.000Z'),
      opened('c2', 'due', '2026-09-02T19:00:00.000Z'),
      opened('c3', 'due', '2026-09-03T19:00:00.000Z'),
      opened('c3', 'prepare', '2026-09-03T18:40:00.000Z'),
    ];
    expect(suggestDisablingPrepare(facts)).toBe(false);
  });

  it('dos ciclos no alcanzan', () => {
    const facts = [
      opened('c1', 'due', '2026-09-01T19:00:00.000Z'),
      opened('c2', 'due', '2026-09-02T19:00:00.000Z'),
    ];
    expect(suggestDisablingPrepare(facts)).toBe(false);
  });
});
