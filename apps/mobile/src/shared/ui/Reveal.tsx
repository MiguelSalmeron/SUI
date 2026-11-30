import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Platform } from 'react-native';
import { MOTION } from './motion/motionTokens';
import { useReduceMotion } from './motion/useReduceMotion';

type Props = {
  children: ReactNode;
  /** Escalona la entrada para que las tarjetas no aparezcan todas de golpe. */
  delay?: number;
  enabled?: boolean;
};

/**
 * Entrada suave reutilizable para superficies de trabajo.
 *
 * Sólo anima opacidad y un desplazamiento corto; con Reduce Motion activo o
 * desconocido entrega el contenido ya en su lugar, sin estados intermedios.
 * Vive en `shared/ui` porque Inicio, Progreso y Bienvenida la comparten.
 */
export const Reveal = ({ children, delay = 0, enabled = true }: Props) => {
  const reduceMotion = useReduceMotion();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(MOTION.distances.subtle)).current;
  const animation = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    animation.current?.stop();
    if (!enabled || reduceMotion !== false) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    opacity.setValue(0);
    translateY.setValue(MOTION.distances.subtle);
    animation.current = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: MOTION.durations.gentle,
        delay,
        easing: MOTION.easings.standard,
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: MOTION.durations.smooth,
        delay,
        easing: MOTION.easings.decelerate,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]);
    animation.current.start();
    return () => animation.current?.stop();
  }, [delay, enabled, opacity, reduceMotion, translateY]);

  return <Animated.View style={{ opacity, transform: [{ translateY }] }}>{children}</Animated.View>;
};
