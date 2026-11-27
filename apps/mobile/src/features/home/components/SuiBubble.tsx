import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useI18n } from '@/shared/i18n/i18n';
import { SPACING, useAppTheme } from '@/shared/theme/theme';
import { Ionicons } from '@/shared/ui/Ionicons';
import { SuiAnimatedMark } from '@/shared/ui/SuiAnimatedMark';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';
import { useSuiMoodStore } from '@/shared/sui/suiMoodStore';
import type { SuiContext } from '../model/suiContext';

interface Props {
  context: SuiContext;
  onOpen: () => void;
  onDismiss: () => void;
}

export const SuiBubble = ({ context, onOpen, onDismiss }: Props) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();
  const reduceMotion = useReduceMotion();
  const mood = useSuiMoodStore((state) => state.mood);
  const bounce = useRef(new Animated.Value(1)).current;
  const message = t(context.messageKey, context.values);
  // Tocar a Sui (no el texto) la despierta: es el gesto de ida y vuelta más
  // barato y el que más acerca. Reusa el guiño que ya existe, sin abrir chat.
  const [greeting, setGreeting] = useState(0);

  // Un logro recién cerrado dura un suspiro; cuando abre, la burbuja vuelve a su
  // mensaje contextual sin competir con él.
  const reactionLabel = mood?.labelKey ? t(mood.labelKey) : null;
  const pose = mood?.pose ?? (context.kind === 'celebracion' ? 'warm' : 'idle');

  useEffect(() => {
    if (!mood || reduceMotion !== false) {
      bounce.stopAnimation();
      bounce.setValue(1);
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    const animation = Animated.sequence([
      Animated.timing(bounce, {
        toValue: 0.96,
        duration: 120,
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.spring(bounce, {
        toValue: 1,
        speed: 12,
        bounciness: 6,
        useNativeDriver: true,
        isInteraction: false,
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [mood, bounce, reduceMotion]);

  return (
    <View style={styles.container} testID="sui-bubble">
      <Pressable
        style={styles.avatarButton}
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          setGreeting((value) => value + 1);
        }}
        accessibilityRole="button"
        accessibilityLabel={t('sui.greetAvatar')}
        testID="sui-bubble-avatar"
      >
        <Animated.View style={[styles.avatar, { transform: [{ scale: bounce }] }]}>
          <SuiAnimatedMark
            size={32}
            pose={pose}
            enabled={reduceMotion === false}
            winkSignal={greeting}
          />
        </Animated.View>
      </Pressable>
      <Pressable
        style={({ pressed }) => [styles.body, pressed && styles.pressed]}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={t('home.bubble.openLabel', {
          message: reactionLabel ? `${reactionLabel} ${message}` : message,
        })}
        accessibilityHint={t('home.bubble.openHint')}
        testID="sui-bubble-open"
      >
        <View style={styles.copy}>
          {reactionLabel ? (
            <Text style={styles.reaction} accessibilityLiveRegion="polite">
              {reactionLabel}
            </Text>
          ) : null}
          <Text style={styles.text} numberOfLines={2}>
            {message}
          </Text>
        </View>
      </Pressable>
      <Pressable
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel={t('home.bubble.dismiss')}
        testID="sui-bubble-dismiss"
      >
        <Ionicons name="close" size={20} color={theme.colors.onSurfaceVariant} />
      </Pressable>
    </View>
  );
};

const createStyles = ({ colors, radius, type }: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radius.lg,
      marginBottom: SPACING.md,
    },
    body: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      justifyContent: 'center',
      gap: 1,
      paddingVertical: SPACING.sm,
      paddingRight: SPACING.sm,
      borderRadius: radius.lg,
    },
    avatarButton: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: SPACING.xs,
      marginRight: -SPACING.xs,
    },
    avatar: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },
    copy: { flex: 1, minWidth: 0, gap: 1 },
    reaction: { ...type.labelSm, color: colors.primary },
    text: { ...type.bodySm, color: colors.onSurface, flex: 1 },
    close: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.full,
    },
    pressed: { backgroundColor: colors.surfaceContainerHigh },
  });
