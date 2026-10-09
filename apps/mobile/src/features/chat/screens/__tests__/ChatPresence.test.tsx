import { FlatList } from 'react-native';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ChatScreen } from '../ChatScreen';
import type { ChatMessage } from '../../types/chat';
import { ChatInput } from '../../components/ChatInput';
import { ChatMessage as ChatMessageComponent } from '../../components/ChatMessage';
import { streamChat } from '../../services/chatStream';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CHAT_DRAFT_KEY } from '../../services/chatDraft';
import { detectCrisis } from '../../services/crisisDetection';

jest.mock('@/shared/theme/theme', () => ({
  SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  SCREEN_CONTENT_BOTTOM_PADDING: 24,
  SCREEN_MAX_CONTENT_WIDTH: 560,
  useAppTheme: () => mockTheme,
}));
const mockTheme = {
  colors: {},
  type: { labelLg: {}, headlineMd: {}, bodyLg: {}, bodySm: {}, labelMd: {} },
};
const mockT = (key: string) => key;
jest.mock('@/shared/i18n/i18n', () => ({ useI18n: () => ({ locale: 'es', t: mockT }) }));
jest.mock('@/features/auth/public', () => ({
  AuthContext: require('react').createContext({ user: null }),
}));
jest.mock('@/shared/domain/productivity/public', () => ({
  useProductivityStore: (selector: (state: object) => unknown) => selector(mockProductivity),
}));
const mockProductivity = {
  goals: [{ completed: false, title: 'Proyecto', progress: 20 }],
  habits: [] as { title: string; completed: boolean; streak: number }[],
  streak: 0,
  localLoaded: true,
};
jest.mock('../../components/ChatMessage', () => ({ ChatMessage: jest.fn(() => null) }));
jest.mock('../../components/ChatInput', () => ({ ChatInput: jest.fn(() => null) }));
jest.mock('../../components/EmergencyOverlay', () => ({ EmergencyOverlay: () => null }));
jest.mock('@/shared/ui/ConfirmModal', () => ({ ConfirmModal: jest.fn(() => null) }));
jest.mock('../../components/SuiDock', () => ({ SuiDock: () => null }));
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
    let sequence = 0;
    mockChatState.addUserMessage.mockImplementation((content: string) => {
      mockChatState.lastSentText = content;
      mockChatState.messages.push({ id: `u${++sequence}`, role: 'user', content, createdAt: 0 });
    });
    mockChatState.startAssistantMessage.mockImplementation(() => {
      const id = `a${++sequence}`;
      mockChatState.messages.push({ ...assistant(), id });
      mockChatState.streamingId = id;
      return id;
    });
    mockChatState.appendChunk.mockImplementation((id: string, delta: string) => {
      mockChatState.messages = mockChatState.messages.map((message) =>
        message.id === id ? { ...message, content: message.content + delta } : message,
      );
    });
    mockChatState.finalizeAssistant.mockImplementation((id: string) => {
      mockChatState.streamingId = null;
      mockChatState.messages = mockChatState.messages.map((message) =>
        message.id === id ? { ...message, streaming: false } : message,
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
    await act(async () =>
      navigation.setOptions.mock.calls.at(-1)![0].headerRight().props.onPress(),
    );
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
    await act(async () =>
      navigation.setOptions.mock.calls.at(-1)![0].headerRight().props.onPress(),
    );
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
  const mount = async () => {
    const navigation = { goBack: jest.fn(), setOptions: jest.fn() };
    const screen = await render(<ChatScreen navigation={navigation} />);
    const refresh = () => screen.rerender(<ChatScreen navigation={navigation} />);
    const send = async (text = 'Hola') => {
      await act(async () => input().onSend(text));
      await refresh();
    };
    return { screen, navigation, refresh, send };
  };

  it('header estático conserva retorno y limpiar; primer chunk rápido sustituye espera', async () => {
    jest.mocked(streamChat).mockImplementation(async (_payload, callbacks) => {
      callbacks.onChunk('Hola');
      return { cancel: jest.fn() };
    });
    const { screen, navigation, send } = await mount();
    await send();
    expect(message().message.content).toBe('Hola');
    expect(message().waitingText).toBeNull();
    expect(message().isActive).toBe(true);
    expect(navigation.setOptions.mock.calls.some(([options]) => options.headerLeft)).toBe(false);
    expect(navigation.setOptions.mock.calls.at(-1)![0].headerTitle().props).toEqual({
      presence: 'resting',
      speakSignal: 0,
      label: null,
      animated: false,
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
    expect(message().waitingText).toBe('chat.activity.goals');
    const payload = jest.mocked(streamChat).mock.calls.at(-1)![0];
    expect(payload[0].content).toContain('Proyecto (20%)');
    await act(async () => jest.advanceTimersByTime(5000));
    expect(message().waitingText).toBe('chat.activity.goals');
    await act(async () => resolve({ cancel: jest.fn() }));
    expect(message().waitingText).toBe('chat.activity.waiting');
    await act(async () => jest.mocked(streamChat).mock.calls.at(-1)![1].onChunk('Paso'));
    await refresh();
    expect(message().waitingText).toBeNull();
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

  it('cuatro quick actions rellenan y enfocan, nunca envían; visibles también idle', async () => {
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
    expect(screen.getByText('chat.quick.plan')).toBeTruthy();
    await screen.unmount();
    jest.mocked(ChatInput).mockImplementation(() => <></>);
  });

  it('crisis conserva borrador y no abre request', async () => {
    const { screen } = await mount();
    await act(async () => input().onChangeText('Texto sensible'));
    jest.mocked(detectCrisis).mockReturnValue(true);
    await act(async () => input().onSend('Texto sensible'));
    expect(input().text).toBe('Texto sensible');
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
