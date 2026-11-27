/**
 * Puente entre los logros reales y el ánimo de Sui.
 *
 * Escucha el mismo bus que ya dispara las celebraciones (`appEventBus`), pero
 * sólo para el gesto de la mascota: no toca el toast, no duplica telemetría y
 * no escribe datos. Las guardas viven en `reactions.ts`, que es puro y testeable.
 */

import { useEffect, useRef } from 'react';
import { appEventBus } from './appEventBus';
import { canReact, reactionForBusEvent, SUI_REACTION_EVENTS } from '@/shared/sui/reactions';
import { useSuiMoodStore } from '@/shared/sui/suiMoodStore';

interface Options {
  /** Si el vínculo está apagado en Ajustes, Sui no reacciona a nada. */
  enabled: boolean;
  /** Sui está hablando o esperando: festejar encima de eso compite con su voz. */
  streaming: boolean;
}

export const useSuiReactions = ({ enabled, streaming }: Options): void => {
  // En un ref para no re-suscribir el bus en cada cambio de estado del chat.
  const streamingRef = useRef(streaming);
  streamingRef.current = streaming;

  useEffect(() => {
    if (!enabled) {
      useSuiMoodStore.getState().clear();
      return;
    }
    const lastReactionAt = { current: -Infinity };
    const offs = SUI_REACTION_EVENTS.map((event) =>
      appEventBus.on(event, () => {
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
