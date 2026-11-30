import { useMemo } from 'react';
import type { RefObject } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@/shared/ui/Ionicons';
import { AppTheme, SPACING, useAppTheme } from '@/shared/theme/theme';
import { CHAT_CONTENT_WIDTH, MAX_INPUT_CHARS } from '../types/chat';
import { useI18n } from '@/shared/i18n/i18n';

export const COUNTER_VISIBLE_AT = 900;

interface Props {
  /** true mientras el asistente responde: el mismo botón pasa a detener. */
  busy: boolean;
  text: string;
  onChangeText: (text: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  inputRef?: RefObject<TextInput | null>;
  voice?: {
    active: boolean;
    processing: boolean;
    status?: string;
    onStart: () => void;
    onStop: () => void;
    onCancel: () => void;
  };
}

/**
 * Cápsula de escritura del corte 1.
 *
 * Una sola cápsula flotante, sin botón [+]: hoy no hay nada que adjuntar y un
 * botón vacío mentiría. El campo nunca se bloquea mientras Sui responde para
 * que podás seguir escribiendo; el vaciado vive en la pantalla, después de
 * pasar la crisis.
 */
export const ChatInput = ({ busy, text, onChangeText, onSend, onStop, inputRef, voice }: Props) => {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();

  const trimmedLength = text.trim().length;
  const isStopping = busy;
  // Fijate que en streaming el botón siempre está habilitado como detener,
  // aunque el campo esté vacío: detener no necesita texto.
  const sendDisabled = !isStopping && (trimmedLength === 0 || !!voice?.active);
  const nearLimit = text.length >= 950;

  const submit = () => {
    // Si Sui está respondiendo, este mismo botón detiene en vez de enviar.
    if (isStopping) {
      onStop();
      return;
    }
    if (voice?.active) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    // El vaciado lo hace la pantalla después de pasar detectCrisis, así el
    // borrador sobrevive si se abre el overlay de crisis.
    onSend(trimmed);
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.capsule}>
        <TextInput
          ref={inputRef}
          style={styles.input}
          placeholder={t('chat.inputPlaceholder')}
          placeholderTextColor={colors.onSurfaceVariant}
          value={text}
          onChangeText={onChangeText}
          maxLength={MAX_INPUT_CHARS}
          multiline
          editable={!voice?.active}
          accessibilityLabel={t('chat.inputPlaceholder')}
          returnKeyType="send"
          blurOnSubmit
          onSubmitEditing={submit}
        />
        {voice ? (
          <TouchableOpacity
            style={[styles.micButton, voice.active && styles.micActive]}
            onPress={voice.active ? voice.onStop : voice.onStart}
            disabled={busy || voice.processing}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy || voice.processing }}
            accessibilityLabel={voice.active ? t('chat.voice.finish') : t('chat.voice.start')}
          >
            <Ionicons
              name={voice.active ? 'stop' : 'mic-outline'}
              size={21}
              color={voice.active ? colors.onPrimaryContainer : colors.onSurfaceVariant}
            />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[
            styles.sendButton,
            isStopping && styles.stopButton,
            sendDisabled && styles.sendButtonDisabled,
          ]}
          onPress={submit}
          disabled={sendDisabled}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={isStopping ? t('chat.stop') : t('chat.send')}
          accessibilityState={{ disabled: sendDisabled }}
        >
          <Ionicons
            name={isStopping ? 'stop' : 'arrow-up'}
            size={22}
            color={
              sendDisabled
                ? colors.onSurfaceVariant
                : isStopping
                  ? colors.onPrimary
                  : colors.onPrimary
            }
          />
        </TouchableOpacity>
      </View>
      {voice?.status ? (
        <View style={styles.voiceStatus}>
          <Text accessibilityLiveRegion="polite" style={styles.voiceLabel}>
            {voice.status}
          </Text>
          {voice.active ? (
            <TouchableOpacity
              onPress={voice.onCancel}
              style={styles.cancelVoice}
              accessibilityRole="button"
              accessibilityLabel={t('chat.voice.cancel')}
            >
              <Ionicons name="close" size={18} color={colors.onSurfaceVariant} />
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      {text.length >= COUNTER_VISIBLE_AT && (
        <Text
          style={[styles.counter, nearLimit && styles.counterNearLimit]}
          accessibilityLabel={`${text.length}/1000`}
        >
          {text.length}/1000
        </Text>
      )}
    </View>
  );
};

const createStyles = ({ colors, type, scheme }: AppTheme) =>
  StyleSheet.create({
    wrapper: {
      width: '100%',
      maxWidth: CHAT_CONTENT_WIDTH,
      alignSelf: 'center',
      paddingHorizontal: SPACING.md,
      paddingTop: SPACING.sm,
      paddingBottom: SPACING.sm,
    },
    capsule: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: SPACING.sm,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 1,
      borderColor: scheme === 'dark' ? colors.outlineVariant : colors.surfaceContainerHigh,
      borderRadius: 9999,
      paddingLeft: SPACING.md,
      paddingRight: SPACING.xs,
      paddingVertical: SPACING.xs,
    },
    input: {
      ...type.bodyLg,
      flex: 1,
      maxHeight: 120,
      paddingVertical: SPACING.sm,
      color: colors.onSurface,
    },
    sendButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    micButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    micActive: { backgroundColor: colors.primaryContainer },
    voiceStatus: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.sm },
    voiceLabel: {
      ...type.bodySm,
      flex: 1,
      color: colors.onSurfaceVariant,
      paddingVertical: SPACING.xs,
    },
    cancelVoice: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    stopButton: { backgroundColor: colors.primary },
    sendButtonDisabled: {
      backgroundColor: colors.surfaceContainerHighest,
    },
    counter: {
      ...type.labelXs,
      color: colors.onSurfaceVariant,
      textAlign: 'right',
      marginTop: SPACING.xs,
      marginRight: SPACING.sm,
    },
    counterNearLimit: {
      color: colors.flame,
    },
  });
