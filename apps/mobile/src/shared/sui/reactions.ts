/**
 * Reacciones de ánimo de Sui — puro, sin React ni I/O.
 *
 * El vínculo no se fabrica con animación: se fabrica con que Sui **note** lo que
 * la persona hizo. Cada evento del bus de productividad se traduce a una pose
 * corta y una frase opcional; acá vive sólo el mapeo y las guardas, así se
 * puede probar sin montar la app.
 *
 * Guardas del contrato de calidez (`docs/product/PERSONALIDAD_SUI.md`):
 * - Nunca se festeja durante streaming: competiría con la voz de Sui.
 * - Cooldown por defecto de 4 s: cinco logros seguidos no son cinco gestos.
 * - No hay reacción para cosas que la persona no hizo (sin telemetría ajena).
 */

import type { PresencePose } from '@/shared/ui/SuiMark';
import type { TranslationKey } from '@/shared/i18n/translations';
import type { AppEventMap } from '@/shared/events/appEventBus';

/** Sólo estos eventos tienen ánimo; el resto se ignora en silencio. */
export type SuiReactionEvent =
  | 'productivity.goalCompleted'
  | 'productivity.habitCompleted'
  | 'productivity.milestoneCompleted'
  | 'productivity.perfectDayReached';

export interface SuiReaction {
  pose: PresencePose;
  /** Clave de copy corto; la pantalla decide si hay espacio para mostrarla. */
  labelKey: TranslationKey | null;
  /** Duración del gesto antes de volver sola al estado de reposo. */
  durationMs: number;
}

export const SUI_REACTION_COOLDOWN_MS = 4000;
export const SUI_REACTION_DURATION_MS = 1200;

const REACTIONS: Record<SuiReactionEvent, SuiReaction> = {
  // Una meta cerrada es el logro más grande del día: fiesta breve.
  'productivity.goalCompleted': {
    pose: 'cheer',
    labelKey: 'sui.reaction.goalDone',
    durationMs: SUI_REACTION_DURATION_MS,
  },
  // El hábito es constancia, no hazaña: asentir reconoce sin inflar.
  'productivity.habitCompleted': {
    pose: 'nod',
    labelKey: 'sui.reaction.habitDone',
    durationMs: SUI_REACTION_DURATION_MS,
  },
  // Un hito intermedio merece el mismo «dale» que un hábito.
  'productivity.milestoneCompleted': {
    pose: 'nod',
    labelKey: 'sui.reaction.habitDone',
    durationMs: SUI_REACTION_DURATION_MS,
  },
  // El día completo se celebra y se despide: se descansa, no se sigue.
  'productivity.perfectDayReached': {
    pose: 'cheer',
    labelKey: 'sui.reaction.perfectDay',
    durationMs: SUI_REACTION_DURATION_MS,
  },
};

/** Eventos que el mapa cubre, tipados para no aceptar nombres inventados. */
export const SUI_REACTION_EVENTS = Object.keys(REACTIONS) as SuiReactionEvent[];

export const reactionForEvent = (event: SuiReactionEvent): SuiReaction => REACTIONS[event];

export interface ReactionGateInput {
  /** Hora (ms) de la última reacción mostrada; -Infinity si nunca hubo. */
  lastReactionAt: number;
  now: number;
  /** Sui está hablando o esperando: nunca se reacciona encima de eso. */
  streaming: boolean;
  /** Si el vínculo está apagado en Ajustes, no hay gesto ni copy. */
  enabled: boolean;
  cooldownMs?: number;
}

/**
 * Decide si una reacción puede mostrarse. Devuelve `false` sin efectos: quien
 * llama no necesita saber por qué, sólo si le toca.
 */
export const canReact = ({
  lastReactionAt,
  now,
  streaming,
  enabled,
  cooldownMs = SUI_REACTION_COOLDOWN_MS,
}: ReactionGateInput): boolean => {
  if (!enabled) return false;
  if (streaming) return false;
  if (!Number.isFinite(now)) return false;
  return now - lastReactionAt >= cooldownMs;
};

/**
 * Evento → reacción, o `null` si el evento no tiene ánimo asociado.
 * Existe para que el hook no tenga que hacer un cast ni un mapa propio.
 */
export const reactionForBusEvent = (
  event: keyof AppEventMap,
): SuiReaction | null =>
  SUI_REACTION_EVENTS.includes(event as SuiReactionEvent)
    ? REACTIONS[event as SuiReactionEvent]
    : null;
