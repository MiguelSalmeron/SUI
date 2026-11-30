import { isValidElement, type ComponentProps, type ReactElement } from 'react';
import type { ChatTurnActivity } from '../../components/ChatTurnActivity';
import { ChatPlanCard } from '../../components/ChatPlanCard';
import { hasActivePomodoroSession } from '@/features/pomodoro/public';
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('../../components/ChatPlanCard', () => ({ ChatPlanCard: jest.fn(() => null) }));
jest.mock('@/features/pomodoro/public', () => ({
  hasActivePomodoroSession: jest.fn(() => false),
  usePomodoroStore: { getState: () => ({ setFocusTarget: mockSetFocusTarget }) },
}));
const mockSetFocusTarget = jest.fn();
import { FlatList, StyleSheet } from 'react-native';
import { SuiAnimatedMark } from '@/shared/ui/SuiAnimatedMark';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { User } from 'firebase/auth';
import { AuthContext } from '@/features/auth/public';
import { ChatScreen, dayLabelForMessage } from '../ChatScreen';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import type { ChatFocusOffer, ChatMessage } from '../../types/chat';
import { ChatInput } from '../../components/ChatInput';
import { ChatMessage as ChatMessageComponent } from '../../components/ChatMessage';
import { streamChat } from '../../services/chatStream';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CHAT_DRAFT_KEY, saveChatDraft } from '../../services/chatDraft';
import { detectCrisis } from '../../services/crisisDetection';
import {
  PlanningCalendarContext,
  type CalendarRead,
  type PlanningCalendarState,
} from '@/shared/infrastructure/calendar/planningCalendar';

jest.mock('@/shared/theme/theme', () => ({
  SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  SCREEN_CONTENT_BOTTOM_PADDING: 24,
  SCREEN_MAX_CONTENT_WIDTH: 560,
  useAppTheme: () => mockTheme,
}));
const mockTheme = {
  ...jest.requireActual('@/shared/theme/appTheme').lightTheme,
  colors: {},
  type: { labelLg: {}, headlineMd: {}, bodyLg: {}, bodySm: {}, labelMd: {} },
};
const mockT = (key: string) => key;
jest.mock('@/shared/i18n/i18n', () => ({
  useI18n: () => ({ locale: 'es', t: mockT, formatDate: mockFormatDate }),
}));
const mockFormatDate = jest.fn((date: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es', options).format(date),
);
jest.mock('@/shared/ui/Ionicons', () => ({ Ionicons: () => null }));
jest.mock('@/shared/ui/SuiAnimatedMark', () => ({ SuiAnimatedMark: jest.fn(() => null) }));
jest.mock('@/shared/ui/SuiMist', () => ({ SuiMist: () => null }));
jest.mock('@/features/auth/public', () => ({
  AuthContext: require('react').createContext({ user: null }),
}));
jest.mock('@/shared/domain/productivity/public', () => ({
  localDateKey: (date = new Date()) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`,
  useProductivityStore: Object.assign(
    (selector: (state: object) => unknown) => selector(mockProductivity),
    {
      getState: () => mockProductivity,
    },
  ),
}));
const mockProductivity = {
  goals: [{ id: 'g1', completed: false, title: 'Proyecto', progress: 20 }],
  habits: [] as { title: string; completed: boolean; streak: number }[],
  streak: 0,
  localLoaded: true,
};
jest.mock('../../components/ChatMessage', () => ({ ChatMessage: jest.fn(() => null) }));
jest.mock('../../components/ChatInput', () => ({ ChatInput: jest.fn(() => null) }));
jest.mock('../../components/EmergencyOverlay', () => ({ EmergencyOverlay: () => null }));
jest.mock('@/shared/ui/ConfirmModal', () => ({ ConfirmModal: jest.fn(() => null) }));
jest.mock('../../components/SuiDock', () => ({
  ...jest.requireActual('../../components/SuiDock'),
  SuiDock: () => null,
}));
jest.mock('../../services/chatStream', () => ({ streamChat: jest.fn() }));
jest.mock('../../services/crisisDetection', () => ({ detectCrisis: jest.fn(() => false) }));
jest.mock('../../services/crisisConfig', () => ({
  DEFAULT_CRISIS_CONFIG: {},
  fetchCrisisConfig: jest.fn(async () => ({})),
}));
jest.mock('../../store/useChatStore', () => ({
  useChatStore: Object.assign((selector: (state: object) => unknown) => selector(mockChatState), {
    getState: () => mockChatState,
  }),
}));
const assistant = (content = '', streaming = true): ChatMessage => ({
  id: 'a1',
  role: 'assistant',
  content,
  streaming,
  createdAt: 0,
});
const openClearMenu = async (screen: Awaited<ReturnType<typeof render>>) => {
  await fireEvent.press(screen.getByRole('button', { name: 'chat.options' }));
  await fireEvent.press(screen.getByRole('button', { name: 'chat.clearTitle' }));
};

const mockChatState = {
  messages: [assistant()],
  streamingId: 'a1' as string | null,
  addUserMessage: jest.fn(),
  startAssistantMessage: jest.fn(),
  appendChunk: jest.fn(),
  finalizeAssistant: jest.fn(),
  markError: jest.fn(),
  removeMessage: jest.fn(),
  pruneExpired: jest.fn(),
  clear: jest.fn(),
  lastSentText: null as string | null,
};

describe('ChatScreen v2', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(0);
    mockChatState.messages = [];
    mockChatState.streamingId = null;
    mockChatState.lastSentText = null;
    mockProductivity.localLoaded = true;
    mockProductivity.habits = [];
    jest.clearAllMocks();
    jest.mocked(hasActivePomodoroSession).mockReturnValue(false);
    let sequence = 0;
    mockChatState.addUserMessage.mockImplementation((content: string) => {
      mockChatState.lastSentText = content;
      mockChatState.messages = [
        ...mockChatState.messages,
        { id: `u${++sequence}`, role: 'user', content, createdAt: 0 },
      ];
    });
    mockChatState.startAssistantMessage.mockImplementation(() => {
      const id = `a${++sequence}`;
      mockChatState.messages = [...mockChatState.messages, { ...assistant(), id }];
      mockChatState.streamingId = id;
      return id;
    });
    mockChatState.appendChunk.mockImplementation((id: string, delta: string) => {
      mockChatState.messages = mockChatState.messages.map((message) =>
        message.id === id ? { ...message, content: message.content + delta } : message,
      );
    });
    mockChatState.finalizeAssistant.mockImplementation((id: string, focus?: ChatFocusOffer) => {
      mockChatState.streamingId = null;
      mockChatState.messages = mockChatState.messages.map((message) =>
        message.id === id ? { ...message, streaming: false, focus } : message,
      );
    });
    mockChatState.markError.mockImplementation((id: string) => {
      mockChatState.streamingId = null;
      mockChatState.messages = mockChatState.messages.map((message) =>
        message.id === id ? { ...message, streaming: false, error: true } : message,
      );
    });
    mockChatState.removeMessage.mockImplementation((id: string) => {
      mockChatState.messages = mockChatState.messages.filter((message) => message.id !== id);
    });
    mockChatState.clear.mockImplementation(() => {
      mockChatState.messages = [];
      mockChatState.streamingId = null;
    });
    jest.mocked(detectCrisis).mockReturnValue(false);
    jest.mocked(streamChat).mockResolvedValue({ cancel: jest.fn() });
  });
  afterEach(() => jest.useRealTimers());

  it('carga draft contextual, enfoca input al entrar y terminar transición; nunca autoenvía', async () => {
    await AsyncStorage.setItem(CHAT_DRAFT_KEY, 'Quiero avanzar con mi proyecto, con calma.');
    mockChatState.messages = [];
    mockChatState.streamingId = null;
    let transition: ((event: { data: { closing: boolean } }) => void) | undefined;
    const unsubscribe = jest.fn();
    const navigation = {
      goBack: jest.fn(),
      setOptions: jest.fn(),
      addListener: jest.fn((_event, callback) => {
        transition = callback;
        return unsubscribe;
      }),
    };
    const focus = jest.fn();
    jest.mocked(ChatInput).mockImplementation((props) => {
      (props.inputRef as { current: unknown }).current = { focus };
      return <></>;
    });
    const screen = await render(
      <ChatScreen navigation={navigation} route={{ params: { focusInput: true } }} />,
    );
    await act(async () => jest.advanceTimersByTime(20));
    expect(jest.mocked(ChatInput).mock.calls.at(-1)![0].text).toBe(
      'Quiero avanzar con mi proyecto, con calma.',
    );
    expect(focus).toHaveBeenCalled();
    await act(async () => {
      transition?.({ data: { closing: false } });
      jest.advanceTimersByTime(20);
    });
    const focusCalls = focus.mock.calls.length;
    await act(async () => {
      transition?.({ data: { closing: true } });
      jest.advanceTimersByTime(20);
    });
    expect(focus).toHaveBeenCalledTimes(focusCalls);
    expect(mockChatState.addUserMessage).not.toHaveBeenCalled();
    expect(streamChat).not.toHaveBeenCalled();
    await screen.unmount();
    expect(unsubscribe).toHaveBeenCalled();
    jest.mocked(ChatInput).mockImplementation(() => <></>);
    await AsyncStorage.removeItem(CHAT_DRAFT_KEY);
  });

  it('limpiar pide confirmación; cancelar conserva historial y borrador', async () => {
    const navigation = { goBack: jest.fn(), setOptions: jest.fn() };
    const screen = await render(<ChatScreen navigation={navigation} />);
    const modal = () => jest.mocked(ConfirmModal).mock.calls.at(-1)![0];
    const input = () => jest.mocked(ChatInput).mock.calls.at(-1)![0];
    await act(async () => input().onChangeText('Mi borrador'));
    expect(modal().visible).toBe(false);
    await openClearMenu(screen);
    expect(modal().visible).toBe(true);
    expect(modal().title).toBe('chat.clearTitle');
    expect(modal().confirmLabel).toBe('chat.delete');
    expect(modal().destructive).toBe(true);
    expect(mockChatState.clear).not.toHaveBeenCalled();
    await act(async () => modal().onCancel());
    expect(modal().visible).toBe(false);
    expect(mockChatState.clear).not.toHaveBeenCalled();
    expect(input().text).toBe('Mi borrador');
    await screen.unmount();
    await AsyncStorage.removeItem(CHAT_DRAFT_KEY);
  });

  it('confirmar limpieza cancela stream y borra hilo sin borrar borrador', async () => {
    mockChatState.streamingId = null;
    const cancel = jest.fn();
    jest.mocked(streamChat).mockResolvedValue({ cancel });
    const navigation = { goBack: jest.fn(), setOptions: jest.fn() };
    const screen = await render(<ChatScreen navigation={navigation} />);
    const modal = () => jest.mocked(ConfirmModal).mock.calls.at(-1)![0];
    const input = () => jest.mocked(ChatInput).mock.calls.at(-1)![0];
    mockChatState.streamingId = 'a1';
    await act(async () => input().onSend('Hola'));
    await act(async () => input().onChangeText('Próximo mensaje'));
    await openClearMenu(screen);
    await act(async () => modal().onConfirm());
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(mockChatState.clear).toHaveBeenCalledTimes(1);
    expect(modal().visible).toBe(false);
    expect(input().text).toBe('Próximo mensaje');
    await screen.unmount();
    await AsyncStorage.removeItem(CHAT_DRAFT_KEY);
  });

  const input = () => jest.mocked(ChatInput).mock.calls.at(-1)![0];
  const message = () => jest.mocked(ChatMessageComponent).mock.calls.at(-1)![0];
  const progress = () => {
    const node = message().progress;
    if (!isValidElement<ComponentProps<typeof ChatTurnActivity>>(node)) {
      throw new Error('Falta actividad del turno');
    }
    return node.props;
  };
  const mascot = () =>
    (
      message().avatar as ReactElement<{
        presence: string;
        speakSignal: number;
        showName: boolean;
      }>
    ).props;
  const mount = async () => {
    const navigation = { goBack: jest.fn(), navigate: jest.fn() };
    const screen = await render(<ChatScreen navigation={navigation} />);
    const refresh = () => screen.rerender(<ChatScreen navigation={{ ...navigation }} />);
    const send = async (text = 'Hola') => {
      await act(async () => input().onSend(text));
      await refresh();
    };
    return { screen, navigation, refresh, send };
  };

  it('mascota en la respuesta habla sólo con texto recibido; primer chunk rápido sustituye espera', async () => {
    jest.mocked(streamChat).mockImplementation(async (_payload, callbacks) => {
      callbacks.onChunk('Hola');
      return { cancel: jest.fn() };
    });
    const { screen, send } = await mount();
    await act(async () => input().onChangeText('Hola'));
    await send();
    expect(message().message.content).toBe('Hola');
    expect(message().waitingText).toBeNull();
    expect(message().isActive).toBe(true);
    expect(mascot()).toMatchObject({
      presence: 'speaking',
      speakSignal: 1,
      label: null,
      showName: false,
    });
    await screen.unmount();
  });

  it('espera lenta usa ficha real, pasa a espera al abrir conexión; ningún timer rota labels', async () => {
    let resolve!: (controller: { cancel: () => void }) => void;
    jest.mocked(streamChat).mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { screen, send, refresh } = await mount();
    await send();
    expect(mascot().presence).toBe('reading');
    expect(mascot().speakSignal).toBe(0);
    expect(message().waitingText).toBe('chat.activity.goals');
    const payload = jest.mocked(streamChat).mock.calls.at(-1)![0];
    expect(payload[0].content).toContain('Proyecto (20%)');
    await act(async () => jest.advanceTimersByTime(5000));
    expect(message().waitingText).toBe('chat.activity.goals');
    await act(async () => resolve({ cancel: jest.fn() }));
    expect(message().waitingText).toBe('chat.activity.waiting');
    expect(mascot().presence).toBe('thinking');
    await act(async () => jest.mocked(streamChat).mock.calls.at(-1)![1].onChunk('Paso'));
    await refresh();
    expect(message().waitingText).toBeNull();
    await screen.unmount();
  });

  it('consulta la agenda por envío y solo adjunta bloques libres al mensaje autorizado', async () => {
    jest.setSystemTime(new Date(2026, 10, 29, 8));
    const readForChat = jest.fn(async (): Promise<CalendarRead> => ({
      kind: 'read',
      events: [
        {
          id: 'id-privado',
          calendarId: 'primary',
          date: '2026-11-29',
          title: 'Título privado',
          location: 'Lugar privado',
          startAt: '2026-11-29T09:00:00',
          endAt: '2026-11-29T10:00:00',
          allDay: false,
          type: 'event',
          source: 'google',
        },
      ],
    }));
    const calendar: PlanningCalendarState = {
      data: [],
      lastSyncedAt: null,
      status: 'connected',
      connected: true,
      sync: jest.fn(),
      readForChat,
    };
    const screen = await render(
      <PlanningCalendarContext.Provider value={calendar}>
        <ChatScreen navigation={{ goBack: jest.fn() }} />
      </PlanningCalendarContext.Provider>,
    );
    expect(readForChat).not.toHaveBeenCalled();
    await act(async () => {
      input().calendar?.onPress();
    });
    expect(input().calendar?.enabled).toBe(true);
    expect(readForChat).not.toHaveBeenCalled();
    await act(async () => input().onSend('¿Cuándo trabajo en mi meta?'));
    expect(readForChat).toHaveBeenCalledTimes(1);
    const [payload, callbacks, , , context] = jest.mocked(streamChat).mock.calls[0];
    const localIso = (day: number, hour: number) => new Date(2026, 10, day, hour).toISOString();
    expect(context?.windows).toEqual([
      { start: localIso(29, 8), end: localIso(29, 9) },
      { start: localIso(29, 10), end: localIso(30, 0) },
    ]);
    expect(JSON.stringify({ payload, context })).not.toMatch(
      /Título privado|Lugar privado|id-privado/,
    );
    expect(input().calendar?.enabled).toBe(false);
    await act(async () => {
      callbacks.onReasoning?.('Revisé tu disponibilidad.', 0);
    });
    expect(progress().activity.summary).toEqual({ 0: 'Revisé tu disponibilidad.' });
    expect(message().message.content).toBe('');
    await act(async () => callbacks.onIncomplete?.());
    expect(message().incomplete).toBe(true);
    await screen.unmount();
  });

  it('consulta por intención y espera confirmación para crear un evento', async () => {
    jest.setSystemTime(new Date(2026, 10, 29, 8));
    const readForChat = jest.fn(async (): Promise<CalendarRead> => ({ kind: 'read', events: [] }));
    const writeForChat = jest.fn(async () => 'saved' as const);
    const user = { uid: 'fixture', isAnonymous: false } as User;
    const screen = await render(
      <AuthContext.Provider value={{ user, loading: false }}>
        <PlanningCalendarContext.Provider
          value={{
            connected: true,
            status: 'connected',
            data: [],
            lastSyncedAt: null,
            sync: jest.fn(),
            readForChat,
            writeForChat,
          }}
        >
          <ChatScreen navigation={{ goBack: jest.fn() }} />
        </PlanningCalendarContext.Provider>
      </AuthContext.Provider>,
    );
    await act(async () => input().onSend('Creá un evento mañana para escribir'));
    expect(readForChat).toHaveBeenCalledTimes(1);
    const [, handlers, , , context] = jest.mocked(streamChat).mock.calls[0];
    expect(context).toMatchObject({
      purpose: 'create',
      start: new Date(2026, 10, 30).toISOString(),
    });
    await act(async () => {
      handlers.onCalendarProposal?.({
        title: 'Escribir',
        start: new Date(2026, 10, 30, 9).toISOString(),
        end: new Date(2026, 10, 30, 10).toISOString(),
      });
      handlers.onDone();
    });
    expect(writeForChat).not.toHaveBeenCalled();
    const { activity, onConfirmChange } = progress();
    expect(activity.change?.state).toBe('pending');
    await act(async () => {
      onConfirmChange(activity.change!);
      onConfirmChange(activity.change!);
    });
    expect(writeForChat).toHaveBeenCalledTimes(1);
    expect(progress().activity.change?.state).toBe('saved');
    await screen.unmount();
  });

  it('una consulta fallida deja decidir antes de enviar a Sui', async () => {
    const calendar: PlanningCalendarState = {
      data: [],
      lastSyncedAt: null,
      status: 'connected',
      connected: true,
      sync: jest.fn(),
      readForChat: jest.fn(async (): Promise<CalendarRead> => ({ kind: 'reauth' })),
    };
    const screen = await render(
      <PlanningCalendarContext.Provider value={calendar}>
        <ChatScreen navigation={{ goBack: jest.fn() }} />
      </PlanningCalendarContext.Provider>,
    );
    await act(async () => input().calendar?.onPress());
    await act(async () => input().onSend('¿Qué hago hoy?'));
    expect(streamChat).not.toHaveBeenCalled();
    expect(progress().activity.calendar).toBe('reauth');
    await act(async () => progress().onSkipCalendar());
    const [payload] = jest.mocked(streamChat).mock.calls[0];
    expect(payload[0].content).not.toContain('Disponibilidad de hoy');
    expect(payload.at(-1)?.content).toBe('¿Qué hago hoy?');
    await screen.unmount();
  });

  it('retoma el objetivo tipado tras finalizar y abre una sesión lista para iniciar', async () => {
    const focus: ChatFocusOffer = { target: { kind: 'goal', goalId: 'g1' }, minutes: 20 };
    await saveChatDraft('Quiero dedicarle veinte minutos.', focus);
    const { screen, navigation, send, refresh } = await mount();

    await send('Quiero dedicarle veinte minutos.');
    expect(screen.queryByText('chat.openFocus')).toBeNull();
    const { onChunk, onDone } = jest.mocked(streamChat).mock.calls.at(-1)![1];
    await act(async () => {
      onChunk('Empezá por una sola tarea.');
      onDone();
    });
    await refresh();
    await fireEvent.press(screen.getByText('chat.openFocus'));
    expect(mockSetFocusTarget).toHaveBeenCalledWith(focus.target, 20);
    expect(navigation.navigate).toHaveBeenCalledWith('Pomodoro', {
      target: focus.target,
      sessionMinutes: 20,
    });
    await screen.unmount();
  });

  it('sin hidratación no incluye metas ni hábitos; label corresponde al payload vacío de contexto', async () => {
    mockProductivity.localLoaded = false;
    jest.mocked(streamChat).mockImplementation(() => new Promise(() => undefined));
    const { screen, send } = await mount();
    await send();
    expect(message().waitingText).toBe('chat.activity.waiting');
    expect(jest.mocked(streamChat).mock.calls.at(-1)![0][0].content).not.toContain('Proyecto');
    await screen.unmount();
  });

  it.each(['', 'Texto parcial'])(
    'stop con contenido %j conserva texto; controller tardío y callbacks A no alteran B',
    async (content) => {
      let resolveA!: (controller: { cancel: () => void }) => void;
      const cancelA = jest.fn();
      const cancelB = jest.fn();
      jest
        .mocked(streamChat)
        .mockImplementationOnce(
          () =>
            new Promise((done) => {
              resolveA = done;
            }),
        )
        .mockResolvedValueOnce({ cancel: cancelB });
      const { screen, send, refresh } = await mount();
      await send('A');
      const callbacksA = jest.mocked(streamChat).mock.calls[0][1];
      if (content) {
        await act(async () => callbacksA.onChunk(content));
        await refresh();
      }
      await act(async () => input().onStop());
      await refresh();
      expect(mockChatState.messages.at(-1)?.content).toBe(content);
      expect(mockChatState.messages.at(-1)?.streaming).toBe(false);
      await send('B');
      const idB = mockChatState.streamingId;
      const before = JSON.stringify(mockChatState.messages);
      await act(async () => {
        callbacksA.onChunk('obsoleto');
        callbacksA.onDone();
        callbacksA.onError('error');
        resolveA({ cancel: cancelA });
      });
      await refresh();
      expect(cancelA).toHaveBeenCalledTimes(1);
      expect(cancelB).not.toHaveBeenCalled();
      expect(mockChatState.streamingId).toBe(idB);
      expect(JSON.stringify(mockChatState.messages)).toBe(before);
      await screen.unmount();
      expect(cancelB).toHaveBeenCalledTimes(1);
    },
  );

  it('error conserva parcial; retry reemplaza respuesta sin duplicar mensaje usuario', async () => {
    const { screen, send, refresh } = await mount();
    await send();
    const callbacks = jest.mocked(streamChat).mock.calls.at(-1)![1];
    await act(async () => {
      callbacks.onChunk('Parcial');
      callbacks.onError('falló');
    });
    await refresh();
    expect(message().message.error).toBe(true);
    expect(message().message.content).toBe('Parcial');
    const failedId = message().message.id;
    await act(async () => message().onRetry?.());
    await refresh();
    expect(mockChatState.messages.filter((item) => item.role === 'user')).toHaveLength(1);
    expect(mockChatState.messages.some((item) => item.id === failedId)).toBe(false);
    expect(input().busy).toBe(true);
    await act(async () => jest.mocked(streamChat).mock.calls.at(-1)![1].onDone());
    await refresh();
    expect(input().busy).toBe(false);
    await screen.unmount();
  });

  it('salir cancela request; callbacks posteriores no cambian historial', async () => {
    const cancel = jest.fn();
    jest.mocked(streamChat).mockResolvedValue({ cancel });
    const { screen, send } = await mount();
    await send();
    const callbacks = jest.mocked(streamChat).mock.calls.at(-1)![1];
    await screen.unmount();
    const before = JSON.stringify(mockChatState.messages);
    callbacks.onChunk('obsoleto');
    callbacks.onDone();
    callbacks.onError('error');
    expect(JSON.stringify(mockChatState.messages)).toBe(before);
    expect(mockChatState.streamingId).toBeNull();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('cuatro acciones rellenan y enfocan solo en el chat vacío', async () => {
    const focus = jest.fn();
    jest.mocked(ChatInput).mockImplementation((props) => {
      (props.inputRef as { current: unknown }).current = { focus };
      return <></>;
    });
    const { screen, send, refresh } = await mount();
    for (const key of ['plan', 'now', 'goals', 'habit']) {
      await fireEvent.press(screen.getByText(`chat.quick.${key}`));
      await act(async () => jest.advanceTimersByTime(20));
      expect(input().text).toBe(`chat.quick.${key}Prompt`);
    }
    expect(focus).toHaveBeenCalledTimes(4);
    expect(streamChat).not.toHaveBeenCalled();
    await send();
    expect(screen.queryByText('chat.quick.plan')).toBeNull();
    await act(async () => jest.mocked(streamChat).mock.calls.at(-1)![1].onDone());
    await refresh();
    expect(screen.queryByTestId('chat-empty-suggestion')).toBeNull();
    await act(async () => input().onChangeText('Escribiendo'));
    expect(screen.queryByText('chat.quick.plan')).toBeNull();
    await screen.unmount();
    jest.mocked(ChatInput).mockImplementation(() => <></>);
  });

  it.each([false, true])(
    'portada con propuestas %s conserva cuatro tarjetas; borrador sin autoenvío',
    async (enabled) => {
      const previous = PRODUCT_CONFIG.chatPlanProposalsEnabled;
      Object.assign(PRODUCT_CONFIG, { chatPlanProposalsEnabled: enabled });
      try {
        const { screen } = await mount();
        expect(screen.getAllByTestId('chat-empty-suggestion')).toHaveLength(4);
        expect(screen.getAllByTestId('chat-empty-mascot')).toHaveLength(1);
        expect(ChatMessageComponent).not.toHaveBeenCalled();
        const labels = enabled
          ? ['chat.plan.idea', 'chat.plan.split', 'chat.quick.now', 'chat.quick.habit']
          : ['chat.quick.plan', 'chat.quick.now', 'chat.quick.goals', 'chat.quick.habit'];
        const descriptions = enabled
          ? ['idea', 'split', 'now', 'habit']
          : ['plan', 'now', 'goals', 'habit'];
        const cards = screen.getAllByTestId('chat-empty-suggestion');
        for (const [index, label] of labels.entries()) {
          expect(cards[index].props.accessibilityLabel).toBe(
            `${label}. chat.quick.${descriptions[index]}Desc`,
          );
          await fireEvent.press(screen.getByText(label));
          if (label === 'chat.plan.idea') {
            expect(input().text).toBe('');
            expect(input().goalMode).toBe(true);
          } else {
            expect(input().text).toBe(`${label}Prompt`);
            expect(input().goalMode).toBe(false);
          }
        }
        expect(streamChat).not.toHaveBeenCalled();
        await screen.unmount();
        await AsyncStorage.removeItem(CHAT_DRAFT_KEY);
      } finally {
        Object.assign(PRODUCT_CONFIG, { chatPlanProposalsEnabled: previous });
      }
    },
  );

  it('separadores locales agrupan días; fechas inválidas no crean separador', async () => {
    const now = new Date(2026, 9, 22, 0, 15);
    expect(
      dayLabelForMessage(new Date(2026, 9, 22, 0, 1).getTime(), now, mockT, mockFormatDate),
    ).toBe('chat.day.today');
    expect(
      dayLabelForMessage(new Date(2026, 9, 21, 23, 59).getTime(), now, mockT, mockFormatDate),
    ).toBe('chat.day.yesterday');
    const older = new Date(2026, 8, 30, 23, 59);
    expect(dayLabelForMessage(older.getTime(), now, mockT, mockFormatDate)).toBeTruthy();
    expect(mockFormatDate).toHaveBeenCalledWith(older, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    for (const invalid of [0, -1, NaN, Infinity, 9e15])
      expect(dayLabelForMessage(invalid, now, mockT, mockFormatDate)).toBeNull();
    mockChatState.messages = [0, 0, 1, 1].map((day, index) => ({
      id: `day-${index}`,
      role: 'user',
      content: 'Texto',
      createdAt: new Date(2026, 9, 21 + day, 12).getTime(),
    }));
    const { screen } = await mount();
    expect(screen.getAllByTestId('chat-day-separator')).toHaveLength(2);
    await screen.unmount();
  });

  it.each([320, 340, 375])('portada a %s dp adapta columnas sin truncar títulos', async (width) => {
    const dimensions = jest
      .spyOn(require('react-native'), 'useWindowDimensions')
      .mockReturnValue({ width, height: 800, scale: 1, fontScale: 1.3 });
    try {
      const { screen } = await mount();
      for (const card of screen.getAllByTestId('chat-empty-suggestion')) {
        expect(StyleSheet.flatten(card.props.style).width).toBe(width <= 340 ? '100%' : '48%');
      }
      expect(screen.getByText('chat.hello').props.numberOfLines).toBeUndefined();
      await screen.unmount();
    } finally {
      dimensions.mockRestore();
    }
  });

  it.each([31, 32, 33])(
    'arrastre evalúa distancia %s dp desde comienzo; enviar y limpiar restauran seguimiento',
    async (distance) => {
      const { screen, send, refresh } = await mount();
      await send();
      const list = () => screen.getByTestId('chat-messages').props;
      await act(async () =>
        list().onScrollBeginDrag({
          nativeEvent: {
            contentSize: { height: 1000 },
            layoutMeasurement: { height: 400 },
            contentOffset: { y: 600 - distance },
          },
        }),
      );
      expect(!!screen.queryByTestId('chat-jump-to-end')).toBe(distance > 32);
      await act(async () => jest.mocked(streamChat).mock.calls.at(-1)![1].onDone());
      await refresh();
      await send('Otro avance');
      expect(screen.queryByTestId('chat-jump-to-end')).toBeNull();
      await act(async () =>
        list().onScrollBeginDrag({
          nativeEvent: {
            contentSize: { height: 1000 },
            layoutMeasurement: { height: 400 },
            contentOffset: { y: 0 },
          },
        }),
      );
      expect(screen.getByTestId('chat-jump-to-end')).toBeTruthy();
      await openClearMenu(screen);
      await act(async () => jest.mocked(ConfirmModal).mock.calls.at(-1)![0].onConfirm());
      expect(screen.queryByTestId('chat-jump-to-end')).toBeNull();
      await screen.unmount();
    },
  );

  it('crisis conserva borrador y no abre request', async () => {
    const { screen } = await mount();
    await act(async () => input().onChangeText('Texto sensible'));
    jest.mocked(detectCrisis).mockReturnValue(true);
    await act(async () => input().onSend('Texto sensible'));
    expect(input().text).toBe('Texto sensible');
    expect(jest.mocked(SuiAnimatedMark).mock.calls.at(-1)![0].pose).toBe('concern');
    expect(streamChat).not.toHaveBeenCalled();
    expect(mockChatState.addUserMessage).not.toHaveBeenCalled();
    await screen.unmount();
  });

  it('autoscroll respeta lectura arriba, vuelve al fondo sólo al regresar o enviar', async () => {
    const scroll = jest
      .spyOn(FlatList.prototype, 'scrollToEnd')
      .mockImplementation(() => undefined);
    const { screen, send, refresh } = await mount();
    await send();
    await act(async () => jest.advanceTimersByTime(20));
    scroll.mockClear();
    const list = () => screen.getByTestId('chat-messages').props;
    const event = (y: number) => ({
      nativeEvent: {
        contentSize: { height: 1000 },
        layoutMeasurement: { height: 400 },
        contentOffset: { y },
      },
    });
    await act(async () => {
      list().onScrollBeginDrag(event(100));
      list().onScroll(event(100));
      list().onScrollEndDrag(event(100));
    });
    await act(async () => jest.mocked(streamChat).mock.calls.at(-1)![1].onChunk('Hola'));
    await refresh();
    await act(async () => {
      list().onContentSizeChange();
      jest.advanceTimersByTime(20);
    });
    expect(scroll).not.toHaveBeenCalled();
    expect(screen.getByTestId('chat-jump-to-end')).toBeTruthy();
    await act(async () => jest.mocked(streamChat).mock.calls.at(-1)![1].onDone());
    await refresh();
    expect(screen.getByTestId('chat-jump-to-end')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('chat-jump-to-end'));
    await act(async () => jest.advanceTimersByTime(20));
    expect(scroll).toHaveBeenCalledWith({ animated: false });
    expect(screen.queryByTestId('chat-jump-to-end')).toBeNull();
    scroll.mockClear();
    await act(async () => {
      list().onScrollBeginDrag(event(100));
      list().onScroll(event(600));
      list().onScrollEndDrag(event(100));
      list().onContentSizeChange();
      jest.advanceTimersByTime(20);
    });
    expect(scroll).toHaveBeenCalledWith({ animated: false });
    await screen.unmount();
    scroll.mockRestore();
  });
});

it('enfoque recibe IDs guardados y minutos contextuales; meta abre destino exacto', async () => {
  const proposal = {
    title: 'Demo',
    milestones: [1, 2, 3].map((n) => ({ id: `p${n}`, title: `Paso ${n}`, estimatedMinutes: 10 })),
  };
  mockChatState.messages = [
    {
      id: 'guardado',
      role: 'assistant',
      content: 'Plan',
      createdAt: Date.now(),
      plan: {
        proposal,
        owner: null,
        operationId: 'op',
        selectedIds: ['p1'],
        destination: { kind: 'new', deadline: '2099-12-01' },
        saved: { goalId: 'g-real', milestoneIds: ['m-real'], title: 'Demo', firstStepMinutes: 12 },
      },
    },
  ];
  mockChatState.streamingId = null;
  const navigation = { goBack: jest.fn(), setOptions: jest.fn(), navigate: jest.fn() };
  await render(<ChatScreen navigation={navigation} />);
  const props = jest.mocked(ChatPlanCard).mock.calls.at(-1)![0];
  await act(async () => props.onFocus(mockChatState.messages[0].plan!.saved!));
  expect(navigation.navigate).toHaveBeenCalledWith('Pomodoro', {
    target: { kind: 'milestone', goalId: 'g-real', milestoneId: 'm-real' },
    sessionMinutes: 12,
  });
  await act(async () => props.onViewGoal('g-real'));
  expect(navigation.navigate).toHaveBeenCalledWith('Home', {
    screen: 'Goals',
    params: { viewId: 'g-real' },
  });
});

it('sesión activa o pausada requiere elegir volver; no recibe nuevo objetivo', async () => {
  const proposal = {
    title: 'Demo',
    milestones: [1, 2, 3].map((n) => ({ id: `p${n}`, title: `Paso ${n}`, estimatedMinutes: 10 })),
  };
  const result = {
    goalId: 'g-real',
    milestoneIds: ['m-real'],
    title: 'Demo',
    firstStepMinutes: 12,
  };
  mockChatState.messages = [
    {
      id: 'guardado',
      role: 'assistant',
      content: 'Plan',
      createdAt: Date.now(),
      plan: {
        proposal,
        owner: null,
        operationId: 'op',
        selectedIds: ['p1'],
        destination: { kind: 'new', deadline: '2099-12-01' },
        saved: result,
      },
    },
  ];
  mockChatState.streamingId = null;
  jest.mocked(hasActivePomodoroSession).mockReturnValue(true);
  const navigation = { goBack: jest.fn(), setOptions: jest.fn(), navigate: jest.fn() };
  await render(<ChatScreen navigation={navigation} />);
  await act(async () => jest.mocked(ChatPlanCard).mock.calls.at(-1)![0].onFocus(result));
  expect(navigation.navigate).not.toHaveBeenCalled();
  const resume = jest
    .mocked(ConfirmModal)
    .mock.calls.slice()
    .reverse()
    .find(([props]) => props.visible && props.title === 'chat.plan.resumeTitle')![0];
  await act(async () => resume.onConfirm());
  expect(navigation.navigate).toHaveBeenCalledWith('Pomodoro');
});
