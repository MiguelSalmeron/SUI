import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AccountMode, ConsentRecord, IntroStep, UserIntention } from './introTypes';

export const INTRO_STORAGE_KEY = 'sui-onboarding-v3';
const INTRO_STORAGE_VERSION = 6;

export interface IntroState {
  hydrated: boolean;
  step: IntroStep;
  introComplete: boolean;
  accountMode: AccountMode;
  syncEnabled: boolean;
  consent: ConsentRecord | null;
  userIntention: UserIntention | null;
  firstRunGuideDismissed: boolean;
  technicalAuthPending: boolean;
  pendingCloudMerge: boolean;
  previousAnonymousUid: string | null;
  /**
   * Instante ISO de la siembra de arranque, o `null` si nunca corrió.
   *
   * Es el candado de idempotencia del sembrado: junto con "no hay metas ni
   * hábitos" evita sembrar dos veces al volver atrás en el flujo o al repetir
   * el primer ingreso. Además marca que el usuario ya pasó por Home con ejemplo,
   * así que descartarlo no lo vuelve a traer.
   */
  starterSeededAt: string | null;
  seededIntention: UserIntention | null;
  /**
   * Primer día local (`YYYY-MM-DD`) que abrió esta instalación.
   *
   * Es la base del embudo D1. Se guarda aparte de `starterSeededAt` porque
   * sobrevive al reset del onboarding: medimos la instalación, no la cuenta.
   */
  firstOpenedDate: string | null;
  /** El hit de retención D1 ya se emitió; evita duplicarlo en cada arranque. */
  d1Emitted: boolean;
  setHydrated: (value: boolean) => void;
  /** Registra el arranque y dice si toca emitir el evento D1 (una sola vez). */
  registerAppOpen: () => FunnelOpenResult;
  markStarterSeeded: (intention: UserIntention) => void;
  acceptPolicy: (consent: ConsentRecord) => void;
  setUserIntention: (intention: UserIntention) => void;
  completeIntro: (mode: AccountMode, syncEnabled?: boolean) => void;
  registerAccount: (syncEnabled: boolean) => void;
  setSyncEnabled: (enabled: boolean) => void;
  setTechnicalAuthPending: (pending: boolean) => void;
  setPendingCloudMerge: (pending: boolean) => void;
  setPreviousAnonymousUid: (uid: string | null) => void;
  dismissFirstRunGuide: () => void;
  resetIntro: () => void;
  /**
   * Variante de `resetIntro` para el logout, que además limpia la siembra.
   *
   * Vive en el store y no en la pantalla porque `resetIntro` se llama desde dos
   * sitios (salir y borrar cuenta) y el forget de las marcas tiene que ocurrir
   * en los dos, siempre junto al resto del estado de intro.
   */
  resetIntroAndSeeds: () => void;
}

type LegacyIntroState = {
  onboardingComplete?: boolean;
  syncPending?: boolean;
  profile?: { name?: string };
  userIntention?: UserIntention | null;
};

export interface FunnelOpenResult {
  /** `true` sólo la primera vez que la app se abre en un día posterior. */
  emitted: boolean;
  daysSinceInstall: number;
}

/** Clave de día local, alineada con el resto de la app. */
const localDayKey = (date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Días calendario entre dos claves `YYYY-MM-DD`.
 *
 * Se comparan en UTC para que un cambio de horario no produzca fracciones ni
 * brinque un día. Si alguna clave viene corrupta, devuelve `NaN`.
 */
export const daysBetweenDateKeys = (from: string, to: string): number => {
  const parse = (key: string): number => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
    if (!match) return Number.NaN;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  };
  const start = parse(from);
  const end = parse(to);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return Number.NaN;
  return Math.round((end - start) / 86_400_000);
};

export const migrateIntroState = (
  persisted: unknown,
): Pick<
  IntroState,
  | 'step'
  | 'introComplete'
  | 'accountMode'
  | 'syncEnabled'
  | 'consent'
  | 'userIntention'
  | 'firstRunGuideDismissed'
  | 'technicalAuthPending'
  | 'pendingCloudMerge'
  | 'starterSeededAt'
  | 'seededIntention'
  | 'firstOpenedDate'
  | 'd1Emitted'
> => {
  const legacy = (persisted ?? {}) as Partial<IntroState> & LegacyIntroState;
  const wasComplete = legacy.introComplete ?? legacy.onboardingComplete ?? false;
  return {
    step: wasComplete ? 'complete' : 'welcome',
    introComplete: wasComplete,
    accountMode: legacy.accountMode ?? 'local',
    syncEnabled: legacy.syncEnabled ?? false,
    consent: legacy.consent ?? null,
    userIntention: legacy.userIntention ?? null,
    firstRunGuideDismissed: legacy.firstRunGuideDismissed ?? wasComplete,
    technicalAuthPending: legacy.technicalAuthPending ?? legacy.syncPending ?? false,
    pendingCloudMerge: legacy.pendingCloudMerge ?? false,
    // Un usuario previo a la siembra nunca la corrió, así que `null` es lo
    // fiel. Los que ya tienen metas tampoco se siembran: el candado de arrays
    // vacíos en `seedStarterData` los cubre igual.
    starterSeededAt: legacy.starterSeededAt ?? null,
    seededIntention: legacy.seededIntention ?? null,
    firstOpenedDate:
      typeof legacy.firstOpenedDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(legacy.firstOpenedDate)
        ? legacy.firstOpenedDate
        : null,
    d1Emitted: legacy.d1Emitted === true,
  };
};

export const useIntroStore = create<IntroState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      step: 'welcome',
      introComplete: false,
      accountMode: 'local',
      syncEnabled: false,
      consent: null,
      userIntention: null,
      firstRunGuideDismissed: false,
      technicalAuthPending: false,
      pendingCloudMerge: false,
      previousAnonymousUid: null,
      starterSeededAt: null,
      seededIntention: null,
      firstOpenedDate: null,
      d1Emitted: false,
      setHydrated: (hydrated) => set({ hydrated }),
      registerAppOpen: () => {
        const today = localDayKey();
        const state = get();
        if (!state.firstOpenedDate) {
          set({ firstOpenedDate: today });
          return { emitted: false, daysSinceInstall: 0 };
        }
        const daysSinceInstall = daysBetweenDateKeys(state.firstOpenedDate, today);
        if (!Number.isFinite(daysSinceInstall)) {
          // Dato viejo corrupto: se reancla sin emitir para no ensuciar el embudo.
          set({ firstOpenedDate: today });
          return { emitted: false, daysSinceInstall: 0 };
        }
        if (state.d1Emitted || daysSinceInstall < 1) {
          return { emitted: false, daysSinceInstall };
        }
        set({ d1Emitted: true });
        return { emitted: true, daysSinceInstall };
      },
      acceptPolicy: (consent) => set({ consent }),
      setUserIntention: (userIntention) => set({ userIntention }),
      markStarterSeeded: (seededIntention) =>
        set({ starterSeededAt: new Date().toISOString(), seededIntention }),
      completeIntro: (accountMode, syncEnabled = false) =>
        set({ step: 'complete', introComplete: true, accountMode, syncEnabled }),
      registerAccount: (syncEnabled) =>
        set({ step: 'complete', introComplete: true, accountMode: 'registered', syncEnabled }),
      setSyncEnabled: (syncEnabled) => set({ syncEnabled }),
      setTechnicalAuthPending: (technicalAuthPending) => set({ technicalAuthPending }),
      setPendingCloudMerge: (pendingCloudMerge) => set({ pendingCloudMerge }),
      setPreviousAnonymousUid: (previousAnonymousUid) => set({ previousAnonymousUid }),
      dismissFirstRunGuide: () => set({ firstRunGuideDismissed: true }),
      resetIntro: () =>
        set({
          step: 'welcome',
          introComplete: false,
          accountMode: 'local',
          syncEnabled: false,
          consent: null,
          userIntention: null,
          firstRunGuideDismissed: false,
          technicalAuthPending: false,
          pendingCloudMerge: false,
          previousAnonymousUid: null,
          starterSeededAt: null,
          seededIntention: null,
        }),
      resetIntroAndSeeds: () =>
        set({
          step: 'welcome',
          introComplete: false,
          accountMode: 'local',
          syncEnabled: false,
          consent: null,
          userIntention: null,
          firstRunGuideDismissed: false,
          technicalAuthPending: false,
          pendingCloudMerge: false,
          previousAnonymousUid: null,
          starterSeededAt: null,
          seededIntention: null,
        }),
    }),
    {
      name: INTRO_STORAGE_KEY,
      version: INTRO_STORAGE_VERSION,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: (persisted) => migrateIntroState(persisted) as IntroState,
      partialize: (state) => ({
        step: state.step,
        introComplete: state.introComplete,
        accountMode: state.accountMode,
        syncEnabled: state.syncEnabled,
        consent: state.consent,
        userIntention: state.userIntention,
        firstRunGuideDismissed: state.firstRunGuideDismissed,
        technicalAuthPending: state.technicalAuthPending,
        pendingCloudMerge: state.pendingCloudMerge,
        previousAnonymousUid: state.previousAnonymousUid,
        starterSeededAt: state.starterSeededAt,
        seededIntention: state.seededIntention,
        firstOpenedDate: state.firstOpenedDate,
        d1Emitted: state.d1Emitted,
      }),
      onRehydrateStorage: () => (state) => state?.setHydrated(true),
    },
  ),
);

export type { UserIntention } from './introTypes';
