import { useSuiMoodStore } from '../suiMoodStore';

const reaction = {
  pose: 'cheer' as const,
  labelKey: 'sui.reaction.goalDone' as const,
  durationMs: 1200,
};

describe('suiMoodStore', () => {
  afterEach(() => {
    jest.useRealTimers();
    useSuiMoodStore.getState().clear();
  });

  it('enciende la pose y la apaga sola al vencer el gesto', () => {
    jest.useFakeTimers();
    useSuiMoodStore.getState().react(reaction, 1000);
    expect(useSuiMoodStore.getState().mood).toEqual({
      pose: 'cheer',
      labelKey: 'sui.reaction.goalDone',
      startedAt: 1000,
    });
    jest.advanceTimersByTime(1199);
    expect(useSuiMoodStore.getState().mood).not.toBeNull();
    jest.advanceTimersByTime(1);
    expect(useSuiMoodStore.getState().mood).toBeNull();
  });

  it('una reacción nueva reemplaza la anterior y no deja timers colgados', () => {
    jest.useFakeTimers();
    useSuiMoodStore.getState().react(reaction, 0);
    useSuiMoodStore
      .getState()
      .react({ pose: 'nod', labelKey: 'sui.reaction.habitDone', durationMs: 1200 }, 100);
    expect(useSuiMoodStore.getState().mood?.pose).toBe('nod');
    jest.advanceTimersByTime(1200);
    expect(useSuiMoodStore.getState().mood).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('clear apaga el ánimo de inmediato', () => {
    jest.useFakeTimers();
    useSuiMoodStore.getState().react(reaction, 0);
    useSuiMoodStore.getState().clear();
    expect(useSuiMoodStore.getState().mood).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });
});
