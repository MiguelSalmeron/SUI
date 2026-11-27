/**
 * Memoria corta de Sui — puro, sin React ni I/O.
 *
 * Guarda hechos neutros y acotados para que la burbuja pueda reconocer algo de
 * ayer o saludar al volver. No es historial: es una foto mínima que se degrada
 * sola y se ignora si está vieja o corrupta.
 *
 * Contrato de calidez: nada de «me abandonaste», nada de culpa. Un regreso se
 * reconoce con gusto, no se cobra.
 */

import { localDateKey } from '@/shared/domain/productivity/pure';

/** Una sola clave local; el sufijo v1 permite migrar sin tocar el resto. */
export const SUI_MEMORY_STORAGE_KEY = 'sui-memory-v1';

/** Después de estos días, la memoria deja de ser útil y se descarta. */
export const SUI_MEMORY_TTL_DAYS = 14;

/** Después de estos días sin abrir, corresponde el saludo de regreso. */
export const SUI_BACK_AFTER_DAYS = 2;

/** Tope defensivo: un título recordado nunca es más largo que esto. */
export const SUI_MEMORY_TITLE_LIMIT = 40;

export type SuiMemoryKind = 'goal' | 'habit' | 'milestone' | 'perfect_day';

export interface SuiMemory {
  /** Última cosa que se cerró, para reconocerla al día siguiente. */
  lastKind: SuiMemoryKind | null;
  /** Título recortado; nunca texto libre ni contenido de chat. */
  lastTitle: string | null;
  /** Día local en que se cerró esa última cosa (YYYY-MM-DD). */
  lastCompletedOn: string | null;
  /** Último día en que se abrió Inicio, para saludar al volver. */
  lastSeenOn: string | null;
  /** Racha observada al momento de guardar; sólo se usa para reconocerla. */
  streak: number;
}

export const EMPTY_SUI_MEMORY: SuiMemory = {
  lastKind: null,
  lastTitle: null,
  lastCompletedOn: null,
  lastSeenOn: null,
  streak: 0,
};

const VALID_KINDS: readonly SuiMemoryKind[] = ['goal', 'habit', 'milestone', 'perfect_day'];

/** Diferencia en días entre dos claves locales; `null` si alguna no sirve. */
export const daysBetweenLocalKeys = (from: string, to: string): number | null => {
  const start = Date.parse(`${from}T00:00:00`);
  const end = Date.parse(`${to}T00:00:00`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const days = Math.round((end - start) / 86_400_000);
  return days >= 0 ? days : null;
};

/** Recorta y limpia un título para que quepa en una línea y no arrastre ruido. */
export const clampMemoryTitle = (title: string): string | null => {
  const clean = title.replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  return clean.length > SUI_MEMORY_TITLE_LIMIT
    ? `${clean.slice(0, SUI_MEMORY_TITLE_LIMIT - 1).trimEnd()}…`
    : clean;
};

/**
 * Normaliza lo leído de disco. Cualquier campo raro se descarta en vez de
 * romper la burbuja: una memoria corrupta es lo mismo que no tener memoria.
 */
export const parseSuiMemory = (raw: unknown, today: string): SuiMemory => {
  if (!raw || typeof raw !== 'object') return EMPTY_SUI_MEMORY;
  const value = raw as Partial<Record<keyof SuiMemory, unknown>>;
  const lastSeenOn =
    typeof value.lastSeenOn === 'string' && daysBetweenLocalKeys(value.lastSeenOn, today) !== null
      ? value.lastSeenOn
      : null;
  const lastCompletedOn =
    typeof value.lastCompletedOn === 'string' &&
    daysBetweenLocalKeys(value.lastCompletedOn, today) !== null &&
    (daysBetweenLocalKeys(value.lastCompletedOn, today) ?? Infinity) <= SUI_MEMORY_TTL_DAYS
      ? value.lastCompletedOn
      : null;
  const lastKind =
    typeof value.lastKind === 'string' && VALID_KINDS.includes(value.lastKind as SuiMemoryKind)
      ? (value.lastKind as SuiMemoryKind)
      : null;
  const lastTitle =
    lastCompletedOn && typeof value.lastTitle === 'string'
      ? clampMemoryTitle(value.lastTitle)
      : null;
  const streak =
    typeof value.streak === 'number' && Number.isFinite(value.streak) && value.streak > 0
      ? Math.min(Math.floor(value.streak), 9999)
      : 0;
  return {
    lastKind: lastTitle ? lastKind : null,
    lastTitle,
    lastCompletedOn: lastTitle ? lastCompletedOn : null,
    lastSeenOn,
    streak,
  };
};

export interface MemoryUpdate {
  kind: SuiMemoryKind;
  title: string;
  now: Date;
  streak: number;
}

/** Registra un logro recién cerrado; el título se recorta antes de guardarse. */
export const rememberCompletion = (
  current: SuiMemory,
  { kind, title, now, streak }: MemoryUpdate,
): SuiMemory => {
  const dayKey = localDateKey(now);
  const clean = clampMemoryTitle(title);
  if (!Number.isFinite(now.getTime()) || !clean) return current;
  return {
    ...current,
    lastKind: kind,
    lastTitle: clean,
    lastCompletedOn: dayKey,
    streak: Number.isFinite(streak) && streak > 0 ? Math.floor(streak) : current.streak,
  };
};

/** Marca que la persona abrió Inicio hoy; base del saludo de regreso. */
export const rememberVisit = (current: SuiMemory, today: string): SuiMemory =>
  current.lastSeenOn === today ? current : { ...current, lastSeenOn: today };

export type SuiMemorySignal =
  | { kind: 'back'; days: number }
  | { kind: 'yesterday'; title: string; completedKind: SuiMemoryKind }
  | { kind: 'streak'; streak: number }
  | null;

/**
 * Decide **si** la memoria tiene algo que decir hoy. El límite de una burbuja
 * por día y el descarte los sigue poniendo `suiBubbleStorage`: acá sólo se
 * elige el mensaje más valioso, en este orden:
 *
 * 1. Volviste después de varios días → reconocer el regreso.
 * 2. Ayer cerraste algo → recordarlo con el título.
 * 3. Hay racha viva → mencionarla una vez.
 *
 * Nunca se acumulan: si hay regreso, no además «ayer cerraste».
 */
export const selectMemorySignal = (
  memory: SuiMemory,
  today: string,
  streak: number,
): SuiMemorySignal => {
  const sinceSeen = memory.lastSeenOn ? daysBetweenLocalKeys(memory.lastSeenOn, today) : null;
  if (sinceSeen !== null && sinceSeen >= SUI_BACK_AFTER_DAYS) {
    return { kind: 'back', days: sinceSeen };
  }
  if (memory.lastTitle && memory.lastCompletedOn && memory.lastKind) {
    const sinceCompletion = daysBetweenLocalKeys(memory.lastCompletedOn, today);
    // Un día de diferencia: ayer o hoy mismo (recién cerrado no se repite).
    if (sinceCompletion === 1) {
      return {
        kind: 'yesterday',
        title: memory.lastTitle,
        completedKind: memory.lastKind,
      };
    }
  }
  const effectiveStreak = Number.isFinite(streak) && streak > 0 ? streak : memory.streak;
  if (effectiveStreak >= 3) return { kind: 'streak', streak: effectiveStreak };
  return null;
};
