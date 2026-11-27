/**
 * Ánimo efímero de Sui.
 *
 * Guarda una sola reacción a la vez y la borra sola al vencer, para que la
 * mascota nunca quede festejando algo que ya pasó. No persiste: es ánimo del
 * momento, no memoria (la memoria vive en `features/home`).
 */

import { create } from 'zustand';
import type { PresencePose } from '@/shared/ui/SuiMark';
import type { TranslationKey } from '@/shared/i18n/translations';
import type { SuiReaction } from './reactions';

export interface SuiMood {
  pose: PresencePose;
  labelKey: TranslationKey | null;
  /** Cuándo se encendió; sirve para descartar reacciones viejas. */
  startedAt: number;
}

type SuiMoodState = {
  mood: SuiMood | null;
  react: (reaction: SuiReaction, now?: number) => void;
  clear: () => void;
};

let expiryTimer: ReturnType<typeof setTimeout> | null = null;

const cancelExpiry = () => {
  if (expiryTimer !== null) {
    clearTimeout(expiryTimer);
    expiryTimer = null;
  }
};

export const useSuiMoodStore = create<SuiMoodState>((set) => ({
  mood: null,

  react: (reaction, now = Date.now()) => {
    cancelExpiry();
    set({
      mood: { pose: reaction.pose, labelKey: reaction.labelKey, startedAt: now },
    });
    expiryTimer = setTimeout(() => {
      expiryTimer = null;
      set({ mood: null });
    }, reaction.durationMs);
  },

  clear: () => {
    cancelExpiry();
    set({ mood: null });
  },
}));
