import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Platform } from 'react-native';
import { SuiAnimatedMark } from '@/shared/ui/SuiAnimatedMark';
import { MOTION } from '@/shared/ui/motion/motionTokens';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';

export const ChatThinking = () => {
  const reduceMotion = useReduceMotion();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setForeground(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (reduceMotion !== false || !foreground) return;
    const timing = (toValue: number) =>
      Animated.timing(opacity, {
        toValue,
        duration: MOTION.durations.breathe / 2,
        easing: MOTION.easings.gentle,
        useNativeDriver: Platform.OS !== 'web',
        isInteraction: false,
      });
    const loop = Animated.loop(Animated.sequence([timing(0.72), timing(1)]));
    loop.start();
    return () => {
      loop.stop();
      opacity.setValue(1);
    };
  }, [reduceMotion, foreground, opacity]);
  return (
    <Animated.View
      testID="chat-thinking"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ opacity }}
    >
      <SuiAnimatedMark size={36} pose="think" enabled={false} />
    </Animated.View>
  );
};
