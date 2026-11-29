import { create } from 'zustand';
import { useIntroStore } from '@/shared/account/useIntroStore';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import type { CelebrationKind } from '../model/celebration';
import { getCelebrationXp, playCelebrationHaptic } from '../model/celebration';

type ToastKind = CelebrationKind | 'first_step';

type CelebrationPayload = {
  kind: ToastKind;
  subtitle?: string;
};

type CelebrationState = {
  visible: boolean;
  kind: ToastKind | null;
  subtitle: string;
  xp: number;
  trigger: (payload: CelebrationPayload) => void;
  hide: () => void;
};

let hideTimer: ReturnType<typeof setTimeout> | null = null;

export const useCelebrationStore = create<CelebrationState>((set) => ({
  visible: false,
  kind: null,
  subtitle: '',
  xp: 0,

  trigger: ({ kind, subtitle }) => {
    if (hideTimer) clearTimeout(hideTimer);

    const xp = kind === 'first_step' ? 0 : getCelebrationXp(kind);
    if (kind !== 'first_step') void playCelebrationHaptic(kind);

    set({
      visible: true,
      kind,
      subtitle: subtitle ?? (xp > 0 ? `+${xp} XP` : ''),
      xp,
    });

    hideTimer = setTimeout(() => {
      set({ visible: false });
      hideTimer = null;
    }, 2200);
  },

  hide: () => {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = null;
    set({ visible: false });
  },
}));

export const recognizeFirstSave = () => {
  const intro = useIntroStore.getState();
  if (!intro.introComplete || intro.firstRunGuideDismissed) return;

  intro.dismissFirstRunGuide();
  if (PRODUCT_CONFIG.suiPersonalityEnabled && useSettingsStore.getState().suiPersonalityEnabled) {
    useCelebrationStore.getState().trigger({ kind: 'first_step' });
  }
};
