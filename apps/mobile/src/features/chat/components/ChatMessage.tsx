import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { SuiAvatar } from '@/shared/ui/SuiMark';
import { Ionicons } from '@/shared/ui/Ionicons';
import { AppTheme, SPACING, useAppTheme } from '@/shared/theme/theme';
import { ChatMessage as ChatMessageType } from '../types/chat';
import { useI18n } from '@/shared/i18n/i18n';
import { StreamingCursor } from './StreamingCursor';
import { ChatThinking } from './ChatThinking';

interface Props {
  message: ChatMessageType;
  /** true sólo para el último mensaje de Sui: ahí viven copiar, reintentar y detener. */
  isLastAssistant?: boolean;
  /** Frase de espera honesta que pone la pantalla (null si la respuesta llegó rápido). */
  waitingText?: string | null;
  isActive?: boolean;
  onRetry?: (messageId?: string) => void;
  onStop?: () => void;
}

export const ChatMessage = React.memo(function ChatMessage({
  message,
  isLastAssistant = false,
  waitingText = null,
  isActive,
  onRetry,
  onStop,
}: Props) {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { locale, t } = useI18n();
  const isUser = message.role === 'user';
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Si salís del hilo con el "Copiado" a la vista, el timer no queda colgado.
  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  const timeLabel = useMemo(() => {
    try {
      return new Date(message.createdAt).toLocaleTimeString(locale === 'es' ? 'es' : 'en', {
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }, [locale, message.createdAt]);

  const active = isActive ?? !!message.streaming;
  const showWaiting = active && message.content.length === 0;
  const showActions = !isUser && isLastAssistant;
  const showStop = showActions && active;
  const showCopyRetry = showActions && !active;

  const handleCopy = async () => {
    if (!message.content) return;
    try {
      await Clipboard.setStringAsync(message.content);
    } catch {
      // El portapapeles puede fallar sin permiso: igual avisamos el intento.
    }
    setCopied(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1600);
  };

  const handleStop = () => {
    // Sin háptico acá: lo dispara la pantalla en `handleStop` para que no
    // vibre dos veces al detener desde la burbuja.
    onStop?.();
  };

  if (isUser) {
    return (
      <View style={styles.userRow}>
        <View style={styles.userBubble} testID="chat-user-surface">
          <Text style={styles.userText}>{message.content}</Text>
          {timeLabel ? <Text style={styles.userTime}>{timeLabel}</Text> : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.botRow}>
      <View style={styles.botHeader}>
        {showWaiting ? (
          <ChatThinking />
        ) : (
          <View style={styles.identity}>
            <SuiAvatar size={36} />
          </View>
        )}
        <Text style={styles.botAuthor}>{t('chat.assistantName')}</Text>
        {timeLabel ? <Text style={styles.botTime}>{timeLabel}</Text> : null}
      </View>

      <View style={styles.botContent} testID="chat-assistant-content">
        {showWaiting ? (
          <Text accessibilityLiveRegion="polite" style={styles.botText}>
            {waitingText ?? t('chat.activity.waiting')}
          </Text>
        ) : (
          <View style={styles.contentRow}>
            <Text style={styles.botText}>{message.content}</Text>
            {active && !message.error ? <StreamingCursor /> : null}
          </View>
        )}
        {message.error && !message.streaming && (
          <Text style={styles.errorText}>{t('chat.connectionLost')}</Text>
        )}
      </View>

      {showStop && (
        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={handleStop}
            accessibilityRole="button"
            accessibilityLabel={t('chat.stop')}
          >
            <Ionicons name="stop" size={18} color={colors.onSurfaceVariant} />
            <Text style={styles.actionLabel}>{t('chat.stop')}</Text>
          </TouchableOpacity>
        </View>
      )}

      {showCopyRetry && (
        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={handleCopy}
            disabled={!message.content}
            accessibilityRole="button"
            accessibilityLabel={copied ? t('chat.copied') : t('chat.copy')}
          >
            <Ionicons name="copy-outline" size={18} color={colors.onSurfaceVariant} />
            <Text style={styles.actionLabel}>{copied ? t('chat.copied') : t('chat.copy')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => onRetry?.(message.id)}
            accessibilityRole="button"
            accessibilityLabel={t('chat.retry')}
          >
            <Ionicons name="refresh-outline" size={18} color={colors.onSurfaceVariant} />
            <Text style={styles.actionLabel}>{t('chat.retry')}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
});

const createStyles = ({ colors, type }: AppTheme) =>
  StyleSheet.create({
    userRow: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginBottom: SPACING.lg,
    },
    userBubble: {
      maxWidth: '82%',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: 18,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
    },
    userText: {
      ...type.bodyLg,
      color: colors.onSurface,
    },
    userTime: {
      ...type.labelXs,
      color: colors.onSurface,
      opacity: 0.7,
      textAlign: 'right',
      marginTop: SPACING.xs,
    },
    botRow: {
      width: '100%',
      alignItems: 'flex-start',
      marginBottom: SPACING.lg,
    },
    identity: { width: 36, height: 36, justifyContent: 'center' },
    botHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      marginBottom: SPACING.xs,
    },
    botAuthor: {
      ...type.labelMd,
      color: colors.secondary,
    },
    botTime: {
      ...type.labelXs,
      color: colors.onSurfaceVariant,
    },
    botContent: { width: '100%' },
    botText: {
      flexShrink: 1,
      ...type.bodyLg,
      color: colors.onSurface,
    },
    contentRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: SPACING.xs,
    },
    errorText: {
      ...type.bodyMd,
      color: colors.error,
      marginTop: SPACING.xs,
    },
    actions: {
      flexDirection: 'row',
      gap: SPACING.xs,
      flexWrap: 'wrap',
      marginTop: SPACING.xs,
    },
    actionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      minHeight: 44,
      minWidth: 44,
      paddingHorizontal: SPACING.sm,
      justifyContent: 'center',
    },
    actionLabel: {
      ...type.labelMd,
      color: colors.onSurfaceVariant,
    },
  });
