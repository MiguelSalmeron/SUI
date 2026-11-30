import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Animated,
  Platform,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  type TextStyle,
} from 'react-native';
import { Ionicons } from '@/shared/ui/Ionicons';
import { AppTheme, SPACING, useAppTheme } from '@/shared/theme/theme';
import { CHAT_CONTENT_WIDTH, MAX_INPUT_CHARS } from '../types/chat';
import { calendarMenu } from '../model/chatCalendar';
import { CalendarIcon } from './ChatTurnActivity';
import { MOTION } from '@/shared/ui/motion/motionTokens';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';
import { useI18n } from '@/shared/i18n/i18n';

export const COUNTER_VISIBLE_AT = 900;
const webInput: TextStyle & { fieldSizing: string; resize: string } = {
  fieldSizing: 'content',
  resize: 'none',
  outlineWidth: 0,
  outlineStyle: 'none' as TextStyle['outlineStyle'],
};

interface Props {
  /** true mientras el asistente responde: el mismo botón pasa a detener. */
  busy: boolean;
  text: string;
  onChangeText: (text: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  goalMode?: boolean;
  onExitGoal?: () => void;
  calendar?: {
    enabled: boolean;
    onPress: () => void;
    onRemove?: () => void;
  };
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
export const ChatInput = ({
  busy,
  text,
  onChangeText,
  onSend,
  onStop,
  inputRef,
  voice,
  calendar,
  goalMode,
  onExitGoal,
}: Props) => {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();

  const reduceMotion = useReduceMotion();
  const [focused, setFocused] = useState(false);
  const [dismissedText, setDismissedText] = useState<string | null>(null);
  const openCalendar =
    !!calendar &&
    !busy &&
    !voice?.active &&
    focused &&
    dismissedText !== text &&
    calendarMenu.test(text);
  const selectCalendar = () => {
    onChangeText(text.replace(calendarMenu, '').trimEnd());
    calendar?.onPress();
    inputRef?.current?.focus();
  };
  const focus = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion !== false) {
      focus.setValue(Number(focused));
      return;
    }
    const transition = Animated.timing(focus, {
      toValue: Number(focused),
      duration: MOTION.durations.quick,
      easing: MOTION.easings.decelerate,
      useNativeDriver: false,
      isInteraction: false,
    });
    transition.start();
    return () => transition.stop();
  }, [focus, focused, reduceMotion]);

  const trimmedLength = text.trim().length;
  const isStopping = busy;
  // Fijate que en streaming el botón siempre está habilitado como detener,
  // aunque el campo esté vacío: detener no necesita texto.
  const sendDisabled =
    !isStopping && ((trimmedLength === 0 && !calendar?.enabled) || !!voice?.active);
  const placeholder = t(goalMode ? 'chat.inputGoalPlaceholder' : 'chat.inputPlaceholder');
  const nearLimit = text.length >= 950;

  const submit = () => {
    // Si Sui está respondiendo, este mismo botón detiene en vez de enviar.
    if (isStopping) {
      onStop();
      return;
    }
    if (voice?.active) return;
    const trimmed = text.trim() || (calendar?.enabled ? '@Calendar' : '');
    if (!trimmed) return;
    // El vaciado lo hace la pantalla después de pasar detectCrisis, así el
    // borrador sobrevive si se abre el overlay de crisis.
    onSend(trimmed);
  };

  return (
    <View style={styles.wrapper}>
      {openCalendar ? (
        <View style={styles.connectorMenu}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t('chat.calendar.name')}
            style={styles.tool}
            {...(Platform.OS === 'web'
              ? { onMouseDown: (event: { preventDefault(): void }) => event.preventDefault() }
              : {})}
            onPress={selectCalendar}
          >
            <CalendarIcon />
            <Text style={styles.toolLabel}>{t('chat.calendar.name')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {goalMode ? (
        <View style={styles.tools}>
          {goalMode ? (
            <TouchableOpacity
              style={styles.tool}
              onPress={onExitGoal}
              accessibilityRole="button"
              accessibilityLabel={t('chat.exitGoal')}
            >
              <Text style={styles.toolLabel}>{t('chat.plan.idea')}</Text>
              <Ionicons name="close" size={16} color={colors.onSurfaceVariant} />
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      <Animated.View
        style={[
          styles.capsule,
          {
            borderColor: focus.interpolate({
              inputRange: [0, 1],
              outputRange: [
                theme.scheme === 'dark' ? colors.outlineVariant : colors.surfaceContainerHigh,
                colors.primary,
              ],
            }),
          },
        ]}
      >
        {calendar?.enabled ? (
          <TouchableOpacity
            onPress={calendar.onRemove}
            accessibilityRole="button"
            accessibilityLabel={t('chat.calendar.remove')}
            style={styles.mention}
          >
            <CalendarIcon />
            <Ionicons name="close" size={14} color={colors.onSurfaceVariant} />
          </TouchableOpacity>
        ) : null}
        <TextInput
          ref={inputRef}
          style={[styles.input, Platform.OS === 'web' && webInput]}
          placeholder={placeholder}
          placeholderTextColor={colors.onSurfaceVariant}
          value={text}
          onChangeText={onChangeText}
          maxLength={MAX_INPUT_CHARS}
          multiline
          {...(Platform.OS === 'web' ? { rows: 1 } : {})}
          editable={!voice?.active}
          accessibilityLabel={placeholder}
          returnKeyType="send"
          blurOnSubmit
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyPress={(event) => {
            if (!openCalendar) return;
            const key = event.nativeEvent.key;
            if (key === 'Escape' || key === 'Enter' || key === 'ArrowUp' || key === 'ArrowDown') {
              event.preventDefault();
              if (key === 'Escape') setDismissedText(text);
              if (key === 'Enter') selectCalendar();
            }
          }}
          onSubmitEditing={openCalendar ? selectCalendar : submit}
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
      </Animated.View>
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
      zIndex: 3,
      maxWidth: CHAT_CONTENT_WIDTH,
      alignSelf: 'center',
      paddingHorizontal: SPACING.md,
      paddingTop: SPACING.sm,
      paddingBottom: SPACING.sm,
    },
    tools: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginBottom: SPACING.xs },
    tool: {
      flexDirection: 'row',
      minHeight: 44,
      alignItems: 'center',
      gap: SPACING.xs,
      borderRadius: 22,
      paddingHorizontal: SPACING.sm,
    },
    connectorMenu: {
      position: 'absolute',
      bottom: '100%',
      left: SPACING.md,
      right: SPACING.md,
      zIndex: 2,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      padding: SPACING.xs,
    },
    mention: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 44,
      gap: SPACING.xs,
    },
    toolLabel: { ...type.labelMd, color: colors.onSurface },
    capsule: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: SPACING.sm,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 1,
      borderRadius: 9999,
      paddingLeft: SPACING.md,
      paddingRight: SPACING.xs,
      paddingVertical: SPACING.xs,
    },
    input: {
      ...type.bodyLg,
      flex: 1,
      minWidth: 0,
      minHeight: 44,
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
