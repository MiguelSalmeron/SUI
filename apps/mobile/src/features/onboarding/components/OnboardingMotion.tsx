import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, TouchableOpacity, type TouchableOpacityProps } from 'react-native';
import { MOTION } from '@/shared/ui/motion/motionTokens';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';
import { useOrganicEntrance } from '../hooks/useOrganicEntrance';

export const OnboardingEntrance = ({
  children,
  delay = 0,
  duration,
}: {
  children: ReactNode;
  delay?: number;
  duration?: number;
}) => {
  const { animatedStyle } = useOrganicEntrance({ delay, duration });
  return <Animated.View style={animatedStyle}>{children}</Animated.View>;
};

export const OnboardingButton = ({ children, ...props }: TouchableOpacityProps) => {
  const scale = useRef(new Animated.Value(1)).current;
  const reduceMotion = useReduceMotion();
  useEffect(() => {
    if (reduceMotion !== false) {
      scale.stopAnimation();
      scale.setValue(1);
    }
    return () => scale.stopAnimation();
  }, [reduceMotion, scale]);
  const press = (toValue: number) => {
    scale.stopAnimation();
    if (reduceMotion !== false) {
      scale.setValue(1);
      return;
    }
    Animated.timing(scale, {
      toValue,
      duration: 150,
      easing: MOTION.easings.standard,
      useNativeDriver: true,
    }).start();
  };
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity
        {...props}
        activeOpacity={0.8}
        onPressIn={(event) => {
          press(0.97);
          props.onPressIn?.(event);
        }}
        onPressOut={(event) => {
          press(1);
          props.onPressOut?.(event);
        }}
      >
        {children}
      </TouchableOpacity>
    </Animated.View>
  );
};
