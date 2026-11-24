import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { LoginScreen } from '../LoginScreen';
import { RegisterScreen } from '../RegisterScreen';

const mockLogin = jest.fn();
const mockCreate = jest.fn();
const mockGoogle = jest.fn();
const mockMigrate = jest.fn();
const mockRegister = jest.fn();
const mockReload = jest.fn();
const navigation = { reset: jest.fn(), replace: jest.fn(), goBack: jest.fn() };

jest.mock('../../services/emailAuth', () => ({
  signInEmailAccount: (...args: unknown[]) => mockLogin(...args),
  createOrLinkEmailAccount: (...args: unknown[]) => mockCreate(...args),
}));
jest.mock('../../hooks/useGoogleAuth', () => ({
  useGoogleAuth: () => ({ signInWithGoogle: mockGoogle, busy: false }),
}));
jest.mock('../../hooks/useAppleAuth', () => ({
  useAppleAuth: () => ({ available: false, busy: false }),
}));
jest.mock('../../components/AuthScaffold', () => ({
  AuthScaffold: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/features/onboarding/public', () => ({
  useIntroStore: Object.assign(
    (selector: (state: unknown) => unknown) =>
      selector({
        registerAccount: mockRegister,
        setPendingCloudMerge: jest.fn(),
      }),
    { getState: () => ({ setPreviousAnonymousUid: jest.fn() }) },
  ),
}));
jest.mock('@/shared/domain/productivity/public', () => ({
  useProductivityStore: { getState: () => ({ reloadState: mockReload }) },
  hasMeaningfulProductivityData: () => false,
  hasLocalProductivityData: async () => false,
  migrateLocalGuestToUser: jest.fn(),
}));
jest.mock('@/features/accountability/public', () => ({
  migrateAccountabilityGuestToUser: (...args: unknown[]) => mockMigrate(...args),
}));
jest.mock('@/features/engagement/public', () => ({
  migrateEngagementGuestToUser: jest.fn(async () => undefined),
}));
jest.mock('@/shared/infrastructure/firebase/firebase', () => ({
  auth: { currentUser: { uid: 'cuenta', emailVerified: true, isAnonymous: false } },
}));
jest.mock('@/shared/observability/telemetry', () => ({ recordTelemetry: jest.fn() }));
jest.mock('@/shared/i18n/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('@/shared/ui/Ionicons', () => ({ Ionicons: () => null }));
jest.mock('@/shared/ui/SuiLoader', () => ({ SuiLoader: () => null }));
jest.mock('@/shared/theme/theme', () => ({
  SPACING: { xs: 4, sm: 8, md: 16, lg: 24 },
  useAppTheme: () => ({
    colors: new Proxy({}, { get: () => '#000' }),
    radius: { md: 8, full: 28 },
    type: new Proxy({}, { get: () => ({}) }),
  }),
}));

describe('pantallas de acceso', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMigrate.mockResolvedValue(undefined);
    mockReload.mockResolvedValue(undefined);
  });

  it('login acepta contraseña existente de seis caracteres', async () => {
    mockLogin.mockResolvedValueOnce({ ok: true, uid: 'cuenta' });
    const screen = await render(
      <LoginScreen navigation={navigation as never} route={{} as never} />,
    );
    await fireEvent.changeText(
      screen.getByPlaceholderText('name@example.com'),
      'correo@example.com',
    );
    await fireEvent.changeText(screen.getByPlaceholderText('••••••••'), '123456');
    await fireEvent.press(screen.getByLabelText('auth.signIn'));
    await waitFor(() => expect(navigation.reset).toHaveBeenCalled());
    expect(mockLogin).toHaveBeenCalledWith('correo@example.com', '123456');
  });

  it('login informa proveedor deshabilitado', async () => {
    mockLogin.mockResolvedValueOnce({ ok: false, error: 'auth/operation-not-allowed' });
    const screen = await render(
      <LoginScreen navigation={navigation as never} route={{} as never} />,
    );
    await fireEvent.changeText(
      screen.getByPlaceholderText('name@example.com'),
      'correo@example.com',
    );
    await fireEvent.changeText(screen.getByPlaceholderText('••••••••'), '123456');
    await fireEvent.press(screen.getByLabelText('auth.signIn'));
    await waitFor(() => expect(screen.getByText('auth.providerUnavailable')).toBeTruthy());
    expect(navigation.reset).not.toHaveBeenCalled();
  });

  it.each([LoginScreen, RegisterScreen])(
    'error de migración social queda visible y libera formulario',
    async (Screen) => {
      mockGoogle.mockResolvedValueOnce({ ok: true, uid: 'cuenta', linked: true });
      mockMigrate.mockRejectedValueOnce(new Error('almacenamiento'));
      const screen = await render(<Screen navigation={navigation as never} route={{} as never} />);
      await fireEvent.press(screen.getByLabelText('auth.google'));
      await waitFor(() => expect(screen.getByText('auth.sessionError')).toBeTruthy());
      expect(navigation.reset).not.toHaveBeenCalled();
      expect(screen.getByPlaceholderText('name@example.com').props.editable).toBe(true);
    },
  );

  it('registro exitoso sin correo evita duplicar alta y lleva a verificar desde Ajustes', async () => {
    mockCreate.mockResolvedValueOnce({ ok: true, uid: 'cuenta', verificationSent: false });
    const screen = await render(
      <RegisterScreen navigation={navigation as never} route={{} as never} />,
    );
    await fireEvent.changeText(
      screen.getByPlaceholderText('name@example.com'),
      'correo@example.com',
    );
    const passwords = screen.getAllByPlaceholderText('••••••••');
    await fireEvent.changeText(passwords[0], '12345678');
    await fireEvent.changeText(passwords[1], '12345678');
    await fireEvent.press(screen.getByLabelText('auth.create'));
    await waitFor(() => expect(screen.getByText('auth.verifyFailed')).toBeTruthy());
    expect(mockRegister).toHaveBeenCalledWith(false);
    await fireEvent.press(screen.getByLabelText('auth.verifyInSettings'));
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(navigation.reset).toHaveBeenCalledWith({
      index: 1,
      routes: [{ name: 'Home' }, { name: 'Settings' }],
    });
  });

  it('fallo de migración tras alta permite recuperar sesión sin duplicar cuenta', async () => {
    mockCreate.mockResolvedValueOnce({ ok: true, uid: 'cuenta', verificationSent: true });
    mockMigrate.mockRejectedValueOnce(new Error('almacenamiento'));
    const screen = await render(
      <RegisterScreen navigation={navigation as never} route={{} as never} />,
    );
    await fireEvent.changeText(
      screen.getByPlaceholderText('name@example.com'),
      'correo@example.com',
    );
    const passwords = screen.getAllByPlaceholderText('••••••••');
    await fireEvent.changeText(passwords[0], '12345678');
    await fireEvent.changeText(passwords[1], '12345678');
    await fireEvent.press(screen.getByLabelText('auth.create'));
    await waitFor(() => expect(screen.getByText('auth.sessionError')).toBeTruthy());
    expect(mockRegister).toHaveBeenCalledWith(false);
    expect(screen.queryByLabelText('auth.create')).toBeNull();
    await fireEvent.press(screen.getByLabelText('auth.verifyInSettings'));
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
});
