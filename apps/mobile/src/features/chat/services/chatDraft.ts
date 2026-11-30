import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ChatFocusOffer } from '../types/chat';

export const CHAT_DRAFT_KEY = 'sui-chat-draft-v1';

type ContextualDraft = {
  v: 2;
  text: string;
  focus: ChatFocusOffer;
};

export const isChatFocusOffer = (value: unknown): value is ChatFocusOffer => {
  if (!value || typeof value !== 'object' || !('minutes' in value) || !('target' in value)) {
    return false;
  }

  const { target, minutes } = value;
  if (
    typeof minutes !== 'number' ||
    !Number.isInteger(minutes) ||
    minutes < 5 ||
    minutes > 180 ||
    !target ||
    typeof target !== 'object' ||
    !('kind' in target)
  ) {
    return false;
  }

  if (target.kind === 'habit')
    return 'habitId' in target && typeof target.habitId === 'string' && !!target.habitId;
  if (!('goalId' in target) || typeof target.goalId !== 'string' || !target.goalId) return false;
  return (
    target.kind === 'goal' ||
    (target.kind === 'milestone' &&
      'milestoneId' in target &&
      typeof target.milestoneId === 'string' &&
      !!target.milestoneId)
  );
};

export const loadChatDraft = async (): Promise<{ text: string; focus?: ChatFocusOffer }> => {
  const stored = (await AsyncStorage.getItem(CHAT_DRAFT_KEY)) ?? '';
  if (stored.startsWith('{')) {
    try {
      const saved: Partial<ContextualDraft> | null = JSON.parse(stored);
      if (saved?.v === 2 && typeof saved.text === 'string') {
        return isChatFocusOffer(saved.focus)
          ? { text: saved.text, focus: saved.focus }
          : { text: saved.text };
      }
    } catch {
      return { text: stored };
    }
  }
  return { text: stored };
};

export const saveChatDraft = (text: string, focus?: ChatFocusOffer): Promise<void> =>
  AsyncStorage.setItem(CHAT_DRAFT_KEY, focus ? JSON.stringify({ v: 2, text, focus }) : text);
