import { render, fireEvent } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('@/shared/theme/theme', () => ({
  SCREEN_MAX_CONTENT_WIDTH: 560,
  SCREEN_CONTENT_BOTTOM_PADDING: 32,
  SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  useAppTheme: () => ({
    colors: {
      background: '#fff',
      surface: '#fff',
      surfaceContainerLow: '#eee',
      onSurface: '#000',
      onSurfaceVariant: '#333',
      onPrimary: '#fff',
      onPrimaryContainer: '#008',
      primary: '#00f',
      primaryContainer: '#ddf',
      outlineVariant: '#ccc',
      error: '#f00',
    },
    radius: { md: 8, lg: 12, xl: 24 },
    type: {
      headlineSm: {},
      titleSm: {},
      bodyLg: {},
      bodyMd: {},
      bodySm: {},
      labelLg: {},
      labelMd: {},
      labelSm: {},
    },
  }),
}));
jest.mock('@/shared/ui/Ionicons', () => ({ Ionicons: () => null }));
jest.mock('@/shared/i18n/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));
jest.mock('@/shared/infrastructure/notifications', () => ({
  requestNotificationPermission: jest.fn(async () => 'granted'),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
}));

import { requestNotificationPermission } from '@/shared/infrastructure/notifications';
import { AccountabilitySettingsScreen } from '../screens/AccountabilitySettingsScreen';
import { DEFAULT_PROFILE } from '../model/accountabilityTypes';
import { useAccountabilityStore } from '../store/useAccountabilityStore';

const screenProps = {} as ComponentProps<typeof AccountabilitySettingsScreen>;

describe('AccountabilitySettingsScreen', () => {
  beforeEach(async () => {
    (AsyncStorage as unknown as { __reset: () => void }).__reset();
    useAccountabilityStore.setState({
      profile: { ...DEFAULT_PROFILE, updatedAt: '' },
      commitments: [],
      cycles: [],
      facts: [],
      stateLoaded: true,
    });
  });

  it('el interruptor global activa el perfil opt-in', async () => {
    const screen = await render(<AccountabilitySettingsScreen {...screenProps} />);
    const toggle = screen.getByLabelText('accountability.settings.enabledTitle');
    expect(toggle.props.value).toBe(false);
    await fireEvent(toggle, 'valueChange', true);
    expect(requestNotificationPermission).toHaveBeenCalledTimes(1);
    expect(useAccountabilityStore.getState().profile.enabled).toBe(true);
  });

  it('cambia la intensidad por defecto con los radios', async () => {
    const screen = await render(<AccountabilitySettingsScreen {...screenProps} />);
    await fireEvent.press(screen.getByText('accountability.intensity.demanding'));
    expect(useAccountabilityStore.getState().profile.defaultIntensity).toBe('demanding');
  });

  it('ajusta el límite diario y el interruptor de insistir', async () => {
    const screen = await render(<AccountabilitySettingsScreen {...screenProps} />);
    // Opciones [2, 4, 6]: el {count} no se interpola en el mock de i18n,
    // así que las tres opciones comparten texto y se distinguen por índice.
    const limitOptions = screen.getAllByText('accountability.settings.limitOption');
    await fireEvent.press(limitOptions[2]);
    expect(useAccountabilityStore.getState().profile.maxNotificationsPerDay).toBe(6);

    const escalationSwitch = screen.getByLabelText('accountability.settings.escalationTitle');
    await fireEvent(escalationSwitch, 'valueChange', false);
    expect(useAccountabilityStore.getState().profile.allowEscalation).toBe(false);
  });

  it('cambia personalidad y resumen semanal', async () => {
    const screen = await render(<AccountabilitySettingsScreen {...screenProps} />);
    await fireEvent.press(screen.getByText('accountability.personality.partner'));
    expect(useAccountabilityStore.getState().profile.personality).toBe('partner');

    const digest = screen.getByLabelText('accountability.settings.weeklyDigestTitle');
    await fireEvent(digest, 'valueChange', false);
    expect(useAccountabilityStore.getState().profile.weeklyDigestEnabled).toBe(false);
  });

  it('muestra patrones calculados sólo desde historial local', async () => {
    useAccountabilityStore.setState({
      cycles: [
        {
          id: 'c1',
          commitmentId: 'acc:goal:g1',
          localDate: '2026-09-08',
          time: '19:00',
          status: 'completed',
          attemptCount: 1,
          completedAt: '2026-09-08T09:00:00',
        },
      ],
    });
    const screen = await render(<AccountabilitySettingsScreen {...screenProps} />);
    expect(screen.getByText('accountability.settings.completionHour')).toBeTruthy();
  });

  it('en Android explica cómo hacer que el aviso llegue', async () => {
    const previous = Platform.OS;
    Platform.OS = 'android';
    const screen = await render(<AccountabilitySettingsScreen {...screenProps} />);
    expect(screen.getByText('accountability.delivery.title')).toBeTruthy();
    expect(screen.getByText('accountability.delivery.oem')).toBeTruthy();
    Platform.OS = previous;
  });

  it('propone apagar el aviso previo y no lo apaga sola', async () => {
    const opened = (cycleId: string, stage: 'prepare' | 'due', at: string) => ({
      id: `${cycleId}:${stage}`,
      cycleId,
      kind: 'opened' as const,
      occurredAt: at,
      source: 'notification' as const,
      value: stage,
    });
    useAccountabilityStore.setState({
      facts: [
        opened('c1', 'due', '2026-09-01T19:00:00.000Z'),
        opened('c2', 'due', '2026-09-02T19:00:00.000Z'),
        opened('c3', 'due', '2026-09-03T19:00:00.000Z'),
      ],
    });
    const screen = await render(<AccountabilitySettingsScreen {...screenProps} />);
    expect(screen.getByText('accountability.suggestion.prepareTitle')).toBeTruthy();
    await fireEvent.press(screen.getByText('accountability.suggestion.keepPrepare'));
    expect(useAccountabilityStore.getState().profile.prepareNoticesEnabled).toBe(true);
    expect(useAccountabilityStore.getState().profile.prepareSuggestionDismissed).toBe(true);
  });
});
