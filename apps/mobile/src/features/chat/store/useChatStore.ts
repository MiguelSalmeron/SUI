import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isEstimatedMinutes, parseChatPlan, type ChatPlanProposal } from '@sui/contracts';
import { runStorageTask } from '@/shared/infrastructure/storage/storageTasks';
import { ChatMessage, CHAT_TTL_MS, type ChatPlanDraft, type ChatFocusOffer } from '../types/chat';

import { isChatFocusOffer } from '../services/chatDraft';

export const CHAT_STORAGE_KEY = 'sui-chat-v1';

const newId = (): string => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

/** Descarta mensajes con más de 48h (privacidad / auto-limpieza). */
const prune = (messages: ChatMessage[]): ChatMessage[] => {
  const cutoff = Date.now() - CHAT_TTL_MS;
  return messages.filter((m) => m.createdAt >= cutoff);
};

const restorePlan = (value: unknown): ChatPlanDraft | undefined => {
  if (!value || typeof value !== 'object') return undefined;
  const plan = value as ChatPlanDraft;
  const proposal = parseChatPlan(plan.proposal);
  if (
    !proposal ||
    typeof plan.operationId !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(plan.operationId) ||
    (plan.owner !== null && typeof plan.owner !== 'string') ||
    !plan.destination ||
    (plan.destination.kind !== 'new' && plan.destination.kind !== 'existing') ||
    (plan.destination.kind === 'new'
      ? typeof plan.destination.deadline !== 'string'
      : typeof plan.destination.goalId !== 'string') ||
    !Array.isArray(plan.selectedIds) ||
    !plan.selectedIds.every((id) => proposal.milestones.some((step) => step.id === id))
  )
    return undefined;
  if (
    plan.edited &&
    (typeof plan.edited.title !== 'string' ||
      !Array.isArray(plan.edited.milestones) ||
      plan.edited.milestones.length !== proposal.milestones.length ||
      new Set(plan.edited.milestones.map((step) => step?.id)).size !== proposal.milestones.length ||
      !plan.edited.milestones.every(
        (step) =>
          step &&
          proposal.milestones.some((original) => original.id === step.id) &&
          typeof step.title === 'string' &&
          typeof step.minutes === 'string',
      ))
  )
    return undefined;
  if (
    plan.confirmed &&
    (!parseChatPlan(plan.confirmed.proposal, 1) ||
      plan.confirmed.owner !== plan.owner ||
      plan.confirmed.operationId !== plan.operationId ||
      JSON.stringify(plan.confirmed.destination) !== JSON.stringify(plan.destination))
  )
    return undefined;
  if (
    plan.saved &&
    (typeof plan.saved.goalId !== 'string' ||
      typeof plan.saved.title !== 'string' ||
      !isEstimatedMinutes(plan.saved.firstStepMinutes) ||
      !Array.isArray(plan.saved.milestoneIds) ||
      plan.saved.milestoneIds.length < 1 ||
      plan.saved.milestoneIds.length > 5 ||
      !plan.saved.milestoneIds.every((id) => typeof id === 'string'))
  )
    return undefined;
  return { ...plan, proposal };
};

interface ChatState {
  owner: string | null | undefined;
  bindOwner: (owner: string | null) => void;
  setProposal: (id: string, proposal: ChatPlanProposal, owner: string | null) => void;
  updatePlan: (id: string, plan: ChatPlanDraft) => void;
  hydrated: boolean;
  messages: ChatMessage[];
  /** id del mensaje del asistente que está recibiendo chunks, o null. */
  streamingId: string | null;
  /**
   * Último texto que sí pasó la crisis y se envió. Vive sólo en memoria:
   * sirve para reintentar sin duplicar tu mensaje. No se persiste en
   * `sui-chat-v1` para no guardar nada extra en el dispositivo.
   */
  lastSentText: string | null;

  // Lectura
  setHydrated: (value: boolean) => void;
  pruneExpired: () => void;

  // Escritura
  addUserMessage: (content: string) => string;
  startAssistantMessage: () => string;
  appendChunk: (id: string, chunk: string) => void;
  finalizeAssistant: (id: string, focus?: ChatFocusOffer) => void;
  markError: (id: string) => void;
  /** Saca un mensaje del hilo (se usa al reintentar: se borra la respuesta fallida). */
  removeMessage: (id: string) => void;
  clear: () => void;
}

export const useChatStore = create<ChatState>()(
  persist(
    (set) => ({
      owner: undefined,
      bindOwner: (owner) =>
        set((state) => ({
          owner,
          messages: state.messages.map((message) =>
            message.plan && message.plan.owner !== owner
              ? { ...message, plan: { ...message.plan, invalidated: true } }
              : message,
          ),
        })),
      setProposal: (id, value, owner) => {
        const proposal = parseChatPlan(value);
        if (!proposal) return;
        set((state) => ({
          messages: state.messages.map((message) =>
            message.id === id
              ? {
                  ...message,
                  plan: {
                    proposal,
                    owner,
                    operationId: newId(),
                    selectedIds: proposal.milestones.map((step) => step.id),
                    destination: { kind: 'new', deadline: proposal.deadline ?? '' },
                  },
                }
              : message,
          ),
        }));
      },
      updatePlan: (id, plan) =>
        set((state) => ({
          messages: state.messages.map((message) =>
            message.id === id && !message.plan?.invalidated ? { ...message, plan } : message,
          ),
        })),
      hydrated: false,
      messages: [],
      streamingId: null,
      lastSentText: null,

      setHydrated: (value) => set({ hydrated: value }),

      pruneExpired: () => set((s) => ({ messages: prune(s.messages) })),

      addUserMessage: (content) => {
        const msg: ChatMessage = {
          id: newId(),
          role: 'user',
          content: content.trim(),
          createdAt: Date.now(),
        };
        // Acá se guarda el último texto aceptado: ya pasó la crisis en la
        // pantalla, así que reintentar lo puede reusar sin pedirlo de nuevo.
        set((s) => ({ messages: [...prune(s.messages), msg], lastSentText: msg.content }));
        return msg.id;
      },

      startAssistantMessage: () => {
        const msg: ChatMessage = {
          id: newId(),
          role: 'assistant',
          content: '',
          createdAt: Date.now(),
          streaming: true,
        };
        set((s) => ({ messages: [...s.messages, msg], streamingId: msg.id }));
        return msg.id;
      },

      appendChunk: (id, chunk) =>
        set((s) => ({
          messages: s.messages.map((m) => (m.id === id ? { ...m, content: m.content + chunk } : m)),
        })),

      finalizeAssistant: (id, focus) =>
        set((s) => ({
          streamingId: null,
          messages: s.messages.map((m) =>
            m.id === id
              ? { ...m, streaming: false, focus: m.content.trim() ? focus : undefined }
              : m,
          ),
        })),

      markError: (id) =>
        set((s) => ({
          streamingId: null,
          messages: s.messages.map((m) =>
            m.id === id ? { ...m, streaming: false, error: true } : m,
          ),
        })),

      removeMessage: (id) =>
        set((s) => ({
          messages: s.messages.filter((m) => m.id !== id),
          streamingId: s.streamingId === id ? null : s.streamingId,
        })),

      clear: () => set({ messages: [], streamingId: null, lastSentText: null }),
    }),
    {
      name: CHAT_STORAGE_KEY,
      storage: createJSONStorage(() => ({
        getItem: (key) => AsyncStorage.getItem(key),
        setItem: (key, value) =>
          runStorageTask([key], () => AsyncStorage.setItem(key, value).catch(() => undefined)),
        removeItem: (key) => runStorageTask([key], () => AsyncStorage.removeItem(key)),
      })),
      // Nunca persistimos el estado de streaming en curso.
      partialize: (state) => ({ messages: state.messages }),
      onRehydrateStorage: () => (state) => {
        // Al rehidratar: limpiar mensajes caducados (>48h) y marcar listo.
        if (state) {
          state.messages = prune(state.messages).map((message) => {
            let plan = message.streaming ? undefined : restorePlan(message.plan);
            if (plan && state.owner !== undefined && plan.owner !== state.owner)
              plan = { ...plan, invalidated: true };
            return {
              ...message,
              streaming: false,
              ...(message.streaming ? { error: true } : {}),
              plan,
              focus:
                message.role === 'assistant' &&
                !message.streaming &&
                !message.error &&
                isChatFocusOffer(message.focus)
                  ? message.focus
                  : undefined,
            };
          });
          state.streamingId = null;
          state.setHydrated(true);
        }
      },
    },
  ),
);

export const flushChatHistory = (): Promise<void> =>
  runStorageTask([CHAT_STORAGE_KEY], () =>
    AsyncStorage.setItem(
      CHAT_STORAGE_KEY,
      JSON.stringify({ state: { messages: useChatStore.getState().messages }, version: 0 }),
    ),
  );
