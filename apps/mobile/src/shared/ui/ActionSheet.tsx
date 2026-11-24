/**
 * ActionSheet — menú de acciones propio (reemplaza `Alert.alert`).
 *
 * react-native-web no implementa el menú nativo de `Alert.alert`; este modal
 * usa el mismo lenguaje visual de `SelectionModal`/`ConfirmModal` y mantiene
 * el foco accesible en el título al abrir. Las acciones destructivas se
 * pintan con el color de error y el cierre es siempre explícito.
 */

import { useEffect, useMemo, useRef } from 'react';
import {
  AccessibilityInfo,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  findNodeHandle,
} from 'react-native';
import { SPACING, useAppTheme } from '@/shared/theme/theme';
import { Ionicons, type IoniconName } from './Ionicons';

export type ActionSheetAction = {
  key: string;
  label: string;
  icon?: IoniconName;
  tone?: 'default' | 'destructive';
  onPress: () => void;
};

type Props = {
  visible: boolean;
  title: string;
  subtitle?: string;
  actions: ActionSheetAction[];
  cancelLabel: string;
  onClose: () => void;
};

export const ActionSheet = ({ visible, title, subtitle, actions, cancelLabel, onClose }: Props) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const titleRef = useRef<Text>(null);

  useEffect(() => {
    if (!visible) return;
    const timeout = setTimeout(() => {
      const node = findNodeHandle(titleRef.current);
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    }, 150);
    return () => clearTimeout(timeout);
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop} accessibilityViewIsModal>
        <View style={styles.card} testID="action-sheet">
          <Text ref={titleRef} style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          {actions.length ? (
            <View style={styles.actions}>
              {actions.map((action) => {
                const destructive = action.tone === 'destructive';
                const color = destructive ? theme.colors.error : theme.colors.onSurface;
                return (
                  <TouchableOpacity
                    key={action.key}
                    style={styles.action}
                    onPress={() => {
                      // Cerrar primero evita dos modales apilados cuando la
                      // acción abre una confirmación aparte.
                      onClose();
                      action.onPress();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={action.label}
                  >
                    {action.icon ? <Ionicons name={action.icon} size={21} color={color} /> : null}
                    <Text style={[styles.actionText, { color }]}>{action.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}
          <TouchableOpacity
            style={styles.cancel}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={cancelLabel}
          >
            <Text style={styles.cancelText}>{cancelLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (theme: ReturnType<typeof useAppTheme>) => {
  const { colors, radius, type } = theme;
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: SPACING.lg,
      backgroundColor: colors.scrim,
    },
    card: {
      width: '100%',
      maxWidth: 420,
      padding: SPACING.md,
      borderRadius: radius.xl,
      backgroundColor: colors.surface,
      ...theme.elevation.soft,
    },
    title: { ...type.titleLg, color: colors.onSurface },
    subtitle: { ...type.bodySm, color: colors.onSurfaceVariant, marginTop: 2 },
    actions: { gap: SPACING.xs, marginTop: SPACING.sm },
    action: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      paddingHorizontal: SPACING.sm,
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceContainerLow,
    },
    actionText: { ...type.labelLg },
    cancel: {
      minHeight: 52,
      marginTop: SPACING.sm,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceContainer,
    },
    cancelText: { ...type.labelLg, color: colors.primary },
  });
};
