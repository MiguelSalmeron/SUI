import { render, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { FOREGROUND_SYNC_THROTTLE_MS, useForegroundSync } from '../useForegroundSync';

const syncNow = jest.fn();
let mockStoreState = { stateLoaded: true, syncNow };

jest.mock('@/shared/domain/productivity/public', () => ({
  useProductivityStore: Object.assign(
    (selector: (state: typeof mockStoreState) => unknown) => selector(mockStoreState),
    { getState: () => mockStoreState },
  ),
}));

const Probe = () => {
  useForegroundSync();
  return null;
};

let changeAppState: (state: AppStateStatus) => void;

beforeEach(() => {
  jest.clearAllMocks();
  mockStoreState = { stateLoaded: true, syncNow };
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => {
    changeAppState = callback;
    return { remove: jest.fn() };
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('useForegroundSync', () => {
  it('sincroniza al volver a active', async () => {
    render(<Probe />);
    await waitFor(() => expect(changeAppState).toBeInstanceOf(Function));

    changeAppState('background');
    expect(syncNow).not.toHaveBeenCalled();

    changeAppState('active');
    expect(syncNow).toHaveBeenCalledTimes(1);
  });

  it('no sincroniza si el estado todavía no está cargado', () => {
    mockStoreState = { stateLoaded: false, syncNow };
    render(<Probe />);

    changeAppState('active');
    expect(syncNow).not.toHaveBeenCalled();
  });

  it('throttlea ráfagas de active y vuelve a sincronizar pasado el lapso', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-22T12:00:00.000Z'));
    render(<Probe />);

    changeAppState('active');
    changeAppState('inactive');
    changeAppState('active');
    expect(syncNow).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(FOREGROUND_SYNC_THROTTLE_MS);
    changeAppState('active');
    expect(syncNow).toHaveBeenCalledTimes(2);
  });
});
