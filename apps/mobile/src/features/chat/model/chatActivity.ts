import type { TranslationKey } from '@/shared/i18n/translations';
import type { ChatMessage, EmotionalProfile } from '../types/chat';

export type ChatPhase = 'idle' | 'thinking' | 'streaming' | 'error';

export const deriveChatPhase = (active?: ChatMessage, last?: ChatMessage): ChatPhase =>
  active ? (active.content.length > 0 ? 'streaming' : 'thinking') : last?.error ? 'error' : 'idle';

export const activityForProfile = (profile: EmotionalProfile): TranslationKey =>
  profile.goals.length > 0
    ? 'chat.activity.goals'
    : profile.habits.length > 0
      ? 'chat.activity.habits'
      : 'chat.activity.waiting';
