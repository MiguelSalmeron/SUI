import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Platform, Text, type TextStyle } from 'react-native';
import { useAppTheme } from '@/shared/theme/theme';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';
import { MOTION } from '@/shared/ui/motion/motionTokens';

type Props = { content: string; active: boolean; style: TextStyle };
type WebGradient = TextStyle & { backgroundImage: string; backgroundClip: string };

const MAX_TAIL = 60;

export const StreamingText = ({ content, active, style }: Props) => {
  const { colors } = useAppTheme();
  const reduceMotion = useReduceMotion();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const previous = useRef('');
  const opacity = useRef(new Animated.Value(0)).current;
  const [tail, setTail] = useState<string | null>(null);
  const animate = active && foreground && reduceMotion === false;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setForeground(state === 'active'),
    );
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const prior = previous.current;
    previous.current = content;
    if (!animate || content.length <= prior.length || !content.startsWith(prior)) {
      setTail(null);
      return;
    }
    let start = Math.max(prior.length, content.length - MAX_TAIL);
    if (/^[\uDC00-\uDFFF]/.test(content.slice(start))) start++;
    setTail(content.slice(start));
    opacity.setValue(1);
    const settle = Animated.timing(opacity, {
      toValue: 0,
      duration: MOTION.durations.smooth,
      easing: MOTION.easings.decelerate,
      useNativeDriver: false,
      isInteraction: false,
    });
    settle.start(({ finished }) => {
      if (finished) setTail(null);
    });
    return () => settle.stop();
  }, [animate, content, opacity]);

  const visibleTail = animate && tail && content.endsWith(tail) ? tail : null;
  const gradientStyle: WebGradient | undefined =
    Platform.OS === 'web'
      ? {
          backgroundImage: `linear-gradient(90deg, ${colors.onSurface}, ${colors.primary})`,
          backgroundClip: 'text',
        }
      : undefined;

  return (
    <Text testID="chat-response-text" selectable style={style}>
      {visibleTail ? content.slice(0, -visibleTail.length) : content}
      {visibleTail ? (
        <Animated.Text
          style={[
            gradientStyle,
            {
              textShadowColor: opacity.interpolate({
                inputRange: [0, 1],
                outputRange: ['transparent', colors.primary],
              }),
              textShadowOffset: { width: 0, height: 1 },
              textShadowRadius: 4,
              color: opacity.interpolate({
                inputRange: [0, 1],
                outputRange: [colors.onSurface, gradientStyle ? 'transparent' : colors.primary],
              }),
            },
          ]}
        >
          {visibleTail}
        </Animated.Text>
      ) : null}
    </Text>
  );
};
