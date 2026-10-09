import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  isInQuietHours,
  isRestDay,
  useAccountabilityStore,
} from '@/features/accountability/public';
import { localDateKey } from '@/shared/domain/productivity/pure';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import { selectSuiContext, type SuiContext, type SuiContextInput } from '../model/suiContext';
import {
  canShowSuiBubble,
  dismissSuiBubble,
  loadSuiBubbleDay,
  rememberSuiBubble,
  type SuiBubbleDay,
} from '../services/suiBubbleStorage';

export const useSuiContext = (input: SuiContextInput, loaded: boolean) => {
  const enabled = useSettingsStore((state) => state.contextualHomeEnabled);
  const profile = useAccountabilityStore((state) => state.profile);
  const profileLoaded = useAccountabilityStore((state) => state.stateLoaded);
  const [day, setDay] = useState<SuiBubbleDay | null>(null);
  const [visible, setVisible] = useState<SuiContext | null>(null);
  const [focused, setFocused] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(() =>
    useSettingsStore.persist.hasHydrated(),
  );
  const revision = useRef(0);
  const dayKey = localDateKey(input.now);
  const { goals, habits, timelineItems, dayPlan, now } = input;
  const candidate = useMemo(
    () => selectSuiContext({ goals, habits, timelineItems, dayPlan, now }),
    [goals, habits, timelineItems, dayPlan, now],
  );
  const allowed =
    focused &&
    loaded &&
    profileLoaded &&
    settingsLoaded &&
    enabled &&
    !isInQuietHours(input.now.getHours() * 60 + input.now.getMinutes(), profile.quietHours) &&
    !isRestDay(dayKey, profile.restDays);
  const eligible =
    allowed &&
    candidate !== null &&
    day?.dayKey === dayKey &&
    canShowSuiBubble(day, candidate.kind);

  useEffect(() => {
    const unsubscribe = useSettingsStore.persist.onFinishHydration(() => setSettingsLoaded(true));
    setSettingsLoaded(useSettingsStore.persist.hasHydrated());
    return unsubscribe;
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setFocused(true);
      const refresh = () => {
        const version = ++revision.current;
        void loadSuiBubbleDay(dayKey)
          .then((saved) => {
            if (active && version === revision.current) {
              setDay((current) =>
                current?.dayKey === saved.dayKey && current.dismissed
                  ? { ...saved, dismissed: true }
                  : saved,
              );
            }
          })
          .catch(() => {
            if (active && version === revision.current) setDay(null);
          });
      };
      refresh();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') refresh();
      });
      return () => {
        active = false;
        setFocused(false);
        subscription.remove();
      };
    }, [dayKey]),
  );

  useEffect(() => {
    if (!eligible || !candidate) {
      setVisible(null);
      return;
    }
    let active = true;
    const version = revision.current;
    const timer = setTimeout(() => {
      void rememberSuiBubble(dayKey, candidate.kind)
        .then((saved) => {
          if (!active || version !== revision.current) return;
          setDay(saved);
          setVisible(canShowSuiBubble(saved, candidate.kind) ? candidate : null);
        })
        .catch(() => {
          if (active) setVisible(null);
        });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [eligible, candidate, dayKey]);

  const dismiss = useCallback(() => {
    ++revision.current;
    setVisible(null);
    setDay((current) => ({ dayKey, shown: current?.shown ?? [], dismissed: true }));
    void dismissSuiBubble(dayKey).catch(() => undefined);
  }, [dayKey]);

  return {
    context: allowed && candidate && day?.dayKey === dayKey && !day.dismissed ? visible : null,
    dismiss,
  };
};
