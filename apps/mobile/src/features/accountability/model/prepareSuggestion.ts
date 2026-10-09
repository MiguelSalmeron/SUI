/**
 * Propuesta local para apagar el aviso previo.
 *
 * No mira el texto de la alerta ni decide sola. Cuenta ciclos donde la persona
 * abrió el aviso de la hora (`due`) y no el de 20 min antes (`prepare`).
 * Tres seguidos, del más reciente hacia atrás, alcanzan para preguntar.
 * Un `prepare` abierto corta la racha: el aviso previo sí le sirvió.
 */

import type { FollowUpFact } from './accountabilityTypes';

export const PREPARE_SUGGESTION_STREAK = 3;

export const suggestDisablingPrepare = (facts: FollowUpFact[]): boolean => {
  const byCycle = new Map<string, { dueAt: number | null; openedPrepare: boolean }>();
  for (const fact of facts) {
    if (fact.kind !== 'opened') continue;
    const slot = byCycle.get(fact.cycleId) ?? { dueAt: null, openedPrepare: false };
    if (fact.value === 'prepare') slot.openedPrepare = true;
    if (fact.value === 'due') {
      const at = Date.parse(fact.occurredAt);
      if (!Number.isNaN(at) && (slot.dueAt === null || at > slot.dueAt)) slot.dueAt = at;
    }
    byCycle.set(fact.cycleId, slot);
  }

  const responded = [...byCycle.values()]
    .filter((slot) => slot.dueAt !== null)
    .sort((left, right) => (right.dueAt ?? 0) - (left.dueAt ?? 0));

  let streak = 0;
  for (const slot of responded) {
    if (slot.openedPrepare) break;
    streak += 1;
    if (streak >= PREPARE_SUGGESTION_STREAK) return true;
  }
  return false;
};
