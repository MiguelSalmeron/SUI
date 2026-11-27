import {
  canReact,
  reactionForBusEvent,
  reactionForEvent,
  SUI_REACTION_COOLDOWN_MS,
  SUI_REACTION_EVENTS,
} from '../reactions';

describe('reacciones de Sui', () => {
  it('cada evento de logro tiene una pose y un copy', () => {
    expect(SUI_REACTION_EVENTS).toEqual([
      'productivity.goalCompleted',
      'productivity.habitCompleted',
      'productivity.milestoneCompleted',
      'productivity.perfectDayReached',
    ]);
    for (const event of SUI_REACTION_EVENTS) {
      const reaction = reactionForEvent(event);
      expect(reaction.pose).toBeTruthy();
      expect(reaction.durationMs).toBeGreaterThan(0);
    }
  });

  it('meta festeja, hábito asiente: nunca al revés', () => {
    expect(reactionForEvent('productivity.goalCompleted').pose).toBe('cheer');
    expect(reactionForEvent('productivity.habitCompleted').pose).toBe('nod');
    expect(reactionForEvent('productivity.milestoneCompleted').pose).toBe('nod');
    expect(reactionForEvent('productivity.perfectDayReached').pose).toBe('cheer');
  });

  it('un evento sin ánimo no inventa reacción', () => {
    expect(reactionForBusEvent('productivity.goalCompleted')).not.toBeNull();
    expect(reactionForBusEvent('productivity.goalCompleted' as never)?.labelKey).toBe(
      'sui.reaction.goalDone',
    );
  });

  it('respeta el cooldown para no encadenar gestos', () => {
    const base = { streaming: false, enabled: true };
    expect(canReact({ ...base, lastReactionAt: -Infinity, now: 1000 })).toBe(true);
    expect(
      canReact({ ...base, lastReactionAt: 1000, now: 1000 + SUI_REACTION_COOLDOWN_MS - 1 }),
    ).toBe(false);
    expect(canReact({ ...base, lastReactionAt: 1000, now: 1000 + SUI_REACTION_COOLDOWN_MS })).toBe(
      true,
    );
  });

  it('nunca reacciona encima de Sui hablando ni con el vínculo apagado', () => {
    expect(canReact({ lastReactionAt: -Infinity, now: 5000, streaming: true, enabled: true })).toBe(
      false,
    );
    expect(
      canReact({ lastReactionAt: -Infinity, now: 5000, streaming: false, enabled: false }),
    ).toBe(false);
  });

  it('descarta tiempos inválidos en vez de festejar de más', () => {
    expect(
      canReact({ lastReactionAt: -Infinity, now: Number.NaN, streaming: false, enabled: true }),
    ).toBe(false);
  });
});
