jest.mock('@/shared/identity/identitySync', () => ({
  syncIdentity: jest.fn(async () => undefined),
}));
jest.mock('@/shared/observability/telemetry', () => ({ reportError: jest.fn() }));
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const mockSignOutCurrentUser = jest.fn(async () => undefined);
const mockDeleteAnonymousUser = jest.fn(async () => undefined);
const mockResendVerificationEmail = jest.fn(async () => undefined);
const mockRequestPasswordReset = jest.fn(async () => undefined);
const mockDeleteRegisteredAccount = jest.fn(async () => undefined);
const mockClearGoogleEventsCache = jest.fn(async () => undefined);
const mockClearLocalProductivity = jest.fn(async (_uid?: string | null) => undefined);
const mockClearAccountability = jest.fn(async (_uid?: string | null) => undefined);
const mockCancelAccountability = jest.fn(async () => 0);
const mockClearEngagement = jest.fn(async (_uid?: string | null) => undefined);
const mockCancelEngagement = jest.fn(async () => 0);
const mockHandleEngagementAuth = jest.fn(async (_uid?: string | null) => undefined);
const mockHandleAuthUserChanged = jest.fn(async (_uid?: string | null) => undefined);
const mockClearState = jest.fn(async () => undefined);
const mockResetIntro = jest.fn();
const mockNavigation = { navigate: jest.fn(), reset: jest.fn() };
let mockSyncStatus: string = 'synced';
// Modo de cuenta del mock de intro: la pantalla lo lee para Cuenta.
let mockAccountMode: string = 'registered';

const mockUser = {
  uid: 'user-1',
  isAnonymous: false,
  email: 'user@example.com',
  emailVerified: true,
  displayName: null,
  providerData: [{ providerId: 'password' }],
};

jest.mock('@/features/auth/public', () => {
  const React = require('react');
  return {
    AuthContext: React.createContext({ user: mockUser, loading: false }),
    deleteRegisteredAccount: () => mockDeleteRegisteredAccount(),
    signOutCurrentUser: () => mockSignOutCurrentUser(),
    deleteAnonymousUser: () => mockDeleteAnonymousUser(),
    resendVerificationEmail: () => mockResendVerificationEmail(),
    requestPasswordResetForCurrentUser: () => mockRequestPasswordReset(),
  };
});

jest.mock('@/features/calendar/public', () => ({
  clearGoogleEventsCache: () => mockClearGoogleEventsCache(),
}));

jest.mock('@/features/onboarding/public', () => ({
  useIntroStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      accountMode: mockAccountMode,
      syncEnabled: true,
      pendingCloudMerge: false,
      setSyncEnabled: jest.fn(),
      setPendingCloudMerge: jest.fn(),
      resetIntro: mockResetIntro,
      resetIntroAndSeeds: mockResetIntro,
    }),
}));

jest.mock('@/shared/infrastructure/firebase/firebase', () => ({
  auth: { currentUser: mockUser },
}));

jest.mock('@/shared/domain/productivity/public', () => ({
  // La pantalla decide el tablero de cuenta con este helper; acá basta un
  // valor estable porque los casos no prueban la matriz de acceso al sync.
  canSyncProductivity: () => true,
  clearLocalProductivity: (uid?: string | null) => mockClearLocalProductivity(uid),
  useProductivityStore: () => ({
    goals: [{ id: 'g1' }],
    habits: [],
    weeklyHistory: [],
    syncStatus: mockSyncStatus,
    clearState: mockClearState,
    syncNow: jest.fn(async () => undefined),
  }),
}));

jest.mock('@/features/accountability/public', () => ({
  cancelAllAccountabilityNotifications: () => mockCancelAccountability(),
  clearAccountability: (uid?: string | null) => mockClearAccountability(uid),
  useAccountabilityStore: {
    getState: () => ({
      handleAuthUserChanged: (uid?: string | null) => mockHandleAuthUserChanged(uid),
    }),
  },
}));

jest.mock('@/features/engagement/public', () => ({
  EngagementSettingsSection: () => null,
  cancelAllEngagementNotifications: () => mockCancelEngagement(),
  clearEngagement: (uid?: string | null) => mockClearEngagement(uid),
  useEngagementStore: {
    getState: () => ({
      handleAuthUserChanged: (uid?: string | null) => mockHandleEngagementAuth(uid),
    }),
  },
}));

jest.mock('@/shared/config/product', () => ({
  PRODUCT_CONFIG: { accountabilityEnabled: true, engagementEnabled: false },
}));

jest.mock('@/shared/i18n/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

jest.mock('@/shared/theme/theme', () => {
  const colors = new Proxy({}, { get: () => '#000' });
  const radius = new Proxy({}, { get: () => 8 });
  const type = new Proxy({}, { get: () => ({}) });
  return {
    SCREEN_CONTENT_BOTTOM_PADDING: 80,
    SCREEN_MAX_CONTENT_WIDTH: 560,
    SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
    useAppTheme: () => ({ colors, radius, type }),
    useThemeController: () => ({ mode: 'system', setMode: jest.fn() }),
  };
});

jest.mock('@/shared/preferences/useSettingsStore', () => ({
  useSettingsStore: () => ({
    notificationsEnabled: false,
    fontSize: 'medium',
    language: 'es',
    setFontSize: jest.fn(),
    setLanguage: jest.fn(),
  }),
}));

jest.mock('@/shared/ui/Ionicons', () => ({ Ionicons: () => null }));
jest.mock('@/shared/ui/SelectionModal', () => ({ SelectionModal: () => null }));
jest.mock('@/shared/ui/ConfirmModal', () => ({
  ConfirmModal: ({
    visible,
    onConfirm,
    onCancel,
    busy,
    error,
  }: {
    visible: boolean;
    onConfirm: () => void;
    onCancel: () => void;
    busy?: boolean;
    error?: string;
  }) => {
    const React = require('react');
    const { Text, View } = require('react-native');
    return visible
      ? React.createElement(
          View,
          null,
          React.createElement(
            Text,
            { testID: 'confirm-modal', onPress: busy ? undefined : onConfirm },
            'confirm',
          ),
          React.createElement(
            Text,
            { testID: 'cancel-modal', onPress: busy ? undefined : onCancel },
            'cancel',
          ),
          error ? React.createElement(Text, null, error) : null,
        )
      : null;
  },
}));

jest.mock('../../services/notifications', () => ({
  disableNightlyReport: jest.fn(async () => undefined),
  scheduleNightlyReport: jest.fn(async () => 'scheduled'),
}));

import { SettingsScreen } from '../SettingsScreen';
import { AuthContext } from '@/features/auth/public';
import { auth } from '@/shared/infrastructure/firebase/firebase';

const renderScreen = () =>
  render(
    <AuthContext.Provider value={{ user: mockUser as never, loading: false }}>
      <SettingsScreen navigation={mockNavigation as never} route={{} as never} />
    </AuthContext.Provider>,
  );

describe('SettingsScreen estructura clasificada', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSyncStatus = 'synced';
    mockAccountMode = 'registered';
    (auth as { currentUser: typeof mockUser | null }).currentUser = mockUser;
  });

  it('ordena Apariencia, Preferencias, Conectores, Cuenta y Privacidad', async () => {
    const screen = await renderScreen();
    // El orden en el árbol manda: si una sección se mueve, este test truena.
    const titles = screen.getAllByText(
      /^settings\.(appearance|preferences|connections|account|privacy)$/,
    );
    expect(titles.map((node) => node.props.children)).toEqual([
      'settings.appearance',
      'settings.preferences',
      'settings.connections',
      'settings.account',
      'settings.privacy',
    ]);
    expect(screen.queryByText('settings.general')).toBeNull();
  });

  it('no muestra espejo de Google ni exportar en Ajustes', async () => {
    const screen = await renderScreen();
    expect(screen.queryByText('settings.mirrorGoals')).toBeNull();
    expect(screen.queryByText('settings.mirrorHabits')).toBeNull();
    expect(screen.queryByText('settings.export')).toBeNull();
    expect(screen.queryByText('settings.exportDescription')).toBeNull();
  });

  it('la fila de Conectores abre la ruta Connections', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByText('settings.connectionsDescription'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Connections');
  });
});

describe('SettingsScreen cuenta sin tablero de nube', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAccountMode = 'registered';
    (auth as { currentUser: typeof mockUser | null }).currentUser = mockUser;
  });

  it('con error de respaldo activo muestra la línea de error', async () => {
    mockSyncStatus = 'error';
    const screen = await renderScreen();
    expect(screen.getByText('settings.accountError')).toBeTruthy();
    expect(screen.getByText('settings.accountErrorDescription')).toBeTruthy();
  });

  it.each(['synced', 'pending', 'offline', 'syncing'])(
    'con estado %s no anuncia nube, pendiente ni sin conexión',
    async (status) => {
      mockSyncStatus = status;
      const screen = await renderScreen();
      expect(screen.queryByText('settings.accountCloud')).toBeNull();
      expect(screen.queryByText('settings.accountPending')).toBeNull();
      expect(screen.queryByText('settings.accountOffline')).toBeNull();
      expect(screen.queryByText('settings.accountSyncing')).toBeNull();
      expect(screen.queryByText('settings.accountLocalRegistered')).toBeNull();
      expect(screen.queryByText('settings.accountError')).toBeNull();
    },
  );

  it('en modo local muestra vida en el teléfono y protege tus datos', async () => {
    mockAccountMode = 'local';
    mockSyncStatus = 'synced';
    const screen = await renderScreen();
    expect(screen.getByText('settings.accountLocal')).toBeTruthy();
    expect(screen.getByText('settings.accountLocalDescription')).toBeTruthy();
    expect(screen.getByText('settings.protectData')).toBeTruthy();
    expect(screen.queryByText('settings.accountError')).toBeNull();
  });

  it('en modo local con error no muestra la línea de respaldo', async () => {
    mockAccountMode = 'local';
    mockSyncStatus = 'error';
    const screen = await renderScreen();
    expect(screen.queryByText('settings.accountError')).toBeNull();
  });
});

describe('SettingsScreen privacidad', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSyncStatus = 'synced';
    mockAccountMode = 'registered';
    (auth as { currentUser: typeof mockUser | null }).currentUser = mockUser;
  });

  it('logout cancela alertas y cambia memoria sin borrar espacio UID', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByText('settings.logout'));
    await fireEvent.press(screen.getByTestId('confirm-modal'));

    await waitFor(() => expect(mockSignOutCurrentUser).toHaveBeenCalled());
    expect(mockCancelAccountability).toHaveBeenCalled();
    expect(mockHandleAuthUserChanged).toHaveBeenCalledWith(null);
    expect(mockClearAccountability).not.toHaveBeenCalled();
  });

  it('eliminación requiere confirmar y purga únicamente UID después del backend', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByText('settings.delete'));
    expect(mockDeleteRegisteredAccount).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('confirm-modal'));
    await waitFor(() => expect(mockNavigation.reset).toHaveBeenCalled());
    expect(mockDeleteRegisteredAccount).toHaveBeenCalledTimes(1);
    expect(mockSignOutCurrentUser).toHaveBeenCalledTimes(1);
    expect(mockClearAccountability).toHaveBeenCalledWith('user-1');
    expect(mockClearLocalProductivity).toHaveBeenCalledWith('user-1');
    expect(mockCancelAccountability).toHaveBeenCalled();
    expect(mockDeleteRegisteredAccount.mock.invocationCallOrder[0]).toBeLessThan(
      mockClearLocalProductivity.mock.invocationCallOrder[0],
    );
  });

  it('cancelar borrado conserva cuenta y datos', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByText('settings.delete'));
    await fireEvent.press(screen.getByTestId('cancel-modal'));
    expect(screen.queryByTestId('confirm-modal')).toBeNull();
    expect(mockDeleteRegisteredAccount).not.toHaveBeenCalled();
    expect(mockClearLocalProductivity).not.toHaveBeenCalled();
  });

  it.each([
    ['account-deletion-unavailable', 'settings.deleteUnavailable'],
    ['account-deletion-unauthorized', 'settings.deleteUnauthorized'],
    ['account-deletion-failed', 'settings.deleteError'],
  ])('borrado fallido %s mantiene datos y muestra error', async (code, message) => {
    mockDeleteRegisteredAccount.mockRejectedValueOnce(new Error(code));
    const screen = await renderScreen();
    await fireEvent.press(screen.getByText('settings.delete'));
    await fireEvent.press(screen.getByTestId('confirm-modal'));
    await waitFor(() => expect(screen.getByText(message)).toBeTruthy());
    expect(mockClearLocalProductivity).not.toHaveBeenCalled();
    expect(mockClearState).not.toHaveBeenCalled();
    expect(mockSignOutCurrentUser).not.toHaveBeenCalled();
    expect(mockNavigation.reset).not.toHaveBeenCalled();
  });

  it('muestra salida con sesión real aunque intro siga local', async () => {
    mockAccountMode = 'local';
    const screen = await renderScreen();
    expect(screen.getByText('settings.logout')).toBeTruthy();
  });

  it('salida completa pese a fallo de notificaciones y caché, conservando almacenamiento', async () => {
    mockCancelAccountability.mockRejectedValueOnce(new Error('notificaciones'));
    mockClearGoogleEventsCache.mockRejectedValueOnce(new Error('caché'));
    const screen = await renderScreen();
    await fireEvent.press(screen.getByText('settings.logout'));
    await fireEvent.press(screen.getByTestId('confirm-modal'));
    await waitFor(() => expect(mockNavigation.reset).toHaveBeenCalled());
    expect(mockHandleAuthUserChanged).toHaveBeenCalledWith(null);
    expect(mockHandleEngagementAuth).toHaveBeenCalledWith(null);
    expect(mockClearState).toHaveBeenCalledWith({ preserveStorage: true });
    expect(mockResetIntro).toHaveBeenCalled();
    expect(mockClearLocalProductivity).not.toHaveBeenCalled();
  });

  it('signOut fallido muestra error sin limpiar ni navegar', async () => {
    mockSignOutCurrentUser.mockRejectedValueOnce(new Error('auth/network-request-failed'));
    const screen = await renderScreen();
    await fireEvent.press(screen.getByText('settings.logout'));
    await fireEvent.press(screen.getByTestId('confirm-modal'));
    await waitFor(() => expect(screen.getByText('settings.logoutError')).toBeTruthy());
    expect(mockClearState).not.toHaveBeenCalled();
    expect(mockNavigation.reset).not.toHaveBeenCalled();
  });

  it('cambio de contraseña muestra resultado sin depender de Alert web', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByText('settings.changePassword'));
    await waitFor(() => expect(screen.getByText('settings.passwordResetSent')).toBeTruthy());
  });
});

describe('SettingsScreen identidad', () => {
  it('nombre del avatar elimina espacios y cae a correo si queda vacío', async () => {
    const user = mockUser as { displayName: string | null; email: string };
    const previous = user.displayName;
    try {
      user.displayName = '  Ana  ';
      const screen = await renderScreen();
      expect(screen.getByText('Ana').props.children).toBe('Ana');
      await screen.unmount();
      user.displayName = '   ';
      const fallback = await renderScreen();
      expect(fallback.getByText('user')).toBeTruthy();
    } finally {
      user.displayName = previous;
    }
  });
  it('fila abre sheet y cierre conserva pantalla', async () => {
    const screen = await renderScreen();
    await fireEvent.press(screen.getByText('settings.identity'));
    expect(screen.getByText('settings.identityChangePhoto')).toBeTruthy();
    await fireEvent.press(screen.getByText('common.close'));
    expect(screen.queryByText('settings.identityChangePhoto')).toBeNull();
  });
});
