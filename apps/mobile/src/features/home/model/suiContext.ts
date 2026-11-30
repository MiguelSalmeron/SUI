import { localDateKey } from '@/shared/domain/productivity/pure';
import type { TranslationKey } from '@/shared/i18n/translations';
import type { Goal, Habit, TimelineItem } from '@/shared/types/models';
import type { PlanStep } from './dayPlan';
import type { FocusTarget } from '@/shared/focus/focusTypes';
import type { SuiMemorySignal } from '@/shared/sui/suiMemory';

export type SuiContextKind =
  'carga_alta' | 'oportunidad' | 'celebracion' | 'regreso' | 'memoria' | 'racha';

export interface SuiContext {
  kind: SuiContextKind;
  messageKey: TranslationKey;
  draftKey: TranslationKey;
  values: Record<string, string | number>;
  focus?: { target: FocusTarget; minutes: number };
}

export interface SuiContextInput {
  goals: readonly Goal[];
  habits: readonly Habit[];
  timelineItems: readonly TimelineItem[];
  dayPlan: readonly PlanStep[];
  now: Date;
  /** Memoria corta ya resuelta por `selectMemorySignal`; manda sobre el resto. */
  memorySignal?: SuiMemorySignal;
}

const context = (kind: SuiContextKind, values: SuiContext['values']): SuiContext => ({
  kind,
  messageKey: `home.bubble.${kind}`,
  draftKey: `home.bubble.draft.${kind}`,
  values,
});

export const selectSuiContext = ({
  goals,
  habits,
  timelineItems,
  dayPlan,
  now,
  memorySignal,
}: SuiContextInput): SuiContext | null => {
  if ((!goals.length && !habits.length) || !Number.isFinite(now.getTime())) return null;

  // El vínculo manda: si Sui tiene algo que reconocer (volviste, cerraste algo
  // ayer, hay racha), eso vale más que empujar la próxima tarea de hoy.
  if (memorySignal?.kind === 'back') {
    return context('regreso', { days: memorySignal.days });
  }
  if (memorySignal?.kind === 'yesterday') {
    return context('memoria', {
      title: memorySignal.title,
      kind: memorySignal.completedKind,
    });
  }
  if (memorySignal?.kind === 'streak') {
    return context('racha', { count: memorySignal.streak });
  }

  const today = localDateKey(now);
  const subjects = new Map<string, Goal | Habit>([
    ...goals.map((goal) => [`goal:${goal.id}`, goal] as const),
    ...habits.map((habit) => [`habit:${habit.id}`, habit] as const),
  ]);
  const items = new Map(
    timelineItems
      .filter((item) => item.date === today && subjects.has(`${item.origin}:${item.originalId}`))
      .map((item) => [`${item.origin}:${item.originalId}`, item] as const),
  );
  const completed = [...items.values()].filter((item) => item.completed).length;
  const pending = items.size - completed;
  const step = dayPlan.find((candidate) => {
    const target = candidate.target;
    const subject = subjects.get(
      target.kind === 'habit' ? `habit:${target.habitId}` : `goal:${target.goalId}`,
    );
    return subject && !subject.completed && candidate.title.trim();
  });
  const title = step?.title.trim().slice(0, 60);

  if (pending >= 5 && step && title) {
    return {
      ...context('carga_alta', { pending, title, minutes: 15 }),
      focus: { target: step.target, minutes: 15 },
    };
  }
  if (completed >= 3 && completed / items.size >= 0.5) {
    return context('celebracion', { done: completed, total: items.size });
  }
  if (!step || !title) return null;

  const minute = now.getHours() * 60 + now.getMinutes();
  if (minute < 7 * 60 || minute >= 20 * 60) return null;
  const minutes = Math.min(20, step.blockMinutes);
  return { ...context('oportunidad', { title, minutes }), focus: { target: step.target, minutes } };
};
