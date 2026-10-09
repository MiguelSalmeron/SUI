import { act, type ReactElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { Animated, TouchableOpacity } from 'react-native';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';
import { OnboardingButton } from '../OnboardingMotion';

jest.mock('@/shared/ui/motion/useReduceMotion', () => ({ useReduceMotion: jest.fn() }));

const motion = jest.mocked(useReduceMotion);

describe('Movimiento del botón de bienvenida', () => {
  let renderer: ReactTestRenderer;

  beforeEach(() => {
    motion.mockReturnValue(false);
    jest.spyOn(Animated, 'loop');
    jest
      .spyOn(Animated, 'timing')
      .mockReturnValue({ start: jest.fn(), stop: jest.fn(), reset: jest.fn() });
  });

  afterEach(() => {
    act(() => renderer?.unmount());
    jest.restoreAllMocks();
  });

  it('queda estático hasta interacción y conserva callbacks', () => {
    const onPressIn = jest.fn();
    const onPressOut = jest.fn();
    act(() => {
      renderer = create(<OnboardingButton onPressIn={onPressIn} onPressOut={onPressOut} />);
    });
    expect(Animated.loop).not.toHaveBeenCalled();
    expect(Animated.timing).not.toHaveBeenCalled();
    const button = renderer.root.findAllByType(TouchableOpacity)[0];
    act(() => (button.props.onPressIn as (event: unknown) => void)({ nativeEvent: {} }));
    expect(Animated.timing).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 0.97, duration: 150, useNativeDriver: true }),
    );
    act(() => (button.props.onPressOut as (event: unknown) => void)({ nativeEvent: {} }));
    expect(Animated.timing).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 1, useNativeDriver: true }),
    );
    expect(onPressIn).toHaveBeenCalledTimes(1);
    expect(onPressOut).toHaveBeenCalledTimes(1);
  });

  it.each([true, null])('evita escala con reduce-motion %s', (preference) => {
    motion.mockReturnValue(preference);
    act(() => {
      renderer = create(<OnboardingButton />);
    });
    act(() =>
      (
        renderer.root.findAllByType(TouchableOpacity)[0].props.onPressIn as (event: unknown) => void
      )({ nativeEvent: {} }),
    );
    expect(Animated.timing).not.toHaveBeenCalled();
    expect(Animated.loop).not.toHaveBeenCalled();
  });

  it('restaura escala si reduce-motion cambia durante toque', () => {
    const stop = jest.spyOn(Animated.Value.prototype, 'stopAnimation');
    const setValue = jest.spyOn(Animated.Value.prototype, 'setValue');
    act(() => {
      renderer = create(<OnboardingButton />);
    });
    act(() =>
      (
        renderer.root.findAllByType(TouchableOpacity)[0].props.onPressIn as (event: unknown) => void
      )({ nativeEvent: {} }),
    );
    motion.mockReturnValue(true);
    act(() =>
      (renderer as ReactTestRenderer & { update: (element: ReactElement) => void }).update(
        <OnboardingButton />,
      ),
    );
    expect(stop).toHaveBeenCalled();
    expect(setValue).toHaveBeenLastCalledWith(1);
  });
});
