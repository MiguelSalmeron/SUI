import { localDateKey } from '@/shared/domain/productivity/pure';
import type { TranslationKey } from '@/shared/i18n/translations';
import type { Goal, Habit, TimelineItem } from '@/shared/types/models';
import type { PlanStep } from './dayPlan';

export type SuiContextKind = 'carga_alta' | 'oportunidad' | 'celebracion' | 'clima_demo';

export interface SuiContext {
  kind: SuiContextKind;
  messageKey: TranslationKey;
  draftKey: TranslationKey;
  values: Record<string, string | number>;
}

export interface SuiContextInput {
  goals: readonly Goal[];
  habits: readonly Habit[];
  timelineItems: readonly TimelineItem[];
  dayPlan: readonly PlanStep[];
  now: Date;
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
}: SuiContextInput): SuiContext | null => {
  if ((!goals.length && !habits.length) || !Number.isFinite(now.getTime())) return null;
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

  if (pending >= 5 && title) return context('carga_alta', { pending, title, minutes: 15 });
  if (completed >= 3 && completed / items.size >= 0.5) {
    return context('celebracion', { done: completed, total: items.size });
  }
  if (!step || !title) return null;

  const minute = now.getHours() * 60 + now.getMinutes();
  if (minute < 7 * 60 || minute >= 20 * 60) return null;
  const target = step.target;
  const habit =
    target.kind === 'habit' ? habits.find((item) => item.id === target.habitId) : undefined;
  if (
    habit?.plannedTime &&
    /^(1[6-9]):[0-5]\d$/.test(habit.plannedTime) &&
    minute >= 15 * 60 &&
    minute < 17 * 60
  ) {
    return context('clima_demo', { title });
  }
  return context('oportunidad', { title, minutes: Math.min(20, step.blockMinutes) });
};
