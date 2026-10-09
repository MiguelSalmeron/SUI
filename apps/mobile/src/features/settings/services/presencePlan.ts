/**
 * Plan puro de presencia. Una franja cada 45 minutos en la ventana activa,
 * más una repetición a los 20 minutos si esa franja no se abrió.
 *
 * No depende de que existan metas: sin sujeto rota un trabajo corto.
 * Si seguimiento o acompañamiento ya van a sonar en la franja, esta se omite
 * para no apilar un tercer aviso. Sin Expo y sin almacenamiento.
 */

import {
  isInQuietHours,
  isRestDay,
  type AccountabilityDay,
  type QuietHours,
} from '@/features/accountability/public';
import type { TranslationKey } from '@/shared/i18n/translations';

/** Prefijo estable. Al reconciliar se reemplaza el lote, no se acumula. */
export const PRESENCE_PREFIX = 'sui-presence:';

/** Ids del pulso horario anterior: se cancelan al pasar a esta capa. */
export const LEGACY_HOURLY_PREFIX = 'sui-hourly:';

const SLOT_MINUTES = 45;
const REISSUE_MINUTES = 20;
/** Menos de esto respecto al disparo o a la repetición: la franja ya está ocupada. */
const OCCUPIED_WINDOW_MS = 22 * 60 * 1000;
const HORIZON_MS = 24 * 60 * 60 * 1000;
const MAX_TITLE_LENGTH = 60;

const OCCUPIED_PREFIXES = ['sui-accountability:', 'sui-engagement:'];

const JOBS = ['openDay', 'pickOne', 'write'] as const;

type PresenceJob = (typeof JOBS)[number];

const COPY: Record<
  PresenceJob | 'subject' | 'reissue' | 'reissueSubject',
  { titleKey: TranslationKey; bodyKey: TranslationKey }
> = {
  openDay: {
    titleKey: 'notifications.presence.openDayTitle',
    bodyKey: 'notifications.presence.openDayBody',
  },
  pickOne: {
    titleKey: 'notifications.presence.pickOneTitle',
    bodyKey: 'notifications.presence.pickOneBody',
  },
  write: {
    titleKey: 'notifications.presence.writeTitle',
    bodyKey: 'notifications.presence.writeBody',
  },
  subject: {
    titleKey: 'notifications.presence.subjectTitle',
    bodyKey: 'notifications.presence.subjectBody',
  },
  reissue: {
    titleKey: 'notifications.presence.reissueTitle',
    bodyKey: 'notifications.presence.reissueBody',
  },
  reissueSubject: {
    titleKey: 'notifications.presence.reissueSubjectTitle',
    bodyKey: 'notifications.presence.reissueSubjectBody',
  },
};

export interface PresenceSubject {
  id: string;
  kind: 'goal' | 'habit';
  title: string;
}

export interface PresenceOccupant {
  identifier: string;
  fireAt: Date;
}

export interface PresenceAlert {
  identifier: string;
  slotId: string;
  fireAt: Date;
  reissue: boolean;
  titleKey: TranslationKey;
  bodyKey: TranslationKey;
  values: Record<string, string | number>;
  subjectId?: string;
  subjectKind?: PresenceSubject['kind'];
  job?: PresenceJob;
}

export interface PresencePlanInput {
  now: Date;
  quietHours: QuietHours;
  restDays: readonly AccountabilityDay[];
  subjects: readonly PresenceSubject[];
  openedSlotIds: readonly string[];
  occupied: readonly PresenceOccupant[];
}

export const presenceSlotId = (dayKey: string, startMinute: number): string =>
  `${dayKey}:${startMinute}`;

export const presenceIdentifier = (slotId: string, reissue = false): string =>
  `${PRESENCE_PREFIX}${slotId}${reissue ? ':re' : ''}`;

const pad2 = (value: number): string => String(value).padStart(2, '0');

const dayKeyOf = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

const minuteOf = (date: Date): number => date.getHours() * 60 + date.getMinutes();

const atMinute = (day: Date, startMinute: number): Date =>
  new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    Math.floor(startMinute / 60),
    startMinute % 60,
    0,
    0,
  );

/**
 * Complemento de las horas de silencio. Si inicio y fin coinciden, el día
 * entero queda activo.
 */
const activeRanges = (quietHours: QuietHours): { startMinute: number; endMinute: number }[] => {
  const { startMinute, endMinute } = quietHours;
  if (startMinute === endMinute) return [{ startMinute: 0, endMinute: 24 * 60 }];
  if (startMinute > endMinute) return [{ startMinute: endMinute, endMinute: startMinute }];
  return [
    { startMinute: 0, endMinute: startMinute },
    { startMinute: endMinute, endMinute: 24 * 60 },
  ];
};

const clipTitle = (title: string): string => title.trim().slice(0, MAX_TITLE_LENGTH);

const usableSubjects = (subjects: readonly PresenceSubject[]): PresenceSubject[] =>
  subjects
    .map((subject) => ({ ...subject, title: clipTitle(subject.title) }))
    .filter((subject) => subject.id.trim() && subject.title)
    .sort((a, b) => a.id.localeCompare(b.id) || a.kind.localeCompare(b.kind));

const copyFor = (
  startMinute: number,
  subjects: PresenceSubject[],
  reissue: boolean,
): Pick<PresenceAlert, 'titleKey' | 'bodyKey' | 'values' | 'subjectId' | 'subjectKind' | 'job'> => {
  const turn = Math.floor(startMinute / SLOT_MINUTES);
  if (subjects.length === 0) {
    const job = JOBS[turn % JOBS.length];
    const copy = reissue ? COPY.reissue : COPY[job];
    return { ...copy, values: {}, ...(reissue ? {} : { job }) };
  }
  const subject = subjects[turn % subjects.length];
  const copy = reissue ? COPY.reissueSubject : COPY.subject;
  return {
    ...copy,
    values: { title: subject.title },
    subjectId: subject.id,
    subjectKind: subject.kind,
  };
};

const isOccupied = (
  fireAt: Date,
  reissueAt: Date | null,
  occupied: readonly PresenceOccupant[],
): boolean => {
  const times = occupied
    .filter((item) => OCCUPIED_PREFIXES.some((prefix) => item.identifier.startsWith(prefix)))
    .map((item) => item.fireAt.getTime());
  const near = (moment: Date) =>
    times.some((time) => Math.abs(time - moment.getTime()) < OCCUPIED_WINDOW_MS);
  return near(fireAt) || (reissueAt !== null && near(reissueAt));
};

/**
 * Franjas de las próximas 24 h. Misma entrada ⇒ mismos ids.
 * La repetición se cae si ya se abrió la franja, si cae en silencio o en un
 * día de descanso.
 */
export const planPresence = (input: PresencePlanInput): PresenceAlert[] => {
  const { now, quietHours, restDays } = input;
  const opened = new Set(input.openedSlotIds);
  const subjects = usableSubjects(input.subjects);
  const horizonEnd = now.getTime() + HORIZON_MS;
  const alerts: PresenceAlert[] = [];
  const inQuiet = (date: Date) => isInQuietHours(minuteOf(date), quietHours);
  const resting = (date: Date) => isRestDay(dayKeyOf(date), [...restDays]);

  for (let offset = 0; offset < 2; offset += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
    if (resting(day)) continue;
    const dayKey = dayKeyOf(day);

    for (const range of activeRanges(quietHours)) {
      for (
        let startMinute = range.startMinute;
        startMinute < range.endMinute;
        startMinute += SLOT_MINUTES
      ) {
        const fireAt = atMinute(day, startMinute);
        const fireMs = fireAt.getTime();
        if (fireMs <= now.getTime() || fireMs > horizonEnd) continue;
        if (inQuiet(fireAt)) continue;

        const reissueAt = new Date(fireMs + REISSUE_MINUTES * 60 * 1000);
        const reissueOk = !inQuiet(reissueAt) && !resting(reissueAt);
        if (isOccupied(fireAt, reissueOk ? reissueAt : null, input.occupied)) continue;

        const slotId = presenceSlotId(dayKey, startMinute);
        const primary = copyFor(startMinute, subjects, false);
        alerts.push({
          identifier: presenceIdentifier(slotId),
          slotId,
          fireAt,
          reissue: false,
          ...primary,
        });

        if (!reissueOk || opened.has(slotId)) continue;
        const again = copyFor(startMinute, subjects, true);
        alerts.push({
          identifier: presenceIdentifier(slotId, true),
          slotId,
          fireAt: reissueAt,
          reissue: true,
          ...again,
        });
      }
    }
  }

  return alerts.sort(
    (a, b) => a.fireAt.getTime() - b.fireAt.getTime() || a.identifier.localeCompare(b.identifier),
  );
};
