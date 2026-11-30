import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/shared/i18n/i18n';
import type { TranslationKey } from '@/shared/i18n/translations';
import { type AppTheme, SPACING, useAppTheme } from '@/shared/theme/theme';
import { Ionicons } from '@/shared/ui/Ionicons';
import { SuiMist } from '@/shared/ui/SuiMist';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';
import { MOTION } from '@/shared/ui/motion/motionTokens';
import { SuiAnimatedMark } from '@/shared/ui/SuiAnimatedMark';
import type { PresencePose, PresenceState } from '../hooks/useSuiPresence';

type Props = {
  presence: PresenceState;
  speakSignal: number;
  scanSignal?: number;
  incoming?: boolean;
  organizing?: boolean;
  readingCalendar?: boolean;
  label: TranslationKey | null;
  animated?: boolean;
  showAvatar?: boolean;
  showName?: boolean;
  halo?: boolean;
};

export const POSES: Record<PresenceState, PresencePose> = {
  resting: 'idle',
  listening: 'listen',
  thinking: 'think',
  reading: 'read',
  speaking: 'speak',
  warm: 'nod',
  concern: 'concern',
};

export const SuiDock = React.memo(function SuiDock({
  presence,
  speakSignal,
  scanSignal,
  incoming,
  organizing,
  readingCalendar,
  label,
  animated = true,
  showAvatar = true,
  showName = true,
  halo = false,
}: Props) {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();
  const reduceMotion = useReduceMotion();
  const light = useRef(new Animated.Value(0)).current;
  const working = presence === 'thinking' || presence === 'reading' || presence === 'speaking';
  const processing = presence === 'thinking' || presence === 'reading';
  useEffect(() => {
    if (!halo) return;
    let transition: Animated.CompositeAnimation | undefined;
    const update = (foreground: boolean) => {
      transition?.stop();
      const visible = working && foreground ? 1 : 0;
      if (!animated || reduceMotion !== false || !foreground) {
        light.setValue(visible);
        return;
      }
      const timing = (toValue: number, duration: number) =>
        Animated.timing(light, {
          toValue,
          duration,
          easing: MOTION.easings.decelerate,
          useNativeDriver: Platform.OS !== 'web',
          isInteraction: false,
        });
      if (processing) {
        transition = Animated.loop(
          Animated.sequence([
            timing(1, MOTION.durations.breathe / 2),
            timing(0.55, MOTION.durations.breathe / 2),
          ]),
          { resetBeforeIteration: false },
        );
      } else {
        transition = timing(visible, MOTION.durations.quick);
      }
      transition.start();
    };
    update(AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', (state) => update(state === 'active'));
    return () => {
      transition?.stop();
      subscription.remove();
    };
  }, [animated, halo, light, reduceMotion, working, processing]);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setForeground(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  const prop = organizing ? 'cards' : readingCalendar ? 'search' : processing ? 'book' : null;
  const [lastProp, setLastProp] = useState(prop);
  const open = useRef(new Animated.Value(0)).current;
  const gesture = useRef(new Animated.Value(0)).current;
  const lean = useRef(new Animated.Value(0)).current;
  const canAnimate = animated && foreground && reduceMotion === false;
  useEffect(() => {
    if (prop) setLastProp(prop);
    if (!canAnimate) {
      open.setValue(prop ? 1 : 0);
      gesture.setValue(0);
      return;
    }
    const move = (value: Animated.Value, toValue: number, duration: number) =>
      Animated.timing(value, {
        toValue,
        duration,
        easing: MOTION.easings.decelerate,
        useNativeDriver: Platform.OS !== 'web',
        isInteraction: false,
      });
    const visibility = move(open, Number(!!prop), MOTION.durations.quick);
    const action = prop
      ? Animated.loop(
          Animated.sequence([
            move(gesture, 1, MOTION.durations.smooth),
            move(gesture, 0, MOTION.durations.gentle),
            Animated.delay(MOTION.durations.smooth),
          ]),
          { resetBeforeIteration: false },
        )
      : null;
    visibility.start();
    action?.start();
    return () => {
      visibility.stop();
      action?.stop();
      gesture.setValue(0);
    };
  }, [canAnimate, gesture, open, prop]);
  useEffect(() => {
    if (!incoming || !canAnimate) return;
    const timing = (toValue: number) =>
      Animated.timing(lean, {
        toValue,
        duration: MOTION.durations.quick,
        easing: MOTION.easings.decelerate,
        useNativeDriver: Platform.OS !== 'web',
        isInteraction: false,
      });
    const glance = Animated.sequence([timing(1), timing(0)]);
    glance.start();
    return () => {
      glance.stop();
      lean.setValue(0);
    };
  }, [canAnimate, incoming, lean]);

  return (
    <View style={styles.row} accessible={false} testID="sui-dock">
      {halo ? (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.halo, { opacity: light }]}
        >
          <SuiMist blueOnly />
        </Animated.View>
      ) : null}
      {showAvatar && (
        <View style={styles.figure}>
          <Animated.View
            style={{
              transform: [
                {
                  rotate: lean.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '10deg'] }),
                },
              ],
            }}
          >
            <SuiAnimatedMark
              size={36}
              pose={organizing || readingCalendar ? 'read' : POSES[presence]}
              speakSignal={speakSignal}
              scanSignal={scanSignal}
              incoming={incoming}
              thinkingMotion
              active={animated}
              {...(!animated ? { enabled: false } : {})}
            />
          </Animated.View>
          {lastProp ? (
            <Animated.View
              pointerEvents="none"
              testID={`sui-chat-${lastProp}`}
              accessible={false}
              style={[
                styles.prop,
                {
                  backgroundColor: colors.surfaceContainerLow,
                  borderColor: colors.outlineVariant,
                  opacity: open,
                  transform: [
                    { translateX: open.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) },
                    { translateY: open.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) },
                  ],
                },
              ]}
            >
              <Ionicons
                name={
                  lastProp === 'cards'
                    ? 'albums-outline'
                    : lastProp === 'search'
                      ? 'search'
                      : 'book-outline'
                }
                size={15}
                color={colors.primary}
              />
              {lastProp !== 'search' ? (
                <Animated.View
                  style={[
                    styles.detail,
                    {
                      transform: [
                        {
                          translateX: gesture.interpolate({
                            inputRange: [0, 1],
                            outputRange: [-2, 5],
                          }),
                        },
                        {
                          rotate: gesture.interpolate({
                            inputRange: [0, 1],
                            outputRange: ['-24deg', '6deg'],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <Ionicons
                    name={lastProp === 'book' ? 'pencil' : 'remove'}
                    size={11}
                    color={colors.primary}
                  />
                </Animated.View>
              ) : null}
            </Animated.View>
          ) : null}
        </View>
      )}
      {showName && (
        <View style={styles.text} accessible={false}>
          <Text style={styles.name} numberOfLines={1}>
            {t('chat.assistantName')}
          </Text>
          {label ? (
            <Text
              style={presence === 'concern' ? styles.concern : styles.label}
              numberOfLines={1}
              ellipsizeMode="tail"
              accessibilityLiveRegion="polite"
            >
              {t(label)}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
});

const createStyles = ({ colors, type }: AppTheme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      flexShrink: 1,
      minWidth: 0,
      maxWidth: '100%',
    },
    figure: { width: 50, height: 42 },
    prop: {
      position: 'absolute',
      left: 25,
      top: 19,
      width: 23,
      height: 21,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderRadius: 5,
    },
    detail: { position: 'absolute', right: 0, top: -6 },
    halo: { position: 'absolute', width: 142, height: 114, left: -36, top: -49 },
    text: { flexShrink: 1, minWidth: 0 },
    name: { ...type.titleSm, color: colors.onSurface },
    label: { ...type.labelXs, color: colors.onSurfaceVariant },
    concern: { ...type.labelXs, color: colors.error },
  });
