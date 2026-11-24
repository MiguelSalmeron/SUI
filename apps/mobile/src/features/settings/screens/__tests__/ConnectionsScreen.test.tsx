import { fireEvent, render } from '@testing-library/react-native';

type MockProvider = {
  id: string;
  labelKey: string;
  status: string;
  connected: boolean;
  configured: boolean;
  capabilities: { read: boolean; write: boolean; backgroundSync: boolean };
  data: unknown[];
  lastSyncedAt: number | null;
  error: string | null;
  platformHint: string | null;
  connect: jest.Mock;
  sync: jest.Mock;
  disconnect: jest.Mock;
  clearError: jest.Mock;
};

const connectedProvider = (id: string, labelKey: string): MockProvider => ({
  id,
  labelKey,
  status: 'connected',
  connected: true,
  configured: true,
  capabilities: { read: true, write: true, backgroundSync: false },
  data: [],
  lastSyncedAt: null,
  error: null,
  platformHint: null,
  connect: jest.fn(),
  sync: jest.fn(),
  disconnect: jest.fn(),
  clearError: jest.fn(),
});

const calendar = connectedProvider('google-calendar', 'connections.googleCalendar');
const tasks = connectedProvider('google-tasks', 'tasks.title');

// Sólo Calendar declara espejo, así que es el único provider que lo renderiza.
let mockDefinitions: {
  id: string;
  icon: string;
  enabled: () => boolean;
  useProvider: () => unknown;
}[] = [];
let mockMirrorQueueLength = 0;
// Espejo del store real: los switches de Conectores escriben acá mismo.
let mockMirrorGoalsEnabled = true;
let mockMirrorHabitsEnabled = false;
const mockSetMirrorGoalsEnabled = jest.fn();
const mockSetMirrorHabitsEnabled = jest.fn();

jest.mock('@/features/calendar/public', () => ({
  getMirrorQueueLength: () => Promise.resolve(mockMirrorQueueLength),
}));
// El barrel de `connections` expone el hook de Tasks, que llega hasta firebase.
// Se mockea para que la pantalla se pruebe sin inicializar el SDK.
jest.mock('@/shared/infrastructure/firebase/firebase', () => ({
  auth: { currentUser: null },
  getAppCheckToken: jest.fn(async () => null),
}));
jest.mock('../../connectionRegistry', () => ({
  // Getter y no valor: la factoría del mock corre antes de que el cuerpo del
  // test inicialice `mockDefinitions`. Con getter, la pantalla lee el valor
  // vigente en cada render, y `enabled()` decide la visibilidad igual que en
  // producción.
  get CONNECTIONS() {
    return mockDefinitions;
  },
  isConnected: (provider: MockProvider) =>
    provider.connected && provider.status !== 'reauthRequired',
}));
jest.mock('@/shared/preferences/useSettingsStore', () => ({
  useSettingsStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      mirrorGoalsEnabled: mockMirrorGoalsEnabled,
      mirrorHabitsEnabled: mockMirrorHabitsEnabled,
      setMirrorGoalsEnabled: (...args: unknown[]) => mockSetMirrorGoalsEnabled(...args),
      setMirrorHabitsEnabled: (...args: unknown[]) => mockSetMirrorHabitsEnabled(...args),
    }),
}));
jest.mock('@/shared/theme/theme', () => {
  const colors = new Proxy({}, { get: () => '#000' });
  const radius = new Proxy({}, { get: () => 8 });
  const type = new Proxy({}, { get: () => ({}) });
  return {
    SCREEN_CONTENT_BOTTOM_PADDING: 80,
    SPACING: { xs: 4, sm: 8, md: 16, lg: 24 },
    useAppTheme: () => ({ colors, radius, type }),
  };
});
jest.mock('@/shared/i18n/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, formatDate: () => 'fecha' }),
}));
jest.mock('@/shared/ui/Ionicons', () => ({ Ionicons: () => null }));
jest.mock('@/shared/ui/SuiLoader', () => ({ SuiLoader: () => null }));
jest.mock('@/shared/ui/ScreenIntro', () => ({ ScreenIntro: () => null }));

import { ConnectionsScreen } from '../ConnectionsScreen';
import { connections as connectionsCopy } from '@/shared/i18n/messages/connections';
import type { ComponentProps } from 'react';

const props = { navigation: {}, route: {} } as unknown as ComponentProps<typeof ConnectionsScreen>;

const definitionFor = (provider: MockProvider, enabled = true) => ({
  id: provider.id,
  icon: 'logo-google',
  enabled: () => enabled,
  useProvider: () => provider,
});

describe('ConnectionsScreen con lista de conectores', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(calendar, { status: 'connected', connected: true, error: null });
    Object.assign(tasks, { status: 'connected', connected: true, error: null });
    mockMirrorQueueLength = 0;
    mockMirrorGoalsEnabled = true;
    mockMirrorHabitsEnabled = false;
    mockDefinitions = [definitionFor(calendar), definitionFor(tasks)];
  });

  it('renderiza una tarjeta por provider habilitado', async () => {
    const screen = await render(<ConnectionsScreen {...props} />);
    expect(screen.getByText('connections.googleCalendar')).toBeTruthy();
    expect(screen.getByText('tasks.title')).toBeTruthy();
  });

  it('un provider no configurado no se renderiza y no deja rastro de «próximamente»', async () => {
    mockDefinitions = [definitionFor(calendar), definitionFor(tasks, false)];
    const screen = await render(<ConnectionsScreen {...props} />);
    expect(screen.getByText('connections.googleCalendar')).toBeTruthy();
    expect(screen.queryByText('tasks.title')).toBeNull();
    expect(screen.queryByText(/próximamente/i)).toBeNull();
    expect(screen.queryByText(/coming soon/i)).toBeNull();
  });

  it('conectado muestra switches y la cola pendiente del provider que espeja', async () => {
    mockMirrorQueueLength = 3;
    const screen = await render(<ConnectionsScreen {...props} />);
    // Dos tarjetas conectadas: el estado aparece dos veces.
    expect(screen.getAllByText('connections.connected')).toHaveLength(2);
    expect(await screen.findByText('connections.mirrorPending')).toBeTruthy();

    await fireEvent(screen.getByLabelText('settings.mirrorGoals'), 'valueChange', false);
    expect(mockSetMirrorGoalsEnabled).toHaveBeenCalledWith(false);
    await fireEvent(screen.getByLabelText('settings.mirrorHabits'), 'valueChange', true);
    expect(mockSetMirrorHabitsEnabled).toHaveBeenCalledWith(true);
  });

  it('sin conectar no muestra switches y conectar llama a connect del provider', async () => {
    Object.assign(calendar, { connected: false, status: 'disconnected' });
    const screen = await render(<ConnectionsScreen {...props} />);
    expect(screen.queryByLabelText('settings.mirrorGoals')).toBeNull();
    expect(screen.queryByLabelText('settings.mirrorHabits')).toBeNull();
    await fireEvent.press(screen.getAllByLabelText('connections.connect')[0]);
    expect(calendar.connect).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('connections.mirrorPending')).toBeNull();
  });

  it('reauth muestra aviso, reconecta y esconde los switches', async () => {
    Object.assign(calendar, { connected: false, status: 'reauthRequired', error: 'reauth' });
    const screen = await render(<ConnectionsScreen {...props} />);
    expect(screen.getByText('connections.reauthHint')).toBeTruthy();
    expect(screen.queryByLabelText('settings.mirrorGoals')).toBeNull();
    await fireEvent.press(screen.getAllByLabelText('connections.reconnect')[0]);
    expect(calendar.connect).toHaveBeenCalledTimes(1);
    expect(calendar.sync).not.toHaveBeenCalled();
  });

  it('cada provider conecta y desconecta por su cuenta', async () => {
    const screen = await render(<ConnectionsScreen {...props} />);
    await fireEvent.press(screen.getAllByLabelText('connections.sync')[0]);
    expect(calendar.sync).toHaveBeenCalledTimes(1);
    expect(tasks.sync).not.toHaveBeenCalled();

    // El botón de desconectar no tiene label (igual que antes del refactor):
    // se ubica por su texto, en orden de tarjeta.
    await fireEvent.press(screen.getAllByText('connections.disconnect')[1]);
    expect(tasks.disconnect).toHaveBeenCalledTimes(1);
    expect(calendar.disconnect).not.toHaveBeenCalled();
  });

  it('el subtítulo no nombra un solo provider', () => {
    expect(connectionsCopy.es['connections.subtitle']).not.toMatch(/Google Calendar/);
    expect(connectionsCopy.en['connections.subtitle']).not.toMatch(/Google Calendar/);
  });
});
