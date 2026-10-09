import { act, render } from '@testing-library/react-native';
import { Animated, AppState, type AppStateStatus } from 'react-native';
import { ChatThinking } from '../ChatThinking';
import { SuiAnimatedMark } from '@/shared/ui/SuiAnimatedMark';

let mockReduceMotion: boolean | null = false;
jest.mock('@/shared/ui/motion/useReduceMotion', () => ({
  useReduceMotion: () => mockReduceMotion,
}));
jest.mock('@/shared/ui/SuiAnimatedMark', () => ({ SuiAnimatedMark: jest.fn(() => null) }));

beforeEach(() => {
  mockReduceMotion = false;
  jest.clearAllMocks();
});
afterEach(() => jest.restoreAllMocks());

it.each([true, null])('Reduce Motion %s → identidad estática, ningún loop', async (preference) => {
  mockReduceMotion = preference;
  const loop = jest.spyOn(Animated, 'loop');
  const screen = await render(<ChatThinking />);
  expect(loop).not.toHaveBeenCalled();
  expect(jest.mocked(SuiAnimatedMark).mock.calls.at(-1)![0]).toEqual({
    size: 36,
    pose: 'think',
    enabled: false,
  });
  const mark = screen.getByTestId('chat-thinking', { includeHiddenElements: true });
  expect(mark.props.importantForAccessibility).toBe('no-hide-descendants');
  await screen.unmount();
});

it('un solo loop nativo; background, Reduce Motion y desmontaje lo detienen', async () => {
  const start = jest.fn();
  const stop = jest.fn();
  const loop = jest.spyOn(Animated, 'loop').mockReturnValue({ start, stop, reset: jest.fn() });
  const timing = jest.spyOn(Animated, 'timing');
  let change!: (state: AppStateStatus) => void;
  const remove = jest.fn();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    change = listener;
    return { remove };
  });
  const previousState = AppState.currentState;
  AppState.currentState = 'active';
  const screen = await render(<ChatThinking />);
  expect(loop).toHaveBeenCalledTimes(1);
  expect(start).toHaveBeenCalledTimes(1);
  expect(
    timing.mock.calls.every(
      ([, config]) => config.useNativeDriver && config.isInteraction === false,
    ),
  ).toBe(true);
  await act(async () => change('background'));
  expect(stop).toHaveBeenCalledTimes(1);
  await act(async () => change('active'));
  expect(start).toHaveBeenCalledTimes(2);
  mockReduceMotion = true;
  await screen.rerender(<ChatThinking />);
  expect(stop).toHaveBeenCalledTimes(2);
  mockReduceMotion = false;
  await screen.rerender(<ChatThinking />);
  await screen.unmount();
  expect(stop).toHaveBeenCalledTimes(3);
  expect(remove).toHaveBeenCalledTimes(1);
  AppState.currentState = previousState;
});
