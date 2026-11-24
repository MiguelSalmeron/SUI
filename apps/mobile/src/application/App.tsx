import { GoogleCalendarProvider } from '@/features/calendar/public';
import { usePlanningRuntime } from '@/features/planning/public';
import { useIdentitySession } from '@/shared/identity/useIdentitySession';
import { StatusBar } from 'expo-status-bar';
import { useContext, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { AuthContext, AuthProvider, signInAnon } from '@/features/auth/public';
import { useIntroStore } from '@/features/onboarding/public';
import {
  configureNotificationHandler,
  reconcileNightlyReport,
  reconcilePresence,
} from '@/features/settings/public';
import { ThemeProvider, useAppTheme } from '@/shared/theme/theme';
import { AppNavigator } from './navigation/AppNavigator';
import { wrapApplication } from '@/shared/observability/telemetry';
import { useProductivityTelemetry } from '@/shared/events/useProductivityEventEffects';
import { useFunnelTelemetry } from '@/shared/events/useFunnelTelemetry';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import { BootGate } from './components/BootGate';
import { RootErrorBoundary } from './components/RootErrorBoundary';

/**
 * PWA: html/body/#root default white → raya blanca bajo UI dark.
 * Sincroniza chrome del browser con el theme activo.
 */
const useSyncWebChrome = (background: string) => {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    const root = document.documentElement;
    const body = document.body;
    const appRoot = document.getElementById('root');

    root.style.backgroundColor = background;
    root.style.minHeight = '100%';
    body.style.backgroundColor = background;
    body.style.minHeight = '100dvh';
    if (appRoot) {
      appRoot.style.backgroundColor = background;
      appRoot.style.minHeight = '100dvh';
    }

    let themeMeta = document.querySelector('meta[name="theme-color"]');
    if (!themeMeta) {
      themeMeta = document.createElement('meta');
      themeMeta.setAttribute('name', 'theme-color');
      document.head.appendChild(themeMeta);
    }
    themeMeta.setAttribute('content', background);

    const viewport = document.querySelector('meta[name="viewport"]');
    if (viewport) {
      const content = viewport.getAttribute('content') ?? '';
      if (!content.includes('viewport-fit=cover')) {
        viewport.setAttribute('content', `${content.replace(/,\s*$/, '')}, viewport-fit=cover`);
      }
    }
  }, [background]);
};

// Mantener el splash nativo visible hasta que la app esté lista. Se llama en
// scope global (sin await) según recomendación oficial de expo-splash-screen:
// dentro de un componente/hook podría ejecutarse demasiado tarde.
SplashScreen.preventAutoHideAsync();

// Animación de salida del splash (fade suave en iOS, duración en Android).
SplashScreen.setOptions({ duration: 350, fade: true });

// Registro global del handler de notificaciones (una sola vez, fuera del árbol
// de React para que aplique también a notificaciones recibidas en background).
configureNotificationHandler();

/**
 * Reintenta el alta anónima si una sesión previa quedó pendiente de
 * sincronizar (Fase 4: "Falla de Firebase Auth Offline"). Se ejecuta una vez
 * que el Guardián de Estado terminó de rehidratar.
 */
const useRetryPendingAuth = () => {
  const hydrated = useIntroStore((state) => state.hydrated);
  const introComplete = useIntroStore((state) => state.introComplete);
  const accountMode = useIntroStore((state) => state.accountMode);
  const syncPending = useIntroStore((state) => state.technicalAuthPending);
  const setTechnicalAuthPending = useIntroStore((state) => state.setTechnicalAuthPending);

  useEffect(() => {
    if (!hydrated || !introComplete || accountMode !== 'local') return;
    let active = true;
    (async () => {
      const result = await signInAnon();
      if (!active) return;
      setTechnicalAuthPending(result.syncPending);
    })();
    return () => {
      active = false;
    };
  }, [accountMode, hydrated, introComplete, syncPending, setTechnicalAuthPending]);
};

const useReconcileNotifications = () => {
  useEffect(() => {
    // El permiso se pide una sola vez al arrancar. Al volver a primer plano
    // sólo se reponen las franjas que faltan, sin volver a mostrar el diálogo.
    const reconcile = (requestPermission: boolean) => {
      void reconcileNightlyReport();
      void reconcilePresence({ requestPermission });
    };
    const start = () => reconcile(true);
    const removeHydration = useSettingsStore.persist.hasHydrated()
      ? undefined
      : useSettingsStore.persist.onFinishHydration(start);
    if (!removeHydration) start();

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') reconcile(false);
    });
    return () => {
      removeHydration?.();
      subscription.remove();
    };
  }, []);
};

function App() {
  const [boundaryKey, setBoundaryKey] = useState(0);

  return (
    <RootErrorBoundary key={boundaryKey} onRetry={() => setBoundaryKey((value) => value + 1)}>
      <Boot />
    </RootErrorBoundary>
  );
}

function Boot() {
  useRetryPendingAuth();
  useProductivityTelemetry();
  useFunnelTelemetry();
  useReconcileNotifications();

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <BootGate>
            <GoogleCalendarProvider>
              <AppShell />
            </GoogleCalendarProvider>
          </BootGate>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

export default wrapApplication(App);

const AppShell = () => {
  const { user, loading } = useContext(AuthContext);
  const registered = Boolean(
    user &&
    !user.isAnonymous &&
    (!user.providerData.some((p) => p.providerId === 'password') || user.emailVerified),
  );
  useIdentitySession(user?.isAnonymous || !user ? 'local' : user.uid, registered, loading);
  usePlanningRuntime(user?.isAnonymous || !user ? 'local' : user.uid, registered, loading);
  const theme = useAppTheme();
  useSyncWebChrome(theme.colors.background);

  return (
    <>
      <AppNavigator />
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
    </>
  );
};
