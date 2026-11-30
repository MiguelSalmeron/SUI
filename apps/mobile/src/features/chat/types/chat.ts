import type { FocusTarget } from '@/shared/focus/focusTypes';
import type { ChatPlanProposal } from '@sui/contracts';
import type {
  ApplyChatPlanInput,
  ChatPlanDestination,
  ChatPlanResult,
} from '@/shared/domain/productivity/public';
/**
 * Tipos y constantes del módulo de Chatbot IA (asistencia emocional).
 *
 * Privacidad: el historial vive SOLO en el dispositivo (AsyncStorage) y
 * caduca a las CHAT_TTL_MS. No se sincroniza a la nube.
 */

export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatPlanDraft {
  edited?: { title: string; milestones: { id: string; title: string; minutes: string }[] };
  proposal: ChatPlanProposal;
  operationId: string;
  owner: string | null;
  selectedIds: string[];
  destination: ChatPlanDestination;
  confirmed?: ApplyChatPlanInput;
  saved?: ChatPlanResult;
  invalidated?: boolean;
}

export interface ChatFocusOffer {
  target: FocusTarget;
  minutes: number;
}

export interface ChatMessage {
  plan?: ChatPlanDraft;
  focus?: ChatFocusOffer;
  id: string;
  role: ChatRole;
  content: string;
  /** epoch ms — se usa para la caducidad de 48h. */
  createdAt: number;
  /** true mientras el asistente está escribiendo en streaming. */
  streaming?: boolean;
  /** true si el envío falló (permite reintento / aviso en UI). */
  error?: boolean;
}

/** Caducidad del historial local: 48 horas. */
export const CHAT_TTL_MS = 48 * 60 * 60 * 1000;

/** Cuántos turnos previos se inyectan en el prompt (control de costos). */
export const CONTEXT_WINDOW = 10;

/** Límite de caracteres del input del usuario (control de costos/tokens). */
export const MAX_INPUT_CHARS = 1000;

export const CHAT_CONTENT_WIDTH = 720;

/**
 * "Ficha de Estado Emocional": contexto derivado del onboarding que se inyecta
 * como system prompt en cada conversación para personalizar la empatía.
 *
 * Acá sólo viajan títulos y conteos ya visibles en la app: nada sensible se
 * inventa ni se pide de más, así el modelo ancla sin adivinar tu vida.
 */
export interface EmotionalProfile {
  name: string;
  botPersonality?: 'calm' | 'direct' | 'coach' | null;
  goals: string[];
  /** Hábitos activos ya formateados (p. ej. `Caminar (racha 4)`). */
  habits: string[];
  /** Momento local del día: afina el saludo sin pedir la hora. */
  timeOfDay?: 'morning' | 'afternoon' | 'evening' | 'night';
  /** Racha global de constancia, 0 si no hay. */
  streak?: number;
  locale: 'es' | 'en';
}

/** Mensaje (payload) listo para enviar al proxy: solo role + content. */
export interface PromptMessage {
  role: ChatRole;
  content: string;
}
