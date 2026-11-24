import { ChatPlanCard } from '../components/ChatPlanCard';
import { hasActivePomodoroSession, usePomodoroStore } from '@/features/pomodoro/public';
import type { ChatPlanResult } from '@/shared/domain/productivity/public';
import {
  useCallback,
  useId,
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
  KeyboardAvoidingView,
  Platform,
  TextInput,
  ScrollView,
  useWindowDimensions,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
import { SuiAnimatedMark } from '@/shared/ui/SuiAnimatedMark';
import { SuiMist } from '@/shared/ui/SuiMist';
import { Ionicons } from '@/shared/ui/Ionicons';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSuiPresence } from '../hooks/useSuiPresence';
import { SuiDock, POSES } from '../components/SuiDock';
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
import { localDateKey, useProductivityStore } from '@/shared/domain/productivity/public';
import { useI18n } from '@/shared/i18n/i18n';
import { AuthContext } from '@/features/auth/public';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import type { RootStackParamList, RootStackNavigationProp } from '@/shared/navigation/types';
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

const validDate = (createdAt: number) =>
  createdAt > 0 && Number.isFinite(new Date(createdAt).getTime());
const dateKey = (createdAt: number) =>
  validDate(createdAt) ? localDateKey(new Date(createdAt)) : null;

export const dayLabelForMessage = (
  createdAt: number,
  now: Date,
  t: ReturnType<typeof useI18n>['t'],
  formatDate: ReturnType<typeof useI18n>['formatDate'],
) => {
  if (!validDate(createdAt)) return null;
  const date = new Date(createdAt);
  if (localDateKey(date) === localDateKey(now)) return t('chat.day.today');
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (localDateKey(date) === localDateKey(yesterday)) return t('chat.day.yesterday');
  return formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' });
};

interface Props {
  navigation: {
    navigate?: RootStackNavigationProp['navigate'];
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
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const glowId = useId().replace(/:/g, '');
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
  const { locale, t, formatDate } = useI18n();
  const { user } = useContext(AuthContext);

  const [crisisConfig, setCrisisConfig] = useState<CrisisConfig>(DEFAULT_CRISIS_CONFIG);
  const [overlayVisible, setOverlayVisible] = useState(false);
  const [draft, setDraft] = useState('');
  const [resumeVisible, setResumeVisible] = useState(false);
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
  const [awayFromEnd, setAwayFromEnd] = useState(false);
  const setFollowing = useCallback((following: boolean) => {
    if (followEnd.current === following) return;
    followEnd.current = following;
    setAwayFromEnd(!following);
  }, []);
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
  const {
    presence,
    speakSignal,
    label: basePresenceLabel,
  } = useSuiPresence({
    streamingMessage: activeMessage,
    lastAssistant: messages.find((message) => message.id === lastAssistantId),
    waitingPhase:
      phase !== 'thinking'
        ? null
        : activity?.assistantId === streamingId &&
            (activity.label === 'chat.activity.goals' || activity.label === 'chat.activity.habits')
          ? 'remembering'
          : 'thinking',
    overlayVisible,
    draft,
  });
  const presenceLabel =
    presence === 'reading' && activity?.assistantId === streamingId
      ? activity.label
      : basePresenceLabel;
  const showAvatar = messages.length > 0;
  const headerTitle = useCallback(
    () => (
      <SuiDock
        presence={presence}
        speakSignal={speakSignal}
        label={presenceLabel}
        showAvatar={showAvatar}
      />
    ),
    [presence, speakSignal, presenceLabel, showAvatar],
  );
  const suggestions = useMemo(
    () => [
      ...(PRODUCT_CONFIG.chatPlanProposalsEnabled
        ? [
            { label: t('chat.plan.idea'), prompt: t('chat.plan.ideaPrompt') },
            { label: t('chat.plan.split'), prompt: t('chat.plan.splitPrompt') },
          ]
        : [{ label: t('chat.quick.plan'), prompt: t('chat.quick.planPrompt') }]),
      { label: t('chat.quick.now'), prompt: t('chat.quick.nowPrompt') },
      { label: t('chat.quick.goals'), prompt: t('chat.quick.goalsPrompt') },
      { label: t('chat.quick.habit'), prompt: t('chat.quick.habitPrompt') },
    ],
    [t],
  );
  const emptySuggestions = [
    ...(PRODUCT_CONFIG.chatPlanProposalsEnabled
      ? [
          {
            label: t('chat.plan.idea'),
            prompt: t('chat.plan.ideaPrompt'),
            description: t('chat.quick.ideaDesc'),
            icon: 'bulb-outline' as const,
          },
          {
            label: t('chat.plan.split'),
            prompt: t('chat.plan.splitPrompt'),
            description: t('chat.quick.splitDesc'),
            icon: 'git-branch-outline' as const,
          },
          {
            label: t('chat.quick.now'),
            prompt: t('chat.quick.nowPrompt'),
            description: t('chat.quick.nowDesc'),
            icon: 'flash-outline' as const,
          },
        ]
      : [
          {
            label: t('chat.quick.plan'),
            prompt: t('chat.quick.planPrompt'),
            description: t('chat.quick.planDesc'),
            icon: 'compass-outline' as const,
          },
          {
            label: t('chat.quick.now'),
            prompt: t('chat.quick.nowPrompt'),
            description: t('chat.quick.nowDesc'),
            icon: 'flash-outline' as const,
          },
          {
            label: t('chat.quick.goals'),
            prompt: t('chat.quick.goalsPrompt'),
            description: t('chat.quick.goalsDesc'),
            icon: 'flag-outline' as const,
          },
        ]),
    {
      label: t('chat.quick.habit'),
      prompt: t('chat.quick.habitPrompt'),
      description: t('chat.quick.habitDesc'),
      icon: 'repeat' as const,
    },
  ];
  const owner = user?.uid ?? null;
  const previousOwner = useRef(owner);
  useEffect(() => {
    useChatStore.getState().bindOwner?.(owner);
    if (previousOwner.current !== owner) {
      const id = requestRef.current;
      requestRef.current = null;
      controllerRef.current?.cancel();
      controllerRef.current = null;
      if (id) useChatStore.getState().markError(id);
    }
    previousOwner.current = owner;
  }, [owner]);

  const focusPlan = useCallback(
    (result: ChatPlanResult) => {
      const state = usePomodoroStore.getState();
      if (hasActivePomodoroSession(state)) {
        setResumeVisible(true);
        return;
      }
      navigation.navigate?.('Pomodoro', {
        target: { kind: 'milestone', goalId: result.goalId, milestoneId: result.milestoneIds[0] },
        sessionMinutes: result.firstStepMinutes,
      });
    },
    [navigation],
  );
  const viewGoal = useCallback(
    (goalId: string) => {
      navigation.navigate?.('Home', { screen: 'Goals', params: { viewId: goalId } });
    },
    [navigation],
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
    setFollowing(true);
    setClearVisible(false);
  }, [clear, clearWaiting, setFollowing]);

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
          <Ionicons name="trash-outline" size={20} color={theme.colors.onSurfaceVariant} />
        </TouchableOpacity>
      ),
    });
  }, [navigation, headerTitle, confirmClear, styles, t, theme.colors.onSurfaceVariant]);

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
      streamChat(
        payload,
        {
          onProposal: (proposal) => {
            if (isCurrent()) useChatStore.getState().setProposal(assistantId, proposal, owner);
          },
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
        },
        PRODUCT_CONFIG.chatPlanProposalsEnabled,
      )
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
    [appendChunk, clearWaiting, finalizeAssistant, markError, scrollToEnd, owner],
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
      const payload = buildPayload(
        profileCard,
        useChatStore.getState().messages,
        PRODUCT_CONFIG.chatPlanProposalsEnabled,
      );
      setActivity({ assistantId, label: activityForProfile(profileCard) });
      setFollowing(true);
      scrollToEnd();
      openStream(payload, assistantId);
    },
    [startAssistantMessage, suggestions, buildProfileCard, scrollToEnd, openStream, setFollowing],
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
    ({ item, index }: { item: ChatMessageType; index: number }) => (
      <>
        {validDate(item.createdAt) &&
          (index === 0 || dateKey(messages[index - 1]?.createdAt) !== dateKey(item.createdAt)) && (
            <Text testID="chat-day-separator" style={styles.daySeparator}>
              {dayLabelForMessage(item.createdAt, new Date(), t, formatDate)}
            </Text>
          )}
        <ChatMessage
          message={item}
          waitingText={item.id === streamingId && phase === 'thinking' ? waitingText : null}
          isActive={item.id === streamingId}
          isLastAssistant={item.role === 'assistant' && item.id === lastAssistantId}
          onRetry={handleRetry}
          onStop={handleStop}
        />
        {item.plan && !item.streaming && (
          <ChatPlanCard
            message={{ ...item, plan: item.plan }}
            owner={owner}
            onFocus={focusPlan}
            onViewGoal={viewGoal}
          />
        )}
      </>
    ),
    [
      messages,
      styles,
      t,
      formatDate,
      lastAssistantId,
      handleRetry,
      handleStop,
      streamingId,
      phase,
      waitingText,
      owner,
      focusPlan,
      viewGoal,
    ],
  );

  const updateFollowing = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentSize, layoutMeasurement, contentOffset } = event.nativeEvent;
    setFollowing(contentSize.height - layoutMeasurement.height - contentOffset.y <= 32);
  };
  const jumpToEnd = () => {
    setFollowing(true);
    scrollToEnd();
  };

  return (
    <View
      style={[
        styles.safeArea,
        { paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right },
      ]}
    >
      <ConfirmModal
        visible={resumeVisible}
        animationType="none"
        title={t('chat.plan.resumeTitle')}
        message={t('chat.plan.resumeBody')}
        confirmLabel={t('chat.plan.resume')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setResumeVisible(false);
          navigation.navigate?.('Pomodoro');
        }}
        onCancel={() => setResumeVisible(false)}
      />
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
            <View style={styles.heroShell}>
              <SuiMist />
              <View style={styles.heroCard}>
                <Svg
                  pointerEvents="none"
                  accessible={false}
                  style={StyleSheet.absoluteFill}
                  width="100%"
                  height="100%"
                >
                  <Defs>
                    <RadialGradient id={`${glowId}-flame`} cx="100%" cy="0%" rx="60%" ry="50%">
                      <Stop offset="0" stopColor={theme.colors.flame} stopOpacity={0.22} />
                      <Stop offset="0.55" stopColor={theme.colors.flame} stopOpacity={0.08} />
                      <Stop offset="1" stopColor={theme.colors.flame} stopOpacity={0} />
                    </RadialGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill={`url(#${glowId}-flame)`} />
                </Svg>
                <SuiAnimatedMark size={56} pose={POSES[presence]} speakSignal={speakSignal} />
                <Text style={styles.emptyTitle}>{t('chat.hello')}</Text>
                <Text style={styles.emptyText}>{t('chat.empty')}</Text>
              </View>
            </View>
            <View style={styles.suggestions}>
              {emptySuggestions.map((suggestion) => (
                <TouchableOpacity
                  key={suggestion.label}
                  testID="chat-empty-suggestion"
                  accessibilityLabel={`${suggestion.label}. ${suggestion.description}`}
                  style={[styles.emptySuggestion, width <= 340 && styles.compactSuggestion]}
                  onPress={() => {
                    handleDraftChange(suggestion.prompt);
                    requestAnimationFrame(() => inputRef.current?.focus());
                  }}
                  accessibilityRole="button"
                >
                  <View style={styles.suggestionIcon}>
                    <Ionicons name={suggestion.icon} size={18} color={theme.colors.primary} />
                  </View>
                  <Text style={styles.cardTitle}>{suggestion.label}</Text>
                  <Text style={styles.cardDescription}>{suggestion.description}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.emptyNote}>{t('chat.localTtl')}</Text>
          </ScrollView>
        ) : (
          <View style={styles.thread}>
            <FlatList
              testID="chat-messages"
              ref={listRef}
              data={messages}
              keyExtractor={(item) => item.id}
              renderItem={renderItem}
              contentContainerStyle={styles.listContent}
              onContentSizeChange={scrollToEnd}
              keyboardShouldPersistTaps="handled"
              onScrollBeginDrag={(event) => {
                userScrolling.current = true;
                updateFollowing(event);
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
                updateFollowing({ nativeEvent } as NativeSyntheticEvent<NativeScrollEvent>);
              }}
              scrollEventThrottle={16}
            />
            {messages.length > 0 && awayFromEnd && (
              <TouchableOpacity
                testID="chat-jump-to-end"
                style={styles.jumpToEnd}
                onPress={jumpToEnd}
                accessibilityRole="button"
                accessibilityLabel={t('chat.jumpToEnd')}
              >
                <Ionicons name="arrow-down" size={16} color={theme.colors.primary} />
                <Text style={styles.jumpLabel}>{t('chat.jumpToEnd')}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {messages.length > 0 &&
          phase === 'idle' &&
          !busy &&
          !requestRef.current &&
          draft.trim().length === 0 && (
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
    </View>
  );
};

const createStyles = ({ colors, type, radius, elevation, scheme }: AppTheme) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.background,
    },
    flex: {
      flex: 1,
    },
    headerBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    daySeparator: {
      ...type.labelXs,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      marginTop: SPACING.xs,
      marginBottom: SPACING.md,
    },
    thread: { flex: 1 },
    jumpToEnd: {
      position: 'absolute',
      bottom: SPACING.sm,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      minHeight: 44,
      paddingHorizontal: SPACING.md,
      backgroundColor: colors.surface,
      borderRadius: radius.full,
      ...elevation.floating,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
      borderColor: colors.outlineVariant,
    },
    jumpLabel: { ...type.labelMd, color: colors.primary },
    heroShell: { position: 'relative', width: '100%', marginBottom: SPACING.lg },
    heroCard: {
      alignItems: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.heroSurface,
      borderRadius: radius.xl,
      ...elevation.soft,
      padding: SPACING.lg,
      overflow: 'hidden',
    },
    emptySuggestion: {
      width: '48%',
      flexGrow: 1,
      minHeight: 92,
      gap: SPACING.xs,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      ...elevation.soft,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
      borderColor: colors.outlineVariant,
      padding: SPACING.md,
    },
    compactSuggestion: { width: '100%' },
    suggestionIcon: {
      width: 32,
      height: 32,
      borderRadius: radius.full,
      backgroundColor: colors.primaryContainer,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardTitle: { ...type.labelLg, color: colors.onSurface },
    cardDescription: { ...type.bodySm, color: colors.onSurfaceVariant },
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
      padding: SPACING.lg,
      width: '100%',
      maxWidth: SCREEN_MAX_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    emptyTitle: {
      ...type.brandDisplaySm,
      color: colors.onHeroSurface,
      textAlign: 'center',
      marginBottom: SPACING.sm,
    },
    emptyText: {
      ...type.bodyMd,
      color: colors.onHeroSurfaceVariant,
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
