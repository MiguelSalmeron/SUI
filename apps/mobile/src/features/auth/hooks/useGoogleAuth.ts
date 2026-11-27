import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { exchangeCodeAsync } from 'expo-auth-session';
import { useI18n } from '@/shared/i18n/i18n';
import { readEnv } from '@/shared/config/env';
import { reportError } from '@/shared/observability/telemetry';

import { linkOrSignInWithGoogleIdToken, signInWithGooglePopup } from '../services/googleAuth';
import type { MigrationResult } from '../services/accountMigration';

WebBrowser.maybeCompleteAuthSession();

/** Placeholder para satisfacer invariantClientId por plataforma sin crashear el árbol. */
const PLACEHOLDER_CLIENT_ID = 'missing.apps.googleusercontent.com';

const cancelledResult = (): MigrationResult => ({
  ok: false,
  uid: '',
  linked: false,
  cancelled: true,
});

/**
 * Prompt Google OAuth (id_token) → link/sign-in Firebase.
 *
 * Importante: Expo resuelve clientId por OS (`androidClientId` / `iosClientId` /
 * `webClientId`). Hay que pasar también `clientId` (web) como fallback; si no,
 * Android/iOS sin client nativo lanzan en el mount del hook.
 */
export const useGoogleAuth = () => {
  const { t } = useI18n();
  const webClientId = readEnv('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID');
  const androidClientId = readEnv('EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID') || undefined;
  const iosClientId = readEnv('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID') || undefined;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const configured = Boolean(
    Platform.OS === 'web' ||
    (webClientId &&
      (Platform.OS !== 'android' || androidClientId) &&
      (Platform.OS !== 'ios' || iosClientId)),
  );
  const effectiveWebId = configured && webClientId ? webClientId : PLACEHOLDER_CLIENT_ID;

  // Cliente Android nativo: Google solo acepta el redirect reverso
  // com.googleusercontent.apps.<prefijo>:/oauth2redirect (el esquema de la
  // app da 400 invalid_request). El intent-filter vive en AndroidManifest
  // (ver android.intentFilters en app.json como fuente durable).
  const androidRedirectUri =
    Platform.OS === 'android' && configured && androidClientId
      ? `com.googleusercontent.apps.${androidClientId.split('.')[0]}:/oauth2redirect`
      : undefined;

  const [request, , promptAsync] = Google.useIdTokenAuthRequest({
    clientId: effectiveWebId,
    redirectUri: androidRedirectUri,
    webClientId: effectiveWebId,
    androidClientId: configured ? androidClientId || effectiveWebId : PLACEHOLDER_CLIENT_ID,
    iosClientId: configured ? iosClientId || effectiveWebId : PLACEHOLDER_CLIENT_ID,
    selectAccount: true,
  });

  const platformHint = useMemo(() => {
    if (!configured) return t('auth.googleUnavailable');
    return null;
  }, [configured, t]);

  const clearError = useCallback(() => setError(null), [setError]);

  const signInWithGoogle = useCallback(async (): Promise<MigrationResult> => {
    if (inFlightRef.current) {
      return cancelledResult();
    }

    if (!configured) {
      const result: MigrationResult = {
        ok: false,
        uid: '',
        linked: false,
        error: t('auth.googleUnavailable'),
      };
      setError(result.error ?? null);
      return result;
    }

    if (Platform.OS !== 'web' && !request) {
      const result: MigrationResult = {
        ok: false,
        uid: '',
        linked: false,
        error: t('auth.googlePreparing'),
      };
      setError(result.error ?? null);
      return result;
    }

    inFlightRef.current = true;
    setBusy(true);
    setError(null);
    try {
      if (Platform.OS === 'web') return await signInWithGooglePopup();
      if (!request) return cancelledResult();
      if (__DEV__) {
        console.log('[Google Auth] Starting auth flow with:', {
          clientId: request.clientId,
          redirectUri: request.redirectUri,
          platform: Platform.OS,
        });
      }
      const authResult = await promptAsync();

      if (authResult.type === 'dismiss' || authResult.type === 'cancel') {
        return cancelledResult();
      }

      if (authResult.type !== 'success') {
        const result: MigrationResult = {
          ok: false,
          uid: '',
          linked: false,
          error: t('auth.googleError'),
        };
        setError(result.error ?? null);
        return result;
      }

      let idToken = authResult.params.id_token || authResult.authentication?.idToken || '';

      if (!idToken && authResult.params.code) {
        try {
          if (__DEV__) {
            console.log('[Google Auth] Exchanging authorization code with PKCE...');
          }
          const tokenResult = await exchangeCodeAsync(
            {
              clientId: request.clientId,
              code: authResult.params.code,
              redirectUri: request.redirectUri,
              extraParams: {
                code_verifier: request.codeVerifier || '',
              },
            },
            Google.discovery,
          );
          idToken = tokenResult.idToken || '';
        } catch (exchangeErr) {
          if (__DEV__) {
            console.error('[Google Auth] Code exchange failed:', exchangeErr);
          }
          const result: MigrationResult = {
            ok: false,
            uid: '',
            linked: false,
            error: t('auth.googleError'),
          };
          setError(result.error ?? null);
          return result;
        }
      }

      if (!idToken) {
        const result: MigrationResult = {
          ok: false,
          uid: '',
          linked: false,
          error: t('auth.googleError'),
        };
        setError(result.error ?? null);
        return result;
      }

      const migration = await linkOrSignInWithGoogleIdToken(idToken);
      if (!migration.ok) {
        setError(migration.error ?? null);
      }
      return migration;
    } catch (error) {
      reportError(new Error('auth/google/prompt-failed'));
      const code = (error as { code?: string })?.code;
      const message =
        code === 'auth/unauthorized-domain'
          ? t('auth.unauthorizedDomain')
          : code === 'auth/network-request-failed'
            ? t('auth.networkError')
            : code === 'auth/operation-not-allowed'
              ? t('auth.providerUnavailable')
              : code === 'auth/popup-blocked'
                ? t('auth.popupBlocked')
                : t('auth.googleError');
      setError(message);
      return { ok: false, uid: '', linked: false, error: message };
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }, [configured, promptAsync, request, t, setError, setBusy]);

  return useMemo(
    () => ({
      signInWithGoogle,
      busy,
      error,
      ready: configured && (Platform.OS === 'web' || request !== null),
      configured,
      platformHint,
      clearError,
    }),
    [signInWithGoogle, busy, error, configured, request, platformHint, clearError],
  );
};
