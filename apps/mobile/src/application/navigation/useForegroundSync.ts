import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useProductivityStore } from '@/shared/domain/productivity/public';

/** Evita ráfagas de inactive/active que manda iOS al abrir el centro de control. */
export const FOREGROUND_SYNC_THROTTLE_MS = 15_000;

/**
 * Jala cambios de la nube al volver a primer plano.
 *
 * Sin esto, el segundo dispositivo sólo se enteraba de lo nuevo al guardar
 * algo o al reiniciar la app. El estado local se lee con `getState()` para no
 * suscribir el hook a cada meta o hábito.
 */
export const useForegroundSync = () => {
  const syncNow = useProductivityStore((state) => state.syncNow);
  const lastSyncAt = useRef(0);

  useEffect(() => {
    const trigger = () => {
      const store = useProductivityStore.getState();
      if (!store.stateLoaded) return;
      const now = Date.now();
      if (now - lastSyncAt.current < FOREGROUND_SYNC_THROTTLE_MS) return;
      lastSyncAt.current = now;
      void syncNow();
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') trigger();
    });
    return () => subscription.remove();
  }, [syncNow]);
};
