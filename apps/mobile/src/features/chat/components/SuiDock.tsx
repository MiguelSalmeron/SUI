import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/shared/i18n/i18n';
import type { TranslationKey } from '@/shared/i18n/translations';
import { type AppTheme, SPACING, useAppTheme } from '@/shared/theme/theme';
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
  label,
  animated = true,
  showAvatar = true,
  showName = true,
  halo = false,
}: Props) {
  const theme = useAppTheme();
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
        <SuiAnimatedMark
          size={36}
          pose={POSES[presence]}
          speakSignal={speakSignal}
          scanSignal={scanSignal}
          incoming={incoming}
          thinkingMotion
          active={animated}
          {...(!animated ? { enabled: false } : {})}
        />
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
    halo: { position: 'absolute', width: 142, height: 114, left: -36, top: -49 },
    text: { flexShrink: 1, minWidth: 0 },
    name: { ...type.titleSm, color: colors.onSurface },
    label: { ...type.labelXs, color: colors.onSurfaceVariant },
    concern: { ...type.labelXs, color: colors.error },
  });
