/**
 * Enlaces de entrada a la app (deep links + rutas web).
 *
 * Dos superficies comparten este único mapa canónico:
 *
 * 1. Scheme nativo `sui://` (ya declarado en `app.json`): `sui://app/metas`.
 * 2. Web en `https://xsui.app/app/...`: `firebase.json` reescribe `/app/**`
 *    hacia la app exportada, así que un atajo de PWA puede apuntar directo a
 *    `/app/enfoque` sin tocar el estático.
 *
 * React Navigation web resuelve la ubicación por su cuenta. El mismo acceso
 * que nativo valida en Linking se valida en web al convertir la ruta en estado.
 */

import { Linking, Platform } from 'react-native';
import {
  getActionFromState,
  getStateFromPath,
  type LinkingOptions,
} from '@react-navigation/native';
import { useIntroStore } from '@/shared/account/useIntroStore';
import type { RootStackParamList } from '@/shared/navigation/types';

/** Prefijos canónicos: el scheme nativo y la app web publicada en /app. */
export const SUI_LINK_PREFIXES = ['sui://', 'https://xsui.app/app'];

/** `?create=1`/`?create=true` abren el formulario; otros valores no toman nada. */
export const parseCreateParam = (value?: string): boolean | undefined =>
  value === '1' || value === 'true' ? true : undefined;

/**
 * Minutos de una sesión de enfoque por enlace. Rango del producto: el primero
 * (5) coincide con el bloque corto del plan y el segundo (180) con el límite
 * de duración de un bloque de planificación (`usePlanningStore`).
 */
export const parseSessionMinutesParam = (value?: string): number | undefined => {
  if (value === undefined || value === '') return undefined;
  const minutes = Number(value);
  if (!Number.isInteger(minutes)) return undefined;
  if (minutes < 5 || minutes > 180) return undefined;
  return minutes;
};

export const suiLinkingConfig: LinkingOptions<RootStackParamList> = {
  prefixes: SUI_LINK_PREFIXES,
  config: {
    screens: {
      Home: {
        path: 'app',
        screens: {
          Overview: 'inicio',
          Goals: { path: 'metas', parse: { create: parseCreateParam } },
          Habits: { path: 'habitos', parse: { create: parseCreateParam } },
          Calendar: 'agenda',
        },
      },
      Chat: 'chat',
      Pomodoro: { path: 'enfoque', parse: { sessionMinutes: parseSessionMinutesParam } },
      Progress: 'progreso',
      Settings: 'ajustes',
    },
  },
};

const introGateOpen = (): boolean => useIntroStore.getState().introComplete;

const webConfig: LinkingOptions<RootStackParamList>['config'] = {
  screens: {
    ...suiLinkingConfig.config?.screens,
    Welcome: 'app/bienvenida',
    Login: 'app/iniciar-sesion',
    Register: 'app/registro',
    ForgotPassword: 'app/recuperar-clave',
    ProfileSetup: 'app/perfil',
    MergeData: 'app/combinar-datos',
    Pomodoro: {
      path: 'enfoque',
      alias: ['app/enfoque'],
      parse: { sessionMinutes: parseSessionMinutesParam },
    },
  },
};

const pendingDestinationKey = 'sui-onboarding-destination';
let pendingDestination: string | null = null;

const authRoutes = new Set(['Login', 'Register', 'ForgotPassword', 'MergeData', 'ProfileSetup']);

export const allowsWebRoute = (name: string, intro: ReturnType<typeof useIntroStore.getState>) =>
  name === 'Welcome'
    ? !intro.introComplete
    : intro.introComplete ||
      (intro.consent !== null && name !== 'ProfileSetup' && authRoutes.has(name));

const rememberWebDestination = (path: string) => {
  pendingDestination = path;
  try {
    window.sessionStorage.setItem(pendingDestinationKey, path);
  } catch {
    return;
  }
};

export const takeWebDestination = () => {
  let path = pendingDestination;
  pendingDestination = null;
  try {
    path ??= window.sessionStorage.getItem(pendingDestinationKey);
    window.sessionStorage.removeItem(pendingDestinationKey);
  } catch {
    if (!path) return undefined;
  }
  if (!path) return undefined;
  const state = getStateFromPath(path, webConfig);
  const route = state?.routes.at(-1);
  return state && route && route.name !== 'Welcome' && !authRoutes.has(route.name)
    ? getActionFromState(state, webConfig)
    : undefined;
};

export const resolveWebLocation = (path: string) => {
  const normalized = path.replace(/^\/?app\/index\.html(?=\?|$)/, '/app');
  const state = getStateFromPath(normalized, webConfig);
  const route = state?.routes.at(-1);
  const intro = useIntroStore.getState();
  if (intro.introComplete) {
    return route?.name === 'Welcome' ? getStateFromPath('/app', webConfig) : state;
  }

  if (route && allowsWebRoute(route.name, intro)) return state;

  if (
    route &&
    !authRoutes.has(route.name) &&
    (route.name !== 'Home' || route.state?.routes.length)
  ) {
    const [pathname = '', search = ''] = normalized.split('?');
    const params = new URLSearchParams(search);
    const retained = new URLSearchParams();
    for (const key of ['create', 'sessionMinutes']) {
      const value = params.get(key);
      if (value !== null) retained.set(key, value);
    }
    rememberWebDestination(retained.size ? `${pathname}?${retained}` : pathname);
  }
  return getStateFromPath('/app/bienvenida', webConfig);
};

/**
 * URL inicial sólo si la intro ya está lista. En web el documento es la fuente
 * (RNW no garantiza `Linking.getInitialURL` sobre `/app/index.html`); en
 * nativo delega en RN Linking. `null` deja al navegador en su ruta inicial.
 */
const getInitialUrl = async (): Promise<string | null> => {
  if (!introGateOpen()) return null;
  if (Platform.OS === 'web') {
    return typeof document === 'undefined' ? null : document.location.href;
  }
  return (await Linking.getInitialURL()) ?? null;
};

/** Enlaces tibios: nativo escucha el sistema; web escucha el cargado inicial. */
const subscribe = (listen: (url: string) => void): (() => void) => {
  if (Platform.OS === 'web') return () => undefined;
  const subscription = Linking.addEventListener('url', ({ url }) => {
    if (introGateOpen()) listen(url);
  });
  return () => subscription.remove();
};

export const suiLinking: LinkingOptions<RootStackParamList> = {
  ...suiLinkingConfig,
  ...(Platform.OS === 'web' ? { config: webConfig, getStateFromPath: resolveWebLocation } : {}),
  getInitialURL: getInitialUrl,
  subscribe,
};
