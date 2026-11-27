/**
 * Puente entre los logros reales y el ánimo de Sui.
 *
 * Escucha el mismo bus que ya dispara las celebraciones (`appEventBus`), pero
 * sólo para el gesto de la mascota: no toca el toast, no duplica telemetría.
 * Las guardas viven en `reactions.ts`, que es puro y testeable.
 *
 * Además guarda el hecho en la memoria corta de Inicio (`onCompleted`), para
 * que mañana Sui pueda reconocer lo que se cerró ayer. El callback es opcional:
 * quien no quiera memoria sólo pasa `enabled`.
 */

import { useEffect, useRef } from 'react';
import { appEventBus } from './appEventBus';
import {
  canReact,
  reactionForBusEvent,
  SUI_REACTION_EVENTS,
  type SuiReactionEvent,
} from '@/shared/sui/reactions';
import { useSuiMoodStore } from '@/shared/sui/suiMoodStore';

interface Options {
  /** Si el vínculo está apagado en Ajustes, Sui no reacciona a nada. */
  enabled: boolean;
  /** Sui está hablando o esperando: festejar encima de eso compite con su voz. */
  streaming: boolean;
  /**
   * Se llama con cada logro real, haya o no gesto. Recibe el id del sujeto para
   * que quien persiste memoria no tenga que adivinar cuál se cerró.
   */
  onCompleted?: (event: SuiReactionEvent, subjectId: string) => void;
}

/** Extrae el id del sujeto del payload del bus, sin acoplarse a su forma. */
const subjectIdOf = (payload: unknown): string => {
  if (!payload || typeof payload !== 'object') return '';
  const value = payload as Record<string, unknown>;
  if (typeof value.goalId === 'string') return value.goalId;
  if (typeof value.habitId === 'string') return value.habitId;
  return '';
};

export const useSuiReactions = ({ enabled, streaming, onCompleted }: Options): void => {
  // En un ref para no re-suscribir el bus en cada cambio de estado del chat.
  const streamingRef = useRef(streaming);
  streamingRef.current = streaming;
  const completedRef = useRef(onCompleted);
  completedRef.current = onCompleted;

  useEffect(() => {
    if (!enabled) {
      useSuiMoodStore.getState().clear();
      return;
    }
    const lastReactionAt = { current: -Infinity };
    const offs = SUI_REACTION_EVENTS.map((event) =>
      appEventBus.on(event, (payload) => {
        completedRef.current?.(event, subjectIdOf(payload));
        const reaction = reactionForBusEvent(event);
        const now = Date.now();
        if (
          !reaction ||
          !canReact({
            lastReactionAt: lastReactionAt.current,
            now,
            streaming: streamingRef.current,
            enabled,
          })
        ) {
          return;
        }
        lastReactionAt.current = now;
        useSuiMoodStore.getState().react(reaction, now);
      }),
    );
    return () => {
      offs.forEach((off) => off());
    };
  }, [enabled]);
};
