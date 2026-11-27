import { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useI18n } from '@/shared/i18n/i18n';
import { SPACING, useAppTheme } from '@/shared/theme/theme';
import { Ionicons } from '@/shared/ui/Ionicons';
import { SuiAnimatedMark } from '@/shared/ui/SuiAnimatedMark';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';

interface Props {
  onOpen: () => void;
  onDismiss: () => void;
}

/**
 * Invitación al cierre del día.
 *
 * No es una notificación ni una tarjeta de trabajo: es una sola línea serena al
 * final de Inicio, después de las 20:00. Se puede cerrar u omitir, y omitirla
 * no deja rastro de culpa.
 */
export const NightlyRitualCard = ({ onOpen, onDismiss }: Props) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const reduceMotion = useReduceMotion();
  const { t } = useI18n();

  return (
    <View style={styles.card} testID="nightly-ritual">
      <SuiAnimatedMark size={32} pose="warm" enabled={reduceMotion === false} />
      <View style={styles.copy}>
        <Text style={styles.title} numberOfLines={2}>
          {t('nightly.ritualTitle')}
        </Text>
        <Text style={styles.body} numberOfLines={2}>
          {t('nightly.ritualBody')}
        </Text>
      </View>
      <TouchableOpacity
        style={styles.close}
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel={t('nightly.ritualDismiss')}
        testID="nightly-ritual-dismiss"
      >
        <Ionicons name="close" size={18} color={theme.colors.onSurfaceVariant} />
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.action}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={t('nightly.ritualOpen')}
        testID="nightly-ritual-open"
      >
        <Text style={styles.actionText}>{t('nightly.ritualOpen')}</Text>
      </TouchableOpacity>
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
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      ...elevation.soft,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
      borderColor: colors.outlineVariant,
      padding: SPACING.md,
      marginBottom: SPACING.md,
    },
    copy: { flex: 1, minWidth: 120 },
    title: { ...type.titleSm, color: colors.onSurface },
    body: { ...type.bodySm, color: colors.onSurfaceVariant, marginTop: 1 },
    close: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.full,
      marginRight: -SPACING.sm,
    },
    action: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
      borderRadius: radius.full,
      backgroundColor: colors.primaryContainer,
    },
    actionText: { ...type.labelMd, color: colors.onPrimaryContainer },
  });
