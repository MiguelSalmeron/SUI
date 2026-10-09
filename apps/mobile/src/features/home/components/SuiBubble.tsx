import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '@/shared/i18n/i18n';
import { SPACING, useAppTheme } from '@/shared/theme/theme';
import { Ionicons } from '@/shared/ui/Ionicons';
import { SuiAvatar } from '@/shared/ui/SuiMark';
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
  const message = t(context.messageKey, context.values);
  return (
    <View style={styles.container} testID="sui-bubble">
      <Pressable
        style={({ pressed }) => [styles.body, pressed && styles.pressed]}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={t('home.bubble.openLabel', { message })}
        accessibilityHint={t('home.bubble.openHint')}
        testID="sui-bubble-open"
      >
        <View style={styles.avatar} importantForAccessibility="no-hide-descendants">
          <SuiAvatar size={32} pose={context.kind === 'celebracion' ? 'warm' : 'idle'} />
        </View>
        <Text style={styles.text} numberOfLines={2}>
          {message}
        </Text>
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
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      padding: SPACING.sm,
      borderRadius: radius.lg,
    },
    avatar: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },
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
