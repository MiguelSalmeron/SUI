/**
 * Cómo ajusta Sui su tono según el ánimo que elegiste hoy — puro.
 *
 * La regla central del contrato de calidez: si venís bajo, Sui habla **menos**,
 * no más. Nada de preguntas extra, nada de «¿querés contarme?». Baja el volumen
 * y deja el paso más chico.
 */

import type { SuiDailyMood } from '@/shared/sui/dailyMoodStore';
import type { SuiContext } from './suiContext';

export interface MoodTone {
  /** Si conviene mostrar la burbuja en absoluto. */
  speak: boolean;
  /** Máximo de acciones que se sugieren; `low` propone una sola. */
  maxSteps: number;
  /** Minutos de foco sugeridos; en `low` se acorta el bloque. */
  focusMinutes: number;
  /** Clave de copy que antecede al mensaje, o `null` si no hace falta. */
  prefixKey: 'sui.mood.low' | 'sui.mood.energized' | null;
}

const NEUTRAL: MoodTone = { speak: true, maxSteps: 3, focusMinutes: 25, prefixKey: null };

/**
 * `low` no oculta el acompañamiento: lo hace más chico. Sui sigue ahí, sólo que
 * no pide nada.
 */
export const toneForMood = (mood: SuiDailyMood | null): MoodTone => {
  if (mood === 'low') {
    return { speak: true, maxSteps: 1, focusMinutes: 10, prefixKey: 'sui.mood.low' };
  }
  if (mood === 'energized') {
    return { speak: true, maxSteps: 3, focusMinutes: 25, prefixKey: 'sui.mood.energized' };
  }
  return NEUTRAL;
};

/**
 * ¿Esta burbuja concreta sobrevive al filtro del ánimo? Un día bajo no aguanta
 * cuatro mensajes ni el empujón de «traés 5 pendientes».
 */
export const survivesMood = (context: SuiContext, mood: SuiDailyMood | null): boolean => {
  const tone = toneForMood(mood);
  if (!tone.speak) return false;
  if (mood === 'low') {
    // En un día bajo no se recuerda carga ni se insiste con la agenda.
    return context.kind !== 'carga_alta' && context.kind !== 'oportunidad';
  }
  return true;
};
