import { act, render } from '@testing-library/react-native';
import { Animated, AppState, type AppStateStatus } from 'react-native';
import { StreamingText } from '../StreamingText';

let mockReduceMotion: boolean | null = false;
jest.mock('@/shared/ui/motion/useReduceMotion', () => ({
  useReduceMotion: () => mockReduceMotion,
}));
jest.mock('@/shared/theme/theme', () => ({
  useAppTheme: () => jest.requireActual('@/shared/theme/appTheme').lightTheme,
}));

it('mantiene texto seleccionable y desactiva la transición al ir a segundo plano', async () => {
  const prior = AppState.currentState;
  AppState.currentState = 'active';
  let change!: (state: AppStateStatus) => void;
  const remove = jest.fn();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    change = listener;
    return { remove };
  });
  const animation = { start: jest.fn(), stop: jest.fn(), reset: jest.fn() };
  const timing = jest.spyOn(Animated, 'timing').mockReturnValue(animation);
  try {
    const screen = await render(<StreamingText content="Primera frase. " active style={{}} />);
    await screen.rerender(
      <StreamingText content="Primera frase. Texto nuevo." active style={{}} />,
    );
    expect(timing).toHaveBeenCalled();
    expect(screen.getByTestId('chat-response-text').props.selectable).toBe(true);
    await act(async () => change('background'));
    expect(animation.stop).toHaveBeenCalled();
    expect(screen.getByText('Primera frase. Texto nuevo.')).toBeTruthy();
    await screen.unmount();
    expect(remove).toHaveBeenCalled();
  } finally {
    AppState.currentState = prior;
    jest.restoreAllMocks();
  }
});

it('movimiento reducido deja la respuesta en texto sólido', async () => {
  mockReduceMotion = true;
  const timing = jest.spyOn(Animated, 'timing');
  try {
    const screen = await render(<StreamingText content="A tu ritmo" active style={{}} />);
    expect(screen.getByText('A tu ritmo')).toBeTruthy();
    expect(timing).not.toHaveBeenCalled();
  } finally {
    mockReduceMotion = false;
    jest.restoreAllMocks();
  }
});
