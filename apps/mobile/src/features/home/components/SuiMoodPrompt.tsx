import { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useI18n } from '@/shared/i18n/i18n';
import { SPACING, useAppTheme } from '@/shared/theme/theme';
import { SuiAnimatedMark } from '@/shared/ui/SuiAnimatedMark';
import type { SuiDailyMood } from '@/shared/sui/dailyMoodStore';

interface Props {
  onSelect: (mood: SuiDailyMood) => void;
  onSkip: () => void;
}

const OPTIONS: {
  mood: SuiDailyMood;
  key: 'sui.mood.energized' | 'sui.mood.steady' | 'sui.mood.low';
}[] = [
  { mood: 'energized', key: 'sui.mood.energized' },
  { mood: 'steady', key: 'sui.mood.steady' },
  { mood: 'low', key: 'sui.mood.low' },
];

/**
 * Pregunta opcional de la mañana.
 *
 * Tres opciones y una salida. No bloquea nada, no se repite en el día y no
 * guarda el ánimo fuera del teléfono. Elegir «bajón» no dispara un cuestionario:
 * Sui simplemente habla menos.
 */
export const SuiMoodPrompt = ({ onSelect, onSkip }: Props) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();

  return (
    <View style={styles.card} testID="sui-mood-prompt">
      <View style={styles.header}>
        <SuiAnimatedMark size={28} pose="curious" enabled={false} />
        <Text style={styles.question}>{t('sui.mood.question')}</Text>
        <TouchableOpacity
          style={styles.skip}
          onPress={onSkip}
          accessibilityRole="button"
          accessibilityLabel={t('sui.mood.skip')}
          testID="sui-mood-skip"
        >
          <Text style={styles.skipText}>{t('sui.mood.skip')}</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.options}>
        {OPTIONS.map((option) => (
          <TouchableOpacity
            key={option.mood}
            style={styles.option}
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
              onSelect(option.mood);
            }}
            accessibilityRole="button"
            accessibilityLabel={t(option.key)}
            testID={`sui-mood-${option.mood}`}
          >
            <Text style={styles.optionText}>{t(option.key)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const createStyles = ({
  colors,
  radius,
  type,
  elevation,
  scheme,
}: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      ...elevation.soft,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
      borderColor: colors.outlineVariant,
      padding: SPACING.md,
      marginBottom: SPACING.md,
      gap: SPACING.sm,
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
    question: { ...type.bodySm, color: colors.onSurface, flex: 1 },
    skip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACING.xs },
    skipText: { ...type.labelSm, color: colors.onSurfaceVariant },
    options: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
    option: {
      flexGrow: 1,
      minWidth: 84,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.sm,
      borderRadius: radius.full,
      backgroundColor: colors.surfaceContainerLow,
    },
    optionText: { ...type.labelMd, color: colors.onSurface },
  });
