import AsyncStorage from '@react-native-async-storage/async-storage';
import { CHAT_TTL_MS } from '../../types/chat';
import { CHAT_STORAGE_KEY, flushChatHistory, useChatStore } from '../useChatStore';
const proposal = {
  title: 'Demo',
  milestones: [1, 2, 3].map((n) => ({ id: `p${n}`, title: `Paso ${n}`, estimatedMinutes: 10 })),
};

beforeEach(async () => {
  await useChatStore.persist.rehydrate();
  useChatStore.getState().clear();
  useChatStore.getState().bindOwner(null);
});

test('historial conserva edición y operación con TTL de 48 h', async () => {
  const id = useChatStore.getState().startAssistantMessage();
  useChatStore.getState().setProposal(id, proposal, null);
  useChatStore.getState().finalizeAssistant(id);
  const plan = useChatStore.getState().messages[0].plan!;
  useChatStore.getState().updatePlan(id, {
    ...plan,
    edited: {
      title: '',
      milestones: proposal.milestones.map((step) => ({
        id: step.id,
        title: step.id === 'p1' ? '' : step.title,
        minutes: '',
      })),
    },
  });
  await flushChatHistory();
  await useChatStore.persist.rehydrate();
  expect(useChatStore.getState().messages[0].plan).toMatchObject({
    operationId: plan.operationId,
    edited: { title: '' },
  });
  useChatStore.setState((state) => ({
    messages: state.messages.map((message) => ({
      ...message,
      createdAt: Date.now() - CHAT_TTL_MS - 1,
    })),
  }));
  useChatStore.getState().pruneExpired();
  expect(useChatStore.getState().messages).toEqual([]);
});

test('cambio de cuenta invalida propuestas incluso al volver a dueño anterior', () => {
  const id = useChatStore.getState().startAssistantMessage();
  useChatStore.getState().setProposal(id, proposal, null);
  useChatStore.getState().bindOwner('nueva-cuenta');
  useChatStore.getState().bindOwner(null);
  expect(useChatStore.getState().messages[0].plan!.invalidated).toBe(true);
});

test('reinicio con streaming incompleto descarta propuesta y conserva texto para reintento', async () => {
  await flushChatHistory();
  await AsyncStorage.setItem(
    CHAT_STORAGE_KEY,
    JSON.stringify({
      state: {
        messages: [
          {
            id: 'a1',
            role: 'assistant',
            content: 'Texto recibido',
            createdAt: Date.now(),
            streaming: true,
            plan: { proposal },
          },
        ],
      },
      version: 0,
    }),
  );
  await useChatStore.persist.rehydrate();
  expect(useChatStore.getState().messages[0]).toMatchObject({
    content: 'Texto recibido',
    streaming: false,
    error: true,
  });
  expect(useChatStore.getState().messages[0].plan).toBeUndefined();
});
