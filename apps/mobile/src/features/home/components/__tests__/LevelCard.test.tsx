import { render } from '@testing-library/react-native';
import { Animated } from 'react-native';
import { LevelCard } from '../LevelCard';

let mockReduceMotion: boolean | null = false;
jest.mock('@/shared/ui/motion/useReduceMotion', () => ({
  useReduceMotion: () => mockReduceMotion,
}));
jest.mock('@/shared/theme/theme', () => ({
  SPACING: jest.requireActual('@/shared/theme/tokens').SPACING,
  useAppTheme: () => jest.requireActual('@/shared/theme/appTheme').lightTheme,
}));
jest.mock('@/shared/i18n/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

afterEach(() => jest.restoreAllMocks());

it.each([true, null])('Reduce Motion %s no anima progreso', async (preference) => {
  mockReduceMotion = preference;
  const timing = jest.spyOn(Animated, 'timing');
  const screen = await render(<LevelCard totalXp={10} />);
  await screen.rerender(<LevelCard totalXp={30} />);
  expect(timing).not.toHaveBeenCalled();
  await screen.unmount();
});

it('cambiar XP o preferencia detiene animación previa; desmontar detiene última', async () => {
  mockReduceMotion = false;
  const animations: { start: jest.Mock; stop: jest.Mock; reset: jest.Mock }[] = [];
  const timing = jest.spyOn(Animated, 'timing').mockImplementation(() => {
    const animation = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
    animations.push(animation);
    return animation;
  });
  const screen = await render(<LevelCard totalXp={10} />);
  expect(animations[0].start).toHaveBeenCalledTimes(1);
  await screen.rerender(<LevelCard totalXp={30} />);
  expect(animations[0].stop).toHaveBeenCalledTimes(1);
  expect(animations[1].start).toHaveBeenCalledTimes(1);
  mockReduceMotion = true;
  await screen.rerender(<LevelCard totalXp={40} />);
  expect(animations[1].stop).toHaveBeenCalledTimes(1);
  expect(timing).toHaveBeenCalledTimes(2);
  mockReduceMotion = false;
  await screen.rerender(<LevelCard totalXp={40} />);
  await screen.unmount();
  expect(animations[2].stop).toHaveBeenCalledTimes(1);
});
