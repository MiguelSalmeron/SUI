import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { useGoogleAuth } from '../useGoogleAuth';

const mockPrompt = jest.fn();
const mockExchange = jest.fn();
const mockMigrate = jest.fn();
const mockPopup = jest.fn();
let mockRequest: { clientId: string; redirectUri: string; codeVerifier: string } | null;

jest.mock('expo-auth-session', () => ({
  useIdTokenAuthRequest: () => [mockRequest, null, mockPrompt],
  exchangeCodeAsync: (...args: unknown[]) => mockExchange(...args),
  discovery: {},
}));
jest.mock('@/shared/i18n/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('@/shared/observability/telemetry', () => ({ reportError: jest.fn() }));
jest.mock('../../services/googleAuth', () => ({
  linkOrSignInWithGoogleIdToken: (...args: unknown[]) => mockMigrate(...args),
  signInWithGooglePopup: (...args: unknown[]) => mockPopup(...args),
}));

const originalEnv = { ...process.env };
const originalPlatform = Platform.OS;

describe('Google OAuth', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Platform.OS = 'android';
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web.apps.googleusercontent.com';
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID = 'android.apps.googleusercontent.com';
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = 'ios.apps.googleusercontent.com';
    mockRequest = {
      clientId: 'cliente',
      redirectUri: 'https://example.com',
      codeVerifier: 'verificador',
    };
  });
  afterAll(() => {
    process.env = originalEnv;
    Platform.OS = originalPlatform;
  });

  it.each(['android', 'ios'] as const)(
    'rechaza config faltante %s sin abrir OAuth',
    async (platform) => {
      Platform.OS = platform;
      process.env[
        platform === 'ios'
          ? 'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID'
          : 'EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID'
      ] = '';
      const { result } = await renderHook(useGoogleAuth);
      await act(async () => {
        expect(await result.current.signInWithGoogle()).toMatchObject({
          ok: false,
          error: 'auth.googleUnavailable',
        });
      });
      expect(mockPrompt).not.toHaveBeenCalled();
      expect(result.current.ready).toBe(false);
    },
  );

  it('web usa Firebase sin depender del cliente OAuth externo', async () => {
    Platform.OS = 'web';
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = '';
    mockRequest = null;
    mockPopup.mockResolvedValueOnce({ ok: true, uid: 'cuenta', linked: true });
    const { result } = await renderHook(useGoogleAuth);
    expect(result.current.ready).toBe(true);
    await act(async () => {
      expect(await result.current.signInWithGoogle()).toMatchObject({ ok: true });
    });
    expect(mockPopup).toHaveBeenCalledTimes(1);
    expect(mockPrompt).not.toHaveBeenCalled();
  });

  it('web informa popup bloqueado con i18n', async () => {
    Platform.OS = 'web';
    mockPopup.mockRejectedValueOnce({ code: 'auth/popup-blocked' });
    const { result } = await renderHook(useGoogleAuth);
    await act(async () => {
      await result.current.signInWithGoogle();
    });
    expect(result.current.error).toBe('auth.popupBlocked');
  });

  it('espera request sin abrir OAuth', async () => {
    mockRequest = null;
    const { result } = await renderHook(useGoogleAuth);
    await act(async () => {
      expect(await result.current.signInWithGoogle()).toMatchObject({
        ok: false,
        error: 'auth.googlePreparing',
      });
    });
    expect(mockPrompt).not.toHaveBeenCalled();
  });

  it('cancelación conserva sesión sin migrar', async () => {
    mockPrompt.mockResolvedValueOnce({ type: 'cancel' });
    const { result } = await renderHook(useGoogleAuth);
    await act(async () => {
      expect(await result.current.signInWithGoogle()).toMatchObject({ cancelled: true });
    });
    expect(mockMigrate).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });

  it('usa token recibido para Firebase', async () => {
    mockPrompt.mockResolvedValueOnce({ type: 'success', params: { id_token: 'token-prueba' } });
    mockMigrate.mockResolvedValueOnce({ ok: true, uid: 'cuenta', linked: true });
    const { result } = await renderHook(useGoogleAuth);
    await act(async () => {
      expect(await result.current.signInWithGoogle()).toMatchObject({ ok: true });
    });
    expect(mockMigrate).toHaveBeenCalledWith('token-prueba');
  });

  it('intercambia código nativo con PKCE', async () => {
    Platform.OS = 'android';
    mockPrompt.mockResolvedValueOnce({ type: 'success', params: { code: 'codigo' } });
    mockExchange.mockResolvedValueOnce({ idToken: 'token-prueba' });
    mockMigrate.mockResolvedValueOnce({ ok: true, uid: 'cuenta', linked: false });
    const { result } = await renderHook(useGoogleAuth);
    await act(async () => {
      await result.current.signInWithGoogle();
    });
    expect(mockExchange).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'codigo', extraParams: { code_verifier: 'verificador' } }),
      {},
    );
    expect(mockMigrate).toHaveBeenCalledWith('token-prueba');
  });

  it('fallo del navegador muestra i18n, libera busy y permite reintentar', async () => {
    mockPrompt.mockRejectedValueOnce(new Error('error interno'));
    const { result } = await renderHook(useGoogleAuth);
    await act(async () => {
      await result.current.signInWithGoogle();
    });
    expect(result.current.error).toBe('auth.googleError');
    expect(result.current.busy).toBe(false);
    mockPrompt.mockResolvedValueOnce({ type: 'cancel' });
    await act(async () => {
      await result.current.signInWithGoogle();
    });
    expect(mockPrompt).toHaveBeenCalledTimes(2);
  });
});
