import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useI18n } from '@/shared/i18n/i18n';
import { SPACING, useAppTheme } from '@/shared/theme/theme';
import { Ionicons } from '@/shared/ui/Ionicons';
import { SuiAnimatedMark } from '@/shared/ui/SuiAnimatedMark';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';
import { useSuiMoodStore } from '@/shared/sui/suiMoodStore';
import type { SuiDailyMood } from '@/shared/sui/dailyMoodStore';
import { toneForMood } from '../model/suiMoodTone';
import type { SuiContext } from '../model/suiContext';

interface Props {
  context: SuiContext;
  /** Ánimo elegido hoy: `low` hace que Sui hable más corto, nunca más. */
  mood?: SuiDailyMood | null;
  onOpen: () => void;
  onDismiss: () => void;
}

export const SuiBubble = ({ context, mood: dailyMood = null, onOpen, onDismiss }: Props) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();
  const reduceMotion = useReduceMotion();
  const reaction = useSuiMoodStore((state) => state.mood);
  const bounce = useRef(new Animated.Value(1)).current;
  const message = t(context.messageKey, context.values);
  // Tocar a Sui (no el texto) la despierta: es el gesto de ida y vuelta más
  // barato y el que más acerca. Reusa el guiño que ya existe, sin abrir chat.
  const [greeting, setGreeting] = useState(0);

  // Un logro recién cerrado dura un suspiro; cuando abre, la burbuja vuelve a su
  // mensaje contextual sin competir con él.
  const reactionLabel = reaction?.labelKey ? t(reaction.labelKey) : null;
  const pose = reaction?.pose ?? (context.kind === 'celebracion' ? 'warm' : 'idle');
  // El tono del día no agrega preguntas: sólo cambia la frase que acompaña.
  const tone = toneForMood(dailyMood);
  const tonePrefix = tone.prefixKey ? t(tone.prefixKey) : null;

  useEffect(() => {
    if (!reaction || reduceMotion !== false) {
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
  }, [reaction, bounce, reduceMotion]);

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
          {/* La reacción manda sobre el tono: si acabás de cerrar algo, eso es
              lo que Sui comenta, no una frase de clima emocional. */}
          {reactionLabel ? (
            <Text style={styles.reaction} accessibilityLiveRegion="polite">
              {reactionLabel}
            </Text>
          ) : tonePrefix ? (
            <Text style={styles.reaction}>{tonePrefix}</Text>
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
        <Ionicons name="close" size={20} color={theme.colors.onFlameContainer} />
      </Pressable>
    </View>
  );
};

const createStyles = ({ colors, radius, type }: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    // La sugerencia de Sui se pega a la hoja como una nota cálida; el borde
    // la separa del papel sin volver a una tarjeta blanca genérica.
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.flameContainer,
      borderWidth: 1,
      borderColor: colors.flameOutline,
      borderRadius: radius.md,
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
      borderRadius: radius.md,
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
    reaction: { ...type.labelSm, color: colors.onFlameContainer, opacity: 0.78 },
    text: { ...type.bodySm, color: colors.onFlameContainer, flex: 1 },
    close: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.full,
    },
    pressed: { backgroundColor: colors.flameOutline },
  });
