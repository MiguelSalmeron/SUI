import { MAX_INPUT_CHARS } from '../types/chat';

export type DictationError = 'permission' | 'unavailable' | 'noSpeech' | 'language';

export type DictationEvent =
  | { type: 'ready' | 'end' | 'processing' }
  | { type: 'final' | 'partial'; text: string }
  | { type: 'error'; reason: DictationError };

export type DictationOptions = { id: string; language: string; local: boolean };

export type DictationSession = {
  stop: () => void;
  close: () => void;
};

export type DictationAdapter = {
  supportsLocal: (language: string) => Promise<boolean>;
  requestPermission: () => Promise<boolean>;
  start: (options: DictationOptions, notify: (event: DictationEvent) => void) => DictationSession;
};

export const appendDictation = (draft: string, speech: string): string => {
  const text = speech.trim();
  if (!text || draft.length >= MAX_INPUT_CHARS) return draft;
  const separator = draft && !/\s$/.test(draft) ? ' ' : '';
  const available = MAX_INPUT_CHARS - draft.length - separator.length;
  if (available < 1) return draft;
  const fitting = text.slice(0, available).replace(/[\uD800-\uDBFF]$/, '');
  return fitting ? draft + separator + fitting : draft;
};
