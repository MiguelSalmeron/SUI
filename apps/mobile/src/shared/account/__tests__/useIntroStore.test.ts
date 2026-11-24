import { daysBetweenDateKeys, migrateIntroState, useIntroStore } from '../useIntroStore';

describe('intro migration', () => {
  it('preserva usuarios del onboarding anterior sin repetir bienvenida', () => {
    expect(migrateIntroState({ onboardingComplete: true, syncPending: true })).toMatchObject({
      introComplete: true,
      step: 'complete',
      accountMode: 'local',
      firstRunGuideDismissed: true,
      technicalAuthPending: true,
    });
  });

  it('mantiene bienvenida para instalaciones nuevas', () => {
    expect(migrateIntroState(undefined)).toMatchObject({
      introComplete: false,
      step: 'welcome',
      accountMode: 'local',
      syncEnabled: false,
      userIntention: null,
    });
  });

  it('preserva userIntention cuando está presente', () => {
    expect(migrateIntroState({ userIntention: 'habit' })).toMatchObject({
      userIntention: 'habit',
    });
  });
});

describe('embudo de retención D1', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    useIntroStore.setState({ firstOpenedDate: null, d1Emitted: false });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('el primer arranque sólo ancla la fecha local', () => {
    jest.setSystemTime(new Date(2026, 9, 22, 9, 0, 0));
    expect(useIntroStore.getState().registerAppOpen()).toEqual({
      emitted: false,
      daysSinceInstall: 0,
    });
    expect(useIntroStore.getState().firstOpenedDate).toBe('2026-10-22');
    // El mismo día no vuelve a emitir ni mueve la fecha.
    expect(useIntroStore.getState().registerAppOpen()).toEqual({
      emitted: false,
      daysSinceInstall: 0,
    });
    expect(useIntroStore.getState().firstOpenedDate).toBe('2026-10-22');
  });

  it('emite D1 una sola vez al abrir otro día', () => {
    jest.setSystemTime(new Date(2026, 9, 22, 9, 0, 0));
    useIntroStore.setState({ firstOpenedDate: '2026-10-21', d1Emitted: false });

    expect(useIntroStore.getState().registerAppOpen()).toEqual({
      emitted: true,
      daysSinceInstall: 1,
    });
    expect(useIntroStore.getState().d1Emitted).toBe(true);

    jest.setSystemTime(new Date(2026, 9, 23, 9, 0, 0));
    expect(useIntroStore.getState().registerAppOpen()).toEqual({
      emitted: false,
      daysSinceInstall: 2,
    });
  });

  it('una fecha corrupta se reancla sin emitir', () => {
    jest.setSystemTime(new Date(2026, 9, 22, 9, 0, 0));
    useIntroStore.setState({ firstOpenedDate: 'no-es-fecha', d1Emitted: false });

    expect(useIntroStore.getState().registerAppOpen()).toEqual({
      emitted: false,
      daysSinceInstall: 0,
    });
    expect(useIntroStore.getState().firstOpenedDate).toBe('2026-10-22');
    expect(useIntroStore.getState().d1Emitted).toBe(false);
  });

  it('cuenta días calendario a través de meses y años', () => {
    expect(daysBetweenDateKeys('2026-01-31', '2026-02-01')).toBe(1);
    expect(daysBetweenDateKeys('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetweenDateKeys('2026-10-01', '2026-10-01')).toBe(0);
    expect(daysBetweenDateKeys('mal', '2026-10-01')).toBeNaN();
  });
});
