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
 * Guard de arranque (PRD §6.1): un enlace no puede saltarse el Bienvenida con
 * la confirmación legal; hasta que `introComplete` sea cierto, `getInitialURL`
 * y `subscribe` ignoran URLs entrantes. La condicción se evalúa en el momento
 * del evento, no en el módulo, porque `BootGate` monta el navegador después de
 * la hidratación y así un enlace frío lanzado ya con la intro lista sí abre.
 *
 * En web sólo coarse la URL inicial (`subscribe` es no-op): el export estático
 * guarda por páginas, así que el caso web relevante son los atajos instalados,
 * que siempre abren una URL nueva.
 */

import { Linking, Platform } from 'react-native';
import type { LinkingOptions } from '@react-navigation/native';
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
  getInitialURL: getInitialUrl,
  subscribe,
};
