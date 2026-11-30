import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@/shared/ui/Ionicons';
import { AppTheme, SPACING, useAppTheme } from '@/shared/theme/theme';
import { ChatMessage as ChatMessageType } from '../types/chat';
import { useI18n } from '@/shared/i18n/i18n';
import { StreamingText } from './StreamingText';
import { Reveal } from '@/shared/ui/Reveal';
import { ChatThinking } from './ChatThinking';

interface Props {
  message: ChatMessageType;
  /** true sólo para el último mensaje de Sui: ahí viven copiar, reintentar y detener. */
  isLastAssistant?: boolean;
  /** Frase de espera honesta que pone la pantalla (null si la respuesta llegó rápido). */
  waitingText?: string | null;
  isActive?: boolean;
  onRetry?: (messageId?: string) => void;
  avatar?: ReactNode;
  compact?: boolean;
  inFocus?: boolean;
  progress?: ReactNode;
  hideWaiting?: boolean;
  incomplete?: boolean;
  entering?: boolean;
}

export const ChatMessage = React.memo(function ChatMessage({
  message,
  isLastAssistant = false,
  waitingText = null,
  isActive,
  onRetry,
  avatar,
  compact = false,
  inFocus = true,
  progress,
  hideWaiting,
  incomplete,
  entering,
}: Props) {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();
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

  const active = isActive ?? !!message.streaming;
  const showWaiting = active && message.content.length === 0;
  const enteredDuringStream = useRef(active);
  const showCopyRetry = isLastAssistant && !active;

  const handleCopy = async () => {
    if (!message.content) return;
    try {
      const copied = await Clipboard.setStringAsync(message.content);
      if (copied === false) return;
    } catch {
      return;
    }
    setCopied(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1600);
  };

  if (isUser) {
    return (
      <Reveal enabled={!!entering && inFocus}>
        <View style={styles.userRow}>
          <View style={styles.userContent} testID="chat-user-surface">
            <Text selectable style={styles.userText}>
              {message.content}
            </Text>
          </View>
        </View>
      </Reveal>
    );
  }

  return (
    <View
      style={[
        styles.botRow,
        compact && styles.stacked,
        !compact && !avatar && styles.assistantIndent,
      ]}
    >
      {!compact ? avatar : null}
      <View style={styles.botContent} testID="chat-assistant-content">
        <View style={[styles.authorRow, compact && !!avatar && styles.authorWithMascot]}>
          {compact ? avatar : null}
          <Text style={styles.assistantAuthor}>{t('chat.assistantName')}</Text>
        </View>
        {progress}
        {showWaiting ? (
          hideWaiting ? null : (
            <ChatThinking text={waitingText ?? t('chat.activity.waiting')} style={styles.botText} />
          )
        ) : (
          <Reveal enabled={enteredDuringStream.current && inFocus}>
            <StreamingText
              content={message.content}
              active={active && inFocus && !message.error}
              style={styles.botText}
            />
          </Reveal>
        )}
        {message.error && !message.streaming && (
          <Text style={styles.errorText}>
            {t(incomplete ? 'chat.reasoning.incomplete' : 'chat.connectionLost')}
          </Text>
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
    userContent: { maxWidth: '82%' },
    userText: {
      ...type.bodyLg,
      color: colors.onSurface,
    },
    botRow: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      marginBottom: SPACING.lg,
    },
    stacked: { flexDirection: 'column' },
    assistantIndent: { paddingLeft: 36 + SPACING.sm },
    authorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      marginBottom: SPACING.xs,
    },
    authorWithMascot: { marginBottom: SPACING.sm },
    assistantAuthor: { ...type.labelMd, color: colors.onSurfaceVariant },
    botContent: { flexShrink: 1, alignSelf: 'stretch', minWidth: 0 },
    botText: {
      flexShrink: 1,
      ...type.bodyLg,
      color: colors.onSurface,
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
      borderRadius: 22,
      justifyContent: 'center',
    },
    actionLabel: {
      ...type.labelMd,
      color: colors.onSurfaceVariant,
    },
  });
