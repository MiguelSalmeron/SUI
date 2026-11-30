import { ChatPlanCard } from '../components/ChatPlanCard';
import { hasActivePomodoroSession, usePomodoroStore } from '@/features/pomodoro/public';
import type { ChatPlanResult } from '@/shared/domain/productivity/public';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  ScrollView,
  useWindowDimensions,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { resolveFocusTarget } from '@/shared/focus/completeFocusTarget';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { AppTheme, SPACING, useAppTheme } from '@/shared/theme/theme';
import { ChatMessage } from '../components/ChatMessage';
import { SuiAnimatedMark } from '@/shared/ui/SuiAnimatedMark';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';
import { SuiMist } from '@/shared/ui/SuiMist';
import { Ionicons } from '@/shared/ui/Ionicons';
import { appendDictation } from '../model/dictation';
import { useChatDictation } from '../hooks/useChatDictation';
import { useSuiPresence } from '../hooks/useSuiPresence';
import { SuiDock, POSES } from '../components/SuiDock';
import { activityForProfile, deriveChatPhase } from '../model/chatActivity';
import type { TranslationKey } from '@/shared/i18n/translations';
import { ChatTurnActivity, type TurnActivity } from '../components/ChatTurnActivity';
import { randomUUID } from 'expo-crypto';
import type { CalendarWrite, ChatCalendarContext } from '@sui/contracts';
import {
  calendarContext,
  calendarIntent,
  calendarMention,
  isCalendarDateReply,
  hasCalendarDate,
  type ChatReadEvent,
} from '../model/chatCalendar';
import { usePlanningCalendar } from '@/shared/infrastructure/calendar/planningCalendar';
import { ChatInput } from '../components/ChatInput';
import { EmergencyOverlay } from '../components/EmergencyOverlay';
import { useChatStore } from '../store/useChatStore';
import { buildEmotionalProfile, buildPayload } from '../services/chatPrompt';
import { CrisisConfig, DEFAULT_CRISIS_CONFIG, fetchCrisisConfig } from '../services/crisisConfig';
import { detectCrisis } from '../services/crisisDetection';
import { streamChat, StreamController } from '../services/chatStream';
import {
  CHAT_CONTENT_WIDTH,
  type ChatMessage as ChatMessageType,
  type PromptMessage,
  type ChatFocusOffer,
} from '../types/chat';
import { localDateKey, useProductivityStore } from '@/shared/domain/productivity/public';
import { useI18n } from '@/shared/i18n/i18n';
import { AuthContext } from '@/features/auth/public';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import type { RootStackParamList, RootStackNavigationProp } from '@/shared/navigation/types';
import {
  CHAT_DRAFT_KEY,
  isChatFocusOffer,
  loadChatDraft,
  saveChatDraft,
} from '../services/chatDraft';
import { ActionSheet } from '@/shared/ui/ActionSheet';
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
    canGoBack?: () => boolean;
    addListener?: (
      event: 'transitionEnd',
      callback: (event: { data: { closing: boolean } }) => void,
    ) => () => void;
  };
  route?: { params?: RootStackParamList['Chat'] };
}

export const ChatScreen = ({ navigation, route }: Props) => {
  const theme = useAppTheme();
  const isFocused = useIsFocused();
  const animateEntry = useReduceMotion() === false;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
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
  const {
    readForChat,
    connectForChat: connectGoogleCalendar,
    writeForChat,
    configured: calendarConfigured,
    connected: calendarConnected,
  } = usePlanningCalendar();
  const [turns, setTurns] = useState<Record<string, TurnActivity>>({});
  const [calendarEnabled, setCalendarEnabled] = useState(false);
  const [goalMode, setGoalMode] = useState(false);
  const [sentUserId, setSentUserId] = useState<string>();
  const [webKeyboardInset, setWebKeyboardInset] = useState(0);
  const calendarReadAbort = useRef<AbortController | null>(null);
  const previousCalendar = useRef<Parameters<typeof calendarIntent>[2]>(undefined);
  const pendingCalendarQuestion = useRef<{ kind: 'offer' | 'clarify'; text: string } | null>(null);
  const writesInFlight = useRef(new Set<string>());
  const calendarConnectRef = useRef(false);
  const calendarAttempt = useRef<{
    id: string;
    focus?: ChatFocusOffer;
    goalMode: boolean;
    waiting: boolean;
    intent: NonNullable<Parameters<typeof calendarIntent>[2]>;
  } | null>(null);
  const summaryMotionAt = useRef(-Infinity);
  const [scanSignal, setScanSignal] = useState(0);
  const updateTurn = useCallback((id: string, update: (turn: TurnActivity) => TurnActivity) => {
    setTurns((previous) => {
      const turn = previous[id] ?? {};
      const next = update(turn);
      return turn === next ? previous : { ...previous, [id]: next };
    });
  }, []);

  const [crisisConfig, setCrisisConfig] = useState<CrisisConfig>(DEFAULT_CRISIS_CONFIG);
  const [overlayVisible, setOverlayVisible] = useState(false);
  const [draft, setDraft] = useState('');
  const currentDraft = useRef(draft);
  currentDraft.current = draft;
  const draftFocus = useRef<ChatFocusOffer | undefined>(undefined);
  const draftRevision = useRef(0);
  const lastSentGoalMode = useRef(false);
  const lastSentFocus = useRef<ChatFocusOffer | undefined>(undefined);
  const [unavailableFocus, setUnavailableFocus] = useState<ChatFocusOffer | null>(null);
  const [completedAssistantId, setCompletedAssistantId] = useState<string | null>(null);
  const [resumeVisible, setResumeVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [clearVisible, setClearVisible] = useState(false);
  const [activity, setActivity] = useState<{ assistantId: string; label: TranslationKey } | null>(
    null,
  );
  const listRef = useRef<FlatList<ChatMessageType>>(null);
  const controllerRef = useRef<StreamController | null>(null);
  const streamAbort = useRef<AbortController | null>(null);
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
  const webScrollOffset = useRef(0);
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
  const emptySuggestions = [
    ...(PRODUCT_CONFIG.chatPlanProposalsEnabled
      ? [
          {
            label: t('chat.plan.idea'),
            prompt: t('chat.plan.ideaPrompt'),
            goalMode: true,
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
    const finishingGuestSignIn =
      previousOwner.current === null && user?.isAnonymous && requestRef.current !== null;
    if (previousOwner.current !== owner && !finishingGuestSignIn) {
      lastSentFocus.current = undefined;
      lastSentGoalMode.current = false;
      calendarAttempt.current = null;
      calendarReadAbort.current?.abort();
      previousCalendar.current = undefined;
      pendingCalendarQuestion.current = null;
      setTurns({});
      setCalendarEnabled(false);
      setGoalMode(false);
      setSentUserId(undefined);
      const id = requestRef.current;
      requestRef.current = null;
      streamAbort.current?.abort();
      controllerRef.current?.cancel();
      controllerRef.current = null;
      if (id) useChatStore.getState().markError(id);
    }
    previousOwner.current = owner;
  }, [owner, user?.isAnonymous]);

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
  const openFocus = useCallback(
    (offer: ChatFocusOffer) => {
      const { target, minutes } = offer;
      const session = usePomodoroStore.getState();
      if (hasActivePomodoroSession(session)) {
        navigation.navigate?.('Pomodoro');
      } else if (resolveFocusTarget(target).status === 'pending') {
        session.setFocusTarget(target, minutes);
        navigation.navigate?.('Pomodoro', { target, sessionMinutes: minutes });
      } else {
        setUnavailableFocus(offer);
      }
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
    streamAbort.current?.abort();
    controllerRef.current?.cancel();
    controllerRef.current = null;
    lastSentFocus.current = undefined;
    setCompletedAssistantId(null);
    calendarAttempt.current = null;
    calendarReadAbort.current?.abort();
    previousCalendar.current = undefined;
    pendingCalendarQuestion.current = null;
    setTurns({});
    setCalendarEnabled(false);
    setGoalMode(false);
    lastSentGoalMode.current = false;
    setSentUserId(undefined);
    clearWaiting();
    clear();
    setFollowing(true);
    setClearVisible(false);
  }, [clear, clearWaiting, setFollowing]);

  useEffect(() => {
    pruneExpired();
    let active = true;
    fetchCrisisConfig(locale, PRODUCT_CONFIG.countryCode).then((cfg) => {
      if (active) setCrisisConfig(cfg);
    });
    const revision = draftRevision.current;
    loadChatDraft()
      .then((saved) => {
        if (!active || draftRevision.current !== revision || !saved.text) return;
        draftFocus.current = saved.focus;
        setDraft(saved.text);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      calendarReadAbort.current?.abort();
      calendarAttempt.current = null;
      const ownedId = requestRef.current;
      requestRef.current = null;
      streamAbort.current?.abort();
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

  useEffect(() => {
    if (!isFocused) return;
    if (Platform.OS === 'web') {
      const viewport = window.visualViewport;
      if (!viewport || navigator.maxTouchPoints === 0) return;
      const resize = () => {
        const inset =
          viewport.scale === 1
            ? Math.max(
                0,
                document.documentElement.clientHeight - viewport.height - viewport.offsetTop,
              )
            : 0;
        setWebKeyboardInset(inset);
        scrollToEnd();
      };
      viewport.addEventListener('resize', resize);
      viewport.addEventListener('scroll', resize);
      resize();
      return () => {
        viewport.removeEventListener('resize', resize);
        viewport.removeEventListener('scroll', resize);
        setWebKeyboardInset(0);
      };
    }
    const show = Keyboard.addListener('keyboardDidShow', scrollToEnd);
    const hide = Keyboard.addListener('keyboardDidHide', scrollToEnd);
    return () => {
      show.remove();
      hide.remove();
    };
  }, [isFocused, scrollToEnd]);

  const persistDraft = useCallback((value: string) => {
    if (value) {
      saveChatDraft(value).catch(() => undefined);
    } else {
      AsyncStorage.removeItem(CHAT_DRAFT_KEY).catch(() => undefined);
    }
  }, []);

  const handleDraftChange = useCallback(
    (value: string) => {
      draftRevision.current++;
      draftFocus.current = undefined;
      setDraft(value);
      persistDraft(value);
    },
    [persistDraft],
  );

  const dictation = useChatDictation({
    enabled: isFocused && !busy && !overlayVisible && !menuVisible && !clearVisible,
    language: locale === 'es' ? 'es-US' : 'en-US',
    owner,
    onTranscript: (text) => {
      const draft = currentDraft.current;
      const next = appendDictation(draft, text);
      if (next !== draft) handleDraftChange(next);
    },
  });
  const voiceActive = dictation.phase !== 'idle' && dictation.phase !== 'consent';
  const voiceSupported = Platform.OS === 'web' || Platform.OS === 'android';
  const liveCalendar = streamingId ? turns[streamingId]?.calendar : undefined;
  const showCalendarActivity = liveCalendar && liveCalendar !== 'skipped';
  const scanning = liveCalendar === 'reading' || liveCalendar === 'organizing';
  const { presence, speakSignal } = useSuiPresence({
    streamingMessage: activeMessage,
    lastAssistant: messages.find((message) => message.id === lastAssistantId),
    waitingPhase:
      phase !== 'thinking'
        ? null
        : scanning ||
            (activity?.assistantId === streamingId &&
              (activity.label === 'chat.activity.goals' ||
                activity.label === 'chat.activity.habits'))
          ? 'remembering'
          : 'thinking',
    overlayVisible,
    draft,
    completedAssistantId,
    dictating: dictation.phase === 'listening',
  });
  const openStream = useCallback(
    (
      payload: PromptMessage[],
      assistantId: string,
      focus: ChatFocusOffer | undefined,
      calendar?: ChatCalendarContext,
      calendarEvents: ChatReadEvent[] = [],
    ) => {
      const abort = new AbortController();
      streamAbort.current = abort;
      const isCurrent = () =>
        requestRef.current === assistantId && useChatStore.getState().streamingId === assistantId;
      const finishCalendar = () => {
        updateTurn(assistantId, (turn) =>
          turn.calendar === 'organizing' ? { ...turn, calendar: 'used' } : turn,
        );
      };
      const fail = (incomplete = false) => {
        if (!isCurrent()) return;
        requestRef.current = null;
        controllerRef.current = null;
        streamAbort.current = null;
        clearWaiting();
        finishCalendar();
        if (incomplete) updateTurn(assistantId, (turn) => ({ ...turn, incomplete: true }));
        markError(assistantId);
      };
      streamChat(
        payload,
        {
          onCalendarProposal: (proposal) => {
            if (!isCurrent() || !calendar || !owner) return;
            const target = proposal.ref ? calendarEvents[proposal.ref - 1] : undefined;
            if (calendar.purpose === 'move' && (!target?.etag || target.allDay || !proposal.ref))
              return;
            if (calendar.purpose !== 'move' && (calendar.purpose !== 'create' || proposal.ref))
              return;
            const start = Date.parse(proposal.start);
            if (
              start < Date.now() ||
              start < Date.parse(calendar.start) ||
              Date.parse(proposal.end) > Date.parse(calendar.end)
            )
              return;
            const write: CalendarWrite = {
              ...proposal,
              ...(target
                ? {
                    title: target.title || proposal.title,
                    end: new Date(
                      start + Date.parse(target.endAt) - Date.parse(target.startAt),
                    ).toISOString(),
                  }
                : {}),
              timeZone: calendar.timeZone,
              operationId: randomUUID().replace(/-/g, ''),
              ...(target?.etag ? { target: { id: target.id, etag: target.etag } } : {}),
            };
            if (Date.parse(write.end) > Date.parse(calendar.end)) return;
            updateTurn(assistantId, (turn) => ({
              ...turn,
              change: { write, owner, from: target?.startAt, state: 'pending' },
            }));
          },
          onProposal: (proposal) => {
            if (isCurrent()) {
              const state = useChatStore.getState();
              state.setProposal(assistantId, proposal, state.owner ?? owner);
            }
          },
          onReasoning: (delta, part) => {
            if (!delta || !isCurrent()) return;
            updateTurn(assistantId, (turn) => {
              const summary = turn.summary ?? {};
              return { ...turn, summary: { ...summary, [part]: (summary[part] ?? '') + delta } };
            });
            const now = Date.now();
            if (now - summaryMotionAt.current >= 850) {
              summaryMotionAt.current = now;
              setScanSignal((signal) => signal + 1);
            }
            scrollToEnd();
          },
          onChunk: (delta) => {
            if (!delta || !isCurrent()) return;
            clearWaiting();
            finishCalendar();
            appendChunk(assistantId, delta);
            scrollToEnd();
          },
          onDone: () => {
            if (!isCurrent()) return;
            requestRef.current = null;
            controllerRef.current = null;
            streamAbort.current = null;
            clearWaiting();
            finishCalendar();
            setCompletedAssistantId(assistantId);
            finalizeAssistant(assistantId, focus);
          },
          onError: () => fail(),
          onIncomplete: () => fail(true),
        },
        PRODUCT_CONFIG.chatPlanProposalsEnabled,
        abort.signal,
        calendar,
      )
        .then((controller) => {
          if (!isCurrent()) {
            controller.cancel();
            return;
          }
          controllerRef.current = controller;
          setActivity(null);
        })
        .catch(() => fail());
    },
    [appendChunk, clearWaiting, finalizeAssistant, markError, scrollToEnd, owner, updateTurn],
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

  const askSui = useCallback(
    (
      assistantId: string,
      focus?: ChatFocusOffer,
      asGoal = false,
      calendar?: ChatCalendarContext,
      events?: ChatReadEvent[],
    ) => {
      const profileCard = buildProfileCard();
      const payload = buildPayload(
        profileCard,
        useChatStore.getState().messages,
        PRODUCT_CONFIG.chatPlanProposalsEnabled,
        { asGoal },
      );
      setActivity({ assistantId, label: activityForProfile(profileCard) });
      openStream(payload, assistantId, focus, calendar, events);
    },
    [buildProfileCard, openStream],
  );

  const readCalendar = useCallback(async () => {
    const attempt = calendarAttempt.current;
    if (!attempt || attempt.waiting) return;
    attempt.waiting = true;
    const { id, focus, goalMode: asGoal, intent } = attempt;
    const abort = new AbortController();
    calendarReadAbort.current?.abort();
    calendarReadAbort.current = abort;
    updateTurn(id, (turn) => ({ ...turn, calendar: 'reading' }));
    const result = await readForChat?.(
      {
        ...intent.range,
        includeTitles: intent.purpose === 'events' || intent.purpose === 'move',
        includeRef: intent.purpose === 'move',
      },
      abort.signal,
    ).catch(() => undefined);
    if (calendarAttempt.current !== attempt || requestRef.current !== id) return;
    attempt.waiting = false;
    if (result?.kind !== 'read') {
      updateTurn(id, (turn) => ({
        ...turn,
        calendar: result?.kind === 'reauth' ? 'reauth' : 'unavailable',
      }));
      return;
    }
    calendarAttempt.current = null;
    updateTurn(id, (turn) => ({ ...turn, calendar: 'organizing' }));
    previousCalendar.current = intent;
    askSui(id, focus, asGoal, calendarContext(intent, result.events), result.events);
  }, [readForChat, askSui, updateTurn]);

  const skipCalendar = useCallback(() => {
    const attempt = calendarAttempt.current;
    if (!attempt || requestRef.current !== attempt.id) return;
    calendarAttempt.current = null;
    calendarReadAbort.current?.abort();
    updateTurn(attempt.id, (turn) => ({
      ...turn,
      calendar: 'skipped',
      calendarRequest: undefined,
    }));
    askSui(attempt.id, attempt.focus, attempt.goalMode);
  }, [askSui, updateTurn]);

  const connectCalendar = useCallback(async () => {
    if (calendarConnectRef.current) return;
    if (!connectGoogleCalendar || !calendarConfigured || !user || user.isAnonymous) {
      navigation.navigate?.('Connections');
      return;
    }
    calendarConnectRef.current = true;
    const attempt = calendarAttempt.current;
    if (attempt) updateTurn(attempt.id, (turn) => ({ ...turn, calendar: 'connecting' }));
    let connected = false;
    try {
      connected = await connectGoogleCalendar().catch(() => false);
    } finally {
      calendarConnectRef.current = false;
      if (attempt && calendarAttempt.current === attempt) {
        if (connected) void readCalendar();
        else updateTurn(attempt.id, (turn) => ({ ...turn, calendar: 'reauth' }));
      }
    }
  }, [connectGoogleCalendar, calendarConfigured, navigation, readCalendar, updateTurn, user]);

  const saveCalendarChange = useCallback(
    async (id: string, change: NonNullable<TurnActivity['change']>) => {
      const operationId = change.write.operationId;
      if (
        !writeForChat ||
        change.owner !== owner ||
        writesInFlight.current.has(operationId) ||
        (change.state !== 'pending' && change.state !== 'failed')
      )
        return;
      writesInFlight.current.add(operationId);
      updateTurn(id, (turn) => ({ ...turn, change: { ...change, state: 'saving' } }));
      const result = await writeForChat(change.write).catch(() => 'failed' as const);
      writesInFlight.current.delete(operationId);
      updateTurn(id, (turn) =>
        turn.change?.write.operationId === operationId
          ? { ...turn, change: { ...change, state: result } }
          : turn,
      );
    },
    [owner, updateTurn, writeForChat],
  );

  const beginRequest = useCallback(
    (focus?: ChatFocusOffer, asGoal = false, intent: ReturnType<typeof calendarIntent> = null) => {
      setCompletedAssistantId(null);
      summaryMotionAt.current = -Infinity;
      setScanSignal(0);
      const assistantId = startAssistantMessage();
      requestRef.current = assistantId;
      setFollowing(true);
      scrollToEnd();
      if (intent === 'clarify' || intent === 'offer') {
        appendChunk(assistantId, t(`chat.calendar.${intent}`));
        requestRef.current = null;
        finalizeAssistant(assistantId);
      } else if (intent) {
        calendarAttempt.current = {
          id: assistantId,
          focus,
          goalMode: asGoal,
          waiting: false,
          intent,
        };
        updateTurn(assistantId, (turn) => ({
          ...turn,
          calendarRequest: intent,
          calendar: calendarConnected ? 'reading' : 'disconnected',
        }));
        if (calendarConnected) void readCalendar();
      } else {
        askSui(assistantId, focus, asGoal);
      }
    },
    [
      startAssistantMessage,
      scrollToEnd,
      setFollowing,
      readCalendar,
      askSui,
      calendarConnected,
      updateTurn,
      appendChunk,
      finalizeAssistant,
      t,
    ],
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
      const clean = text.replace(calendarMention, '$1').trim();
      const mentioned = calendarEnabled || clean !== text;
      const follow = pendingCalendarQuestion.current;
      const affirmative = /^(s[ií]|dale|yes|sure)[.!\s]*$/i.test(clean);
      const dateReply = isCalendarDateReply(clean);
      const accepted =
        follow?.kind === 'offer' &&
        (affirmative ||
          dateReply ||
          /\b(revis|chec|chek|consult)\w*.*\b(calendar|calendario|agenda)\b/i.test(clean));
      const query =
        accepted && !dateReply && !hasCalendarDate(clean)
          ? affirmative
            ? follow.text
            : `${clean} ${follow.text}`
          : follow?.kind === 'clarify' && dateReply
            ? `${follow.text} ${clean}`
            : clean;
      const intent = calendarIntent(
        query,
        mentioned || accepted || (follow?.kind === 'clarify' && dateReply),
        previousCalendar.current,
      );
      pendingCalendarQuestion.current =
        typeof intent === 'string' ? { kind: intent, text: clean } : null;
      if (intent === null) previousCalendar.current = undefined;
      setSentUserId(addUserMessage(clean || t('chat.calendar.name')));
      const focus = text === draft.trim() ? draftFocus.current : undefined;
      lastSentFocus.current = focus;
      lastSentGoalMode.current = goalMode;
      draftFocus.current = undefined;
      draftRevision.current++;
      setDraft('');
      AsyncStorage.removeItem(CHAT_DRAFT_KEY).catch(() => undefined);

      setCalendarEnabled(false);
      setGoalMode(false);
      Keyboard.dismiss();
      beginRequest(focus, goalMode, intent);
    },
    [busy, crisisConfig, addUserMessage, beginRequest, draft, goalMode, calendarEnabled, t],
  );

  const handleStop = useCallback(() => {
    if (!streamingId) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    requestRef.current = null;
    streamAbort.current?.abort();
    controllerRef.current?.cancel();
    controllerRef.current = null;
    calendarAttempt.current = null;
    calendarReadAbort.current?.abort();
    updateTurn(streamingId, (turn) =>
      turn.calendar && turn.calendar !== 'used' ? { ...turn, calendar: 'skipped' } : turn,
    );
    // Se conserva lo ya escrito: finalizar no borra el texto parcial.
    clearWaiting();
    finalizeAssistant(streamingId);
  }, [streamingId, clearWaiting, finalizeAssistant, updateTurn]);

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
        setTurns((previous) => {
          const next = { ...previous };
          delete next[target.id];
          return next;
        });
      }

      beginRequest(
        lastSentFocus.current,
        lastSentGoalMode.current,
        targetId ? turns[targetId]?.calendarRequest : null,
      );
    },
    [busy, removeMessage, beginRequest, turns],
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
          compact={width < 480}
          inFocus={isFocused && !overlayVisible}
          entering={item.id === sentUserId}
          animateEntry={animateEntry}
          hideWaiting={item.id === streamingId && !!showCalendarActivity}
          incomplete={turns[item.id]?.incomplete}
          progress={
            turns[item.id]?.summary || turns[item.id]?.calendar || turns[item.id]?.change ? (
              <ChatTurnActivity
                activity={turns[item.id]}
                animated={isFocused && !overlayVisible}
                onRetryCalendar={readCalendar}
                onSkipCalendar={skipCalendar}
                onReconnect={connectCalendar}
                onConfirmChange={(change) => void saveCalendarChange(item.id, change)}
              />
            ) : undefined
          }
          avatar={
            item.id === lastAssistantId ? (
              <SuiDock
                presence={presence}
                speakSignal={speakSignal}
                scanSignal={scanSignal}
                incoming={item.id === streamingId}
                organizing={item.id === streamingId && liveCalendar === 'organizing'}
                readingCalendar={item.id === streamingId && liveCalendar === 'reading'}
                label={null}
                showName={false}
                animated={isFocused && !overlayVisible}
                halo
              />
            ) : undefined
          }
        />
        {isChatFocusOffer(item.focus) &&
          !item.plan &&
          !item.streaming &&
          !item.error &&
          (item.focus === unavailableFocus ? (
            <Text style={styles.focusNotice} accessibilityLiveRegion="polite">
              {t('chat.focusUnavailable')}
            </Text>
          ) : (
            <TouchableOpacity
              style={styles.focusAction}
              accessibilityRole="button"
              onPress={() => openFocus(item.focus!)}
            >
              <Ionicons name="timer-outline" size={18} color={theme.colors.onPrimaryContainer} />
              <Text style={styles.focusLabel}>
                {t('chat.openFocus', { minutes: item.focus.minutes })}
              </Text>
            </TouchableOpacity>
          ))}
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
      width,
      isFocused,
      overlayVisible,
      presence,
      speakSignal,
      scanSignal,
      turns,
      sentUserId,
      animateEntry,
      showCalendarActivity,
      readCalendar,
      skipCalendar,
      connectCalendar,
      saveCalendarChange,
      liveCalendar,
      streamingId,
      phase,
      waitingText,
      owner,
      focusPlan,
      viewGoal,
      openFocus,
      unavailableFocus,
      theme.colors.onPrimaryContainer,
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
        {
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, webKeyboardInset),
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={styles.navigation}>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => {
            if (navigation.canGoBack?.()) navigation.goBack();
            else navigation.navigate?.('Home');
          }}
          accessibilityRole="button"
          accessibilityLabel={t('chat.back')}
        >
          <Ionicons name="arrow-back" size={21} color={theme.colors.onSurface} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.headerBtn}
          onPress={() => setMenuVisible(true)}
          accessibilityRole="button"
          accessibilityLabel={t('chat.options')}
          accessibilityState={{ expanded: menuVisible }}
        >
          <Ionicons name="ellipsis-horizontal" size={22} color={theme.colors.onSurface} />
        </TouchableOpacity>
      </View>
      {dictation.phase === 'consent' ? (
        <ConfirmModal
          visible
          animationType="none"
          title={t('chat.voice.consentTitle')}
          message={t('chat.voice.consentBody')}
          confirmLabel={t('chat.voice.allowService')}
          cancelLabel={t('common.cancel')}
          onConfirm={dictation.acceptService}
          onCancel={dictation.cancel}
        />
      ) : null}
      {menuVisible ? (
        <ActionSheet
          visible
          title={t('chat.options')}
          cancelLabel={t('common.cancel')}
          onClose={() => setMenuVisible(false)}
          actions={[
            {
              key: 'clear',
              label: t('chat.clearTitle'),
              icon: 'trash-outline',
              tone: 'destructive',
              onPress: confirmClear,
            },
          ]}
        />
      ) : null}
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
            <View style={styles.heroShell} testID="chat-empty-mascot">
              <SuiMist blueOnly />
              <View style={styles.heroCard}>
                <SuiAnimatedMark
                  size={56}
                  pose={POSES[presence]}
                  speakSignal={speakSignal}
                  active={isFocused && !overlayVisible}
                />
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
                  disabled={voiceActive}
                  accessibilityState={{ disabled: voiceActive }}
                  onPress={() => {
                    const isIdea = 'goalMode' in suggestion && suggestion.goalMode === true;
                    setGoalMode(isIdea);
                    if (!isIdea || !currentDraft.current.trim()) {
                      handleDraftChange(isIdea ? '' : suggestion.prompt);
                    }
                    requestAnimationFrame(() => inputRef.current?.focus());
                  }}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                >
                  <View style={styles.suggestionHeader}>
                    <View style={styles.suggestionIcon}>
                      <Ionicons name={suggestion.icon} size={16} color={theme.colors.primary} />
                    </View>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {suggestion.label}
                    </Text>
                  </View>
                  <Text style={styles.cardDescription} numberOfLines={2}>
                    {suggestion.description}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.emptyNote}>{t('chat.localTtl')}</Text>
          </ScrollView>
        ) : (
          <View style={styles.thread} onLayout={scrollToEnd}>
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
              onScroll={(event) => {
                if (Platform.OS === 'web') {
                  const offset = event.nativeEvent.contentOffset.y;
                  const wasScrollingUp = offset < webScrollOffset.current;
                  webScrollOffset.current = offset;
                  if (wasScrollingUp || !followEnd.current) updateFollowing(event);
                } else if (userScrolling.current) {
                  updateFollowing(event);
                }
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

        <ChatInput
          busy={busy}
          goalMode={goalMode}
          onExitGoal={() => setGoalMode(false)}
          calendar={
            readForChat
              ? {
                  enabled: calendarEnabled,
                  onPress: () => setCalendarEnabled(true),
                  onRemove: () => setCalendarEnabled(false),
                }
              : undefined
          }
          text={appendDictation(draft, dictation.preview)}
          voice={
            voiceSupported
              ? {
                  active: voiceActive,
                  processing: dictation.phase === 'processing',
                  status: dictation.error
                    ? t(`chat.voice.${dictation.error}`)
                    : dictation.phase === 'listening'
                      ? t('chat.voice.listening')
                      : dictation.phase === 'processing'
                        ? t('chat.voice.processing')
                        : voiceActive
                          ? t('chat.voice.preparing')
                          : undefined,
                  onStart: dictation.start,
                  onStop: dictation.stop,
                  onCancel: dictation.cancel,
                }
              : undefined
          }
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
      backgroundColor: scheme === 'light' ? '#FCFBF8' : colors.background,
    },
    flex: {
      flex: 1,
    },
    navigation: {
      width: '100%',
      maxWidth: CHAT_CONTENT_WIDTH,
      alignSelf: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
    },
    headerBtn: {
      width: 44,
      height: 44,
      borderRadius: radius.full,
      backgroundColor: colors.surfaceContainerLow,
      alignItems: 'center',
      justifyContent: 'center',
    },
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
    focusAction: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      minHeight: 44,
      paddingHorizontal: SPACING.md,
      marginBottom: SPACING.lg,
      borderRadius: radius.full,
      backgroundColor: colors.primaryContainer,
    },
    focusNotice: { ...type.bodySm, color: colors.onSurfaceVariant, marginBottom: SPACING.md },
    focusLabel: { ...type.labelMd, color: colors.onPrimaryContainer },
    heroShell: { position: 'relative', width: '100%', marginBottom: SPACING.lg },
    heroCard: {
      alignItems: 'center',
      gap: SPACING.sm,
      paddingVertical: SPACING.xl,
      paddingHorizontal: SPACING.lg,
    },
    emptySuggestion: {
      width: '48%',
      flexGrow: 1,
      minHeight: 88,
      gap: SPACING.xs,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      ...elevation.soft,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
      borderColor: colors.outlineVariant,
      padding: SPACING.md,
    },
    compactSuggestion: { width: '100%' },
    suggestionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    suggestionIcon: {
      width: 28,
      height: 28,
      borderRadius: radius.full,
      backgroundColor: colors.primaryContainer,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardTitle: { ...type.labelLg, color: colors.onSurface, flexShrink: 1 },
    cardDescription: { ...type.bodySm, color: colors.onSurfaceVariant },
    listContent: {
      width: '100%',
      maxWidth: CHAT_CONTENT_WIDTH,
      alignSelf: 'center',
      padding: SPACING.lg,
      paddingBottom: SPACING.xl,
    },
    empty: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: SPACING.lg,
      width: '100%',
      maxWidth: CHAT_CONTENT_WIDTH,
      alignSelf: 'center',
    },
    emptyTitle: {
      ...type.brandDisplaySm,
      color: colors.onSurface,
      textAlign: 'center',
      marginBottom: SPACING.sm,
    },
    emptyText: {
      ...type.bodyMd,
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
    suggestions: {
      width: '100%',
      maxWidth: 480,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: SPACING.sm,
      marginBottom: SPACING.lg,
    },
  });
