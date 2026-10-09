import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  ScrollView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import {
  AppTheme,
  SPACING,
  SCREEN_CONTENT_BOTTOM_PADDING,
  SCREEN_MAX_CONTENT_WIDTH,
  useAppTheme,
} from '@/shared/theme/theme';
import { ChatMessage } from '../components/ChatMessage';
import { SuiDock } from '../components/SuiDock';
import { activityForProfile, deriveChatPhase } from '../model/chatActivity';
import type { TranslationKey } from '@/shared/i18n/translations';
import { ChatInput } from '../components/ChatInput';
import { EmergencyOverlay } from '../components/EmergencyOverlay';
import { useChatStore } from '../store/useChatStore';
import { buildEmotionalProfile, buildPayload } from '../services/chatPrompt';
import { CrisisConfig, DEFAULT_CRISIS_CONFIG, fetchCrisisConfig } from '../services/crisisConfig';
import { detectCrisis } from '../services/crisisDetection';
import { streamChat, StreamController } from '../services/chatStream';
import type { ChatMessage as ChatMessageType, PromptMessage } from '../types/chat';
import { useProductivityStore } from '@/shared/domain/productivity/public';
import { useI18n } from '@/shared/i18n/i18n';
import { AuthContext } from '@/features/auth/public';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import type { RootStackParamList } from '@/shared/navigation/types';
import { CHAT_DRAFT_KEY } from '../services/chatDraft';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';

export { CHAT_DRAFT_KEY } from '../services/chatDraft';

/** Momento local pa anclar el tono sin pedir la hora al usuario. */
const getTimeOfDay = (now = new Date()): 'morning' | 'afternoon' | 'evening' | 'night' => {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 19) return 'afternoon';
  if (hour >= 19 && hour < 23) return 'evening';
  return 'night';
};

interface Props {
  navigation: {
    goBack: () => void;
    setOptions: (options: Record<string, unknown>) => void;
    addListener?: (
      event: 'transitionEnd',
      callback: (event: { data: { closing: boolean } }) => void,
    ) => () => void;
  };
  route?: { params?: RootStackParamList['Chat'] };
}

export const ChatScreen = ({ navigation, route }: Props) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const messages = useChatStore((s) => s.messages);
  const streamingId = useChatStore((s) => s.streamingId);
  const addUserMessage = useChatStore((s) => s.addUserMessage);
  const startAssistantMessage = useChatStore((s) => s.startAssistantMessage);
  const appendChunk = useChatStore((s) => s.appendChunk);
  const finalizeAssistant = useChatStore((s) => s.finalizeAssistant);
  const markError = useChatStore((s) => s.markError);
  const removeMessage = useChatStore((s) => s.removeMessage);
  const pruneExpired = useChatStore((s) => s.pruneExpired);
  const clear = useChatStore((s) => s.clear);

  const goals = useProductivityStore((state) => state.goals);
  const habits = useProductivityStore((state) => state.habits);
  const streak = useProductivityStore((state) => state.streak);
  const localLoaded = useProductivityStore((state) => state.localLoaded);
  const { locale, t } = useI18n();
  const { user } = useContext(AuthContext);

  const [crisisConfig, setCrisisConfig] = useState<CrisisConfig>(DEFAULT_CRISIS_CONFIG);
  const [overlayVisible, setOverlayVisible] = useState(false);
  const [draft, setDraft] = useState('');
  const [clearVisible, setClearVisible] = useState(false);
  const [activity, setActivity] = useState<{ assistantId: string; label: TranslationKey } | null>(
    null,
  );
  const listRef = useRef<FlatList<ChatMessageType>>(null);
  const controllerRef = useRef<StreamController | null>(null);
  const requestRef = useRef<string | null>(null);
  const inputRef = useRef<TextInput>(null);
  const scrollFrame = useRef<ReturnType<typeof requestAnimationFrame> | null>(null);
  const followEnd = useRef(true);
  const userScrolling = useRef(false);
  const activeMessage = messages.find((message) => message.id === streamingId);
  const lastAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return messages[i].id;
    }
    return null;
  }, [messages]);
  const phase = deriveChatPhase(
    activeMessage,
    messages.find((message) => message.id === lastAssistantId),
  );
  const busy = streamingId !== null;
  const waitingText = t(
    activity?.assistantId === streamingId ? activity.label : 'chat.activity.waiting',
  );
  const headerTitle = useCallback(
    () => <SuiDock presence="resting" speakSignal={0} label={null} animated={false} />,
    [],
  );
  const suggestions = useMemo(
    () => [
      { label: t('chat.quick.plan'), prompt: t('chat.quick.planPrompt') },
      { label: t('chat.quick.now'), prompt: t('chat.quick.nowPrompt') },
      { label: t('chat.quick.goals'), prompt: t('chat.quick.goalsPrompt') },
      { label: t('chat.quick.habit'), prompt: t('chat.quick.habitPrompt') },
    ],
    [t],
  );
  const clearWaiting = useCallback(() => setActivity(null), []);

  const confirmClear = useCallback(() => setClearVisible(true), []);
  const cancelClear = useCallback(() => setClearVisible(false), []);
  const handleClear = useCallback(() => {
    requestRef.current = null;
    controllerRef.current?.cancel();
    controllerRef.current = null;
    clearWaiting();
    clear();
    setClearVisible(false);
  }, [clear, clearWaiting]);

  // Header nativo: el botón de retorno lo provee el Stack (flecha nativa).
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle,
      headerRight: () => (
        <TouchableOpacity
          onPress={confirmClear}
          style={styles.headerBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('chat.clearTitle')}
        >
          <Text style={styles.headerBtnText}>{t('chat.clear')}</Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation, headerTitle, confirmClear, styles, t]);

  // Carga del diccionario de crisis + limpieza de historial + borrador.
  useEffect(() => {
    pruneExpired();
    let active = true;
    fetchCrisisConfig(locale, PRODUCT_CONFIG.countryCode).then((cfg) => {
      if (active) setCrisisConfig(cfg);
    });
    AsyncStorage.getItem(CHAT_DRAFT_KEY)
      .then((saved) => {
        if (active && saved) setDraft(saved);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      const ownedId = requestRef.current;
      requestRef.current = null;
      controllerRef.current?.cancel();
      controllerRef.current = null;
      if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = null;
      // Al salir, el mensaje no puede quedar en streaming:true (se
      // persistiría así en `sui-chat-v1`): se conserva el texto parcial y se
      // apaga el cursor.
      const pendingId = useChatStore.getState().streamingId;
      if (pendingId && pendingId === ownedId) useChatStore.getState().finalizeAssistant(pendingId);
    };
  }, [locale, pruneExpired]);

  useEffect(() => {
    if (!route?.params?.focusInput) return;
    let active = true;
    let frame: ReturnType<typeof requestAnimationFrame>;
    const focus = () => {
      frame = requestAnimationFrame(() => {
        if (active) inputRef.current?.focus();
      });
    };
    const unsubscribe = navigation.addListener?.('transitionEnd', (event) => {
      if (!event.data.closing) focus();
    });
    focus();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      unsubscribe?.();
    };
  }, [navigation, route?.params?.focusInput]);

  const scrollToEnd = useCallback(() => {
    if (!followEnd.current || scrollFrame.current !== null) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null;
      if (followEnd.current) listRef.current?.scrollToEnd({ animated: false });
    });
  }, []);

  const persistDraft = useCallback((value: string) => {
    if (value) {
      AsyncStorage.setItem(CHAT_DRAFT_KEY, value).catch(() => undefined);
    } else {
      AsyncStorage.removeItem(CHAT_DRAFT_KEY).catch(() => undefined);
    }
  }, []);

  const handleDraftChange = useCallback(
    (value: string) => {
      setDraft(value);
      persistDraft(value);
    },
    [persistDraft],
  );

  const openStream = useCallback(
    (payload: PromptMessage[], assistantId: string) => {
      const isCurrent = () =>
        requestRef.current === assistantId && useChatStore.getState().streamingId === assistantId;
      streamChat(payload, {
        onChunk: (delta) => {
          if (!delta || !isCurrent()) return;
          clearWaiting();
          appendChunk(assistantId, delta);
          scrollToEnd();
        },
        onDone: () => {
          if (!isCurrent()) return;
          requestRef.current = null;
          controllerRef.current = null;
          clearWaiting();
          finalizeAssistant(assistantId);
        },
        onError: () => {
          if (!isCurrent()) return;
          requestRef.current = null;
          controllerRef.current = null;
          clearWaiting();
          markError(assistantId);
        },
      })
        .then((controller) => {
          if (!isCurrent()) {
            controller.cancel();
            return;
          }
          controllerRef.current = controller;
          setActivity(null);
        })
        .catch(() => {
          if (!isCurrent()) return;
          requestRef.current = null;
          clearWaiting();
          markError(assistantId);
        });
    },
    [appendChunk, clearWaiting, finalizeAssistant, markError, scrollToEnd],
  );

  // La ficha se arma al enviar: títulos frescos + momento del día, sin pedir
  // datos de más. Metas con progreso y hábitos con racha anclan la respuesta.
  const buildProfileCard = useCallback(
    () =>
      buildEmotionalProfile({
        name: user?.displayName ?? '',
        goals: (localLoaded ? goals : [])
          .filter((goal) => !goal.completed)
          .slice(0, 3)
          .map((goal) => `${goal.title} (${goal.progress}%)`),
        habits: (localLoaded ? habits : [])
          .filter((habit) => !habit.completed)
          .slice(0, 3)
          .map((habit) =>
            habit.streak > 1 ? `${habit.title} (racha ${habit.streak})` : habit.title,
          ),
        timeOfDay: getTimeOfDay(),
        streak,
        locale,
      }),
    [goals, habits, localLoaded, locale, streak, user?.displayName],
  );

  const beginRequest = useCallback(
    (text: string) => {
      const assistantId = startAssistantMessage();
      requestRef.current = assistantId;
      if (suggestions.slice(0, 2).some((suggestion) => suggestion.prompt === text)) {
        setActivity({ assistantId, label: 'chat.activity.next' });
      }
      const profileCard = buildProfileCard();
      const payload = buildPayload(profileCard, useChatStore.getState().messages);
      setActivity({ assistantId, label: activityForProfile(profileCard) });
      followEnd.current = true;
      scrollToEnd();
      openStream(payload, assistantId);
    },
    [startAssistantMessage, suggestions, buildProfileCard, scrollToEnd, openStream],
  );

  const handleSend = useCallback(
    (text: string) => {
      if (busy || requestRef.current) return;

      // Protocolo de intervención: validación en cliente ANTES del envío.
      // Si hay crisis, el borrador queda en la cápsula para que lo reformulés.
      if (detectCrisis(text, crisisConfig)) {
        setOverlayVisible(true);
        return;
      }

      // Recién acá se vacía el campo: el envío fue aceptado.
      addUserMessage(text);
      setDraft('');
      AsyncStorage.removeItem(CHAT_DRAFT_KEY).catch(() => undefined);

      beginRequest(text);
    },
    [busy, crisisConfig, addUserMessage, beginRequest],
  );

  const handleStop = useCallback(() => {
    if (!streamingId) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    requestRef.current = null;
    controllerRef.current?.cancel();
    controllerRef.current = null;
    // Se conserva lo ya escrito: finalizar no borra el texto parcial.
    clearWaiting();
    finalizeAssistant(streamingId);
  }, [streamingId, clearWaiting, finalizeAssistant]);

  const handleRetry = useCallback(
    (failedAssistantId?: string) => {
      if (busy || requestRef.current) return;
      const lastText = useChatStore.getState().lastSentText;
      if (!lastText) return;

      // Reintentar no duplica tu mensaje: borra la respuesta fallida o
      // incompleta y vuelve a abrir el stream con el historial que ya incluye
      // tu texto.
      const allMessages = useChatStore.getState().messages;
      const targetId = failedAssistantId ?? allMessages[allMessages.length - 1]?.id ?? null;
      const target = targetId
        ? useChatStore.getState().messages.find((m) => m.id === targetId)
        : null;
      if (target && target.role === 'assistant') {
        removeMessage(target.id);
      }

      beginRequest(lastText);
    },
    [busy, removeMessage, beginRequest],
  );

  const renderItem = useCallback(
    ({ item }: { item: ChatMessageType }) => (
      <ChatMessage
        message={item}
        waitingText={item.id === streamingId && phase === 'thinking' ? waitingText : null}
        isActive={item.id === streamingId}
        isLastAssistant={item.role === 'assistant' && item.id === lastAssistantId}
        onRetry={handleRetry}
        onStop={handleStop}
      />
    ),
    [lastAssistantId, handleRetry, handleStop, streamingId, phase, waitingText],
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <ConfirmModal
        visible={clearVisible}
        title={t('chat.clearTitle')}
        message={t('chat.clearBody')}
        confirmLabel={t('chat.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={handleClear}
        onCancel={cancelClear}
        testID="chat-clear-confirmation"
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        {messages.length === 0 ? (
          <ScrollView contentContainerStyle={styles.empty} keyboardShouldPersistTaps="handled">
            <Text style={styles.emptyTitle}>{t('chat.hello')}</Text>
            <Text style={styles.emptyText}>{t('chat.empty')}</Text>
            <View style={styles.suggestions}>
              {suggestions.map((suggestion) => (
                <TouchableOpacity
                  key={suggestion.label}
                  style={styles.suggestion}
                  onPress={() => {
                    handleDraftChange(suggestion.prompt);
                    requestAnimationFrame(() => inputRef.current?.focus());
                  }}
                  accessibilityRole="button"
                >
                  <Text style={styles.suggestionText}>{suggestion.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.emptyNote}>{t('chat.localTtl')}</Text>
          </ScrollView>
        ) : (
          <FlatList
            testID="chat-messages"
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            onContentSizeChange={scrollToEnd}
            keyboardShouldPersistTaps="handled"
            onScrollBeginDrag={() => {
              userScrolling.current = true;
              followEnd.current = false;
            }}
            onScrollEndDrag={() => {
              userScrolling.current = false;
            }}
            onMomentumScrollBegin={() => {
              userScrolling.current = true;
            }}
            onMomentumScrollEnd={() => {
              userScrolling.current = false;
            }}
            onScroll={({ nativeEvent }) => {
              if (!userScrolling.current) return;
              const distance =
                nativeEvent.contentSize.height -
                nativeEvent.layoutMeasurement.height -
                nativeEvent.contentOffset.y;
              followEnd.current = distance <= SPACING.xl;
            }}
            scrollEventThrottle={16}
          />
        )}

        {messages.length > 0 && phase === 'idle' && !busy && (
          <ScrollView
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            style={styles.quickRow}
            contentContainerStyle={styles.quickContent}
          >
            {suggestions.map((suggestion) => (
              <TouchableOpacity
                key={suggestion.label}
                style={styles.suggestion}
                accessibilityRole="button"
                onPress={() => {
                  handleDraftChange(suggestion.prompt);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
              >
                <Text style={styles.suggestionText}>{suggestion.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
        <ChatInput
          busy={busy}
          text={draft}
          onChangeText={handleDraftChange}
          onSend={handleSend}
          onStop={handleStop}
          inputRef={inputRef}
        />
      </KeyboardAvoidingView>

      <EmergencyOverlay
        visible={overlayVisible}
        config={crisisConfig}
        onClose={() => setOverlayVisible(false)}
      />
    </SafeAreaView>
  );
};

const createStyles = ({ colors, type }: AppTheme) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    headerBtn: {
      paddingVertical: SPACING.xs,
      paddingHorizontal: SPACING.xs,
    },
    headerBtnText: {
      ...type.labelLg,
      color: colors.primary,
    },
    listContent: {
      width: '100%',
      maxWidth: SCREEN_MAX_CONTENT_WIDTH,
      alignSelf: 'center',
      padding: SPACING.lg,
      paddingBottom: SCREEN_CONTENT_BOTTOM_PADDING + SPACING.lg,
    },
    empty: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: SPACING.xl,
    },
    emptyTitle: {
      ...type.headlineMd,
      color: colors.onSurface,
      marginBottom: SPACING.sm,
    },
    emptyText: {
      ...type.bodyLg,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      marginBottom: SPACING.md,
    },
    emptyNote: {
      ...type.bodySm,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      opacity: 0.8,
    },
    quickRow: { flexGrow: 0, flexShrink: 0 },
    quickContent: { paddingHorizontal: SPACING.md, gap: SPACING.sm },
    suggestions: {
      width: '100%',
      maxWidth: 480,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: SPACING.sm,
      marginBottom: SPACING.lg,
    },
    suggestion: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: SPACING.md,
      borderRadius: 22,
      backgroundColor: colors.surfaceContainerLow,
    },
    suggestionText: { ...type.labelMd, color: colors.onSurface },
  });
