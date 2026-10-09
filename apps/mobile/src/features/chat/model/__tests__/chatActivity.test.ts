import { activityForProfile, deriveChatPhase } from '../chatActivity';
import { buildEmotionalProfile } from '../../services/chatPrompt';
import { chat } from '@/shared/i18n/messages/chat';

it.each([
  [['Proyecto'], [], 'chat.activity.goals'],
  [[], ['Caminar'], 'chat.activity.habits'],
  [['Proyecto'], ['Caminar'], 'chat.activity.goals'],
  [[], [], 'chat.activity.waiting'],
] as const)('contexto preparado %j / %j → %s', (goals, habits, expected) => {
  expect(
    activityForProfile(buildEmotionalProfile({ goals: [...goals], habits: [...habits] })),
  ).toBe(expected);
});

it('usa ficha normalizada, omite títulos vacíos', () => {
  expect(activityForProfile(buildEmotionalProfile({ goals: ['  '], habits: ['Caminar'] }))).toBe(
    'chat.activity.habits',
  );
});

it('deriva estados desde request activo y respuesta final', () => {
  const message = { id: 'a', role: 'assistant' as const, content: '', createdAt: 0 };
  expect(deriveChatPhase()).toBe('idle');
  expect(deriveChatPhase(message)).toBe('thinking');
  expect(deriveChatPhase({ ...message, content: 'Paso' })).toBe('streaming');
  expect(deriveChatPhase(undefined, { ...message, error: true })).toBe('error');
  expect(deriveChatPhase(undefined, message)).toBe('idle');
});

it.each(['es', 'en'] as const)(
  'copy %s cubre cuatro acciones, prompts y actividad sin agenda',
  (locale) => {
    const messages = chat[locale];
    for (const key of ['plan', 'now', 'goals', 'habit'] as const) {
      expect(messages[`chat.quick.${key}`]).toBeTruthy();
      expect(messages[`chat.quick.${key}Prompt`].length).toBeLessThan(1000);
    }
    for (const key of ['goals', 'habits', 'next', 'waiting'] as const) {
      expect(messages[`chat.activity.${key}`]).toBeTruthy();
      expect(messages[`chat.activity.${key}`]).not.toMatch(/agenda|priorit|calendar/i);
    }
  },
);
