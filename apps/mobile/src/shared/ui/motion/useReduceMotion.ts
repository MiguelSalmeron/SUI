import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Preferencia de reducción de movimiento (§13, §15), compartida por los
 * indicadores indeterminados (`SuiLoader`, `Skeleton`).
 *
 * `null` mientras la preferencia es desconocida: ningún indicador debe animar
 * a ciegas. En web la preferencia viene del navegador.
 */
export const useReduceMotion = (): boolean | null => {
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

  useEffect(() => {
    if (
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
      const update = () => setReduceMotion(preference.matches);
      update();
      preference.addEventListener('change', update);
      return () => preference.removeEventListener('change', update);
    }

    let active = true;
    const enabled = AccessibilityInfo.isReduceMotionEnabled?.();
    if (!enabled) {
      setReduceMotion(false);
      return;
    }
    void enabled
      .then((value) => {
        if (active) setReduceMotion(Boolean(value));
      })
      .catch(() => {
        if (active) setReduceMotion(false);
      });
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (value) => {
      if (active) setReduceMotion(Boolean(value));
    });
    return () => {
      active = false;
      subscription?.remove?.();
    };
  }, []);

  return reduceMotion;
};
