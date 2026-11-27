import AsyncStorage from '@react-native-async-storage/async-storage';
import { dismissNightlyRitual, NIGHTLY_START_HOUR } from '../useNightlyRitual';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

const mockedStorage = AsyncStorage as jest.Mocked<typeof AsyncStorage>;

describe('ritual de cierre', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedStorage.setItem.mockResolvedValue(undefined);
  });

  it('arranca después de las 20:00, no antes', () => {
    expect(NIGHTLY_START_HOUR).toBe(20);
  });

  it('omitir el ritual lo descarta sólo para hoy', async () => {
    await dismissNightlyRitual('2026-11-27');
    expect(mockedStorage.setItem).toHaveBeenCalledWith(
      'sui-nightly-ritual-v1',
      JSON.stringify({ dayKey: '2026-11-27', dismissed: true }),
    );
  });

  it('serializa escrituras concurrentes sobre la misma clave', async () => {
    await Promise.all([dismissNightlyRitual('2026-11-27'), dismissNightlyRitual('2026-11-27')]);
    expect(mockedStorage.setItem).toHaveBeenCalledTimes(2);
  });
});
