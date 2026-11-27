import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  isInQuietHours,
  isRestDay,
  useAccountabilityStore,
} from '@/features/accountability/public';
import { localDateKey, useProductivityStore } from '@/shared/domain/productivity/public';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import { selectSuiContext, type SuiContext, type SuiContextInput } from '../model/suiContext';
import { selectMemorySignal, type SuiMemory, type SuiMemorySignal } from '@/shared/sui/suiMemory';
import {
  loadDailyMood,
  noteMoodAsked,
  rememberDailyMood,
  shouldAskDailyMood,
  skipDailyMood,
  type SuiDailyMood,
} from '@/shared/sui/dailyMoodStore';
import { survivesMood } from '../model/suiMoodTone';
import { loadSuiMemory, rememberSuiVisit } from '@/shared/sui/suiMemoryStore';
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
  const [memory, setMemory] = useState<SuiMemory | null>(null);
  const [mood, setMood] = useState<SuiDailyMood | null>(null);
  const [askMood, setAskMood] = useState(false);

  // La memoria se lee una vez al enfocar: es barata y no debe re-leerse en cada
  // render de la agenda. Se marca la visita DESPUÉS de leer, para que el saludo
  // de regreso se calcule contra el día anterior y no contra hoy mismo.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadSuiMemory(now)
        .then((saved) => {
          if (!active) return;
          setMemory(saved);
          void rememberSuiVisit(now).catch(() => undefined);
        })
        .catch(() => undefined);
      // El ánimo se pregunta con cadencia, no todos los días: si dijo que no o
      // ya respondió, no se insiste hasta que corresponda.
      void loadDailyMood(dayKey)
        .then((snapshot) => {
          if (!active) return;
          setMood(snapshot.entry.mood);
          const shouldAsk = shouldAskDailyMood(snapshot.entry, dayKey, snapshot.meta);
          setAskMood(shouldAsk);
          if (shouldAsk) void noteMoodAsked(dayKey).catch(() => undefined);
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [now, dayKey]),
  );

  // La racha vive en el store de productividad; la memoria sólo la recuerda
  // para poder mencionarla cuando el sujeto ya no está a la vista.
  const streak = useProductivityStore((state) => state.streak);
  const memorySignal: SuiMemorySignal = useMemo(
    () => (memory ? selectMemorySignal(memory, dayKey, streak) : null),
    [memory, dayKey, streak],
  );
  const candidate = useMemo(() => {
    const selected = selectSuiContext({ goals, habits, timelineItems, dayPlan, now, memorySignal });
    // Un día bajo no aguanta el empujón de pendientes: la burbuja se calla ese
    // mensaje, no todos, así que el acompañamiento sigue pero más chico.
    return selected && survivesMood(selected, mood) ? selected : null;
  }, [goals, habits, timelineItems, dayPlan, now, memorySignal, mood]);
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
          // `eligible` ya validó antes de registrar; volver a preguntar acá
          // bloquearía justo los mensajes de un solo uso al mostrarse.
          setVisible(candidate);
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

  const selectMood = useCallback(
    (next: SuiDailyMood) => {
      setMood(next);
      setAskMood(false);
      void rememberDailyMood(next, dayKey).catch(() => undefined);
    },
    [dayKey],
  );

  const skipMood = useCallback(() => {
    setAskMood(false);
    void skipDailyMood(dayKey).catch(() => undefined);
  }, [dayKey]);

  return {
    context: allowed && candidate && day?.dayKey === dayKey && !day.dismissed ? visible : null,
    dismiss,
    mood,
    // Sólo se pregunta si el acompañamiento está habilitado y hay algo que
    // acompañar: preguntar en una app vacía sería ruido.
    askMood: askMood && allowed && loaded,
    selectMood,
    skipMood,
  };
};
