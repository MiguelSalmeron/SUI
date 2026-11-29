import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/shared/i18n/i18n';
import { SPACING, type AppTheme, useAppTheme } from '@/shared/theme/theme';
import { Ionicons } from '@/shared/ui/Ionicons';

export const FirstRunSpotlight = ({ text, onDismiss }: { text: string; onDismiss: () => void }) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();

  return (
    <View style={styles.hint}>
      <Text style={styles.body}>{text}</Text>
      <Pressable
        style={styles.dismiss}
        accessibilityRole="button"
        accessibilityLabel={t('home.firstRun.dismiss')}
        onPress={onDismiss}
      >
        <Ionicons name="close" size={20} color={theme.colors.onSurfaceVariant} />
      </Pressable>
    </View>
  );
};

const createStyles = ({ colors, type }: AppTheme) =>
  StyleSheet.create({
    hint: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
    body: { ...type.bodyMd, flex: 1, color: colors.onSurfaceVariant },
    dismiss: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  });
