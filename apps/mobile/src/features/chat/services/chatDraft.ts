import AsyncStorage from '@react-native-async-storage/async-storage';

export const CHAT_DRAFT_KEY = 'sui-chat-draft-v1';

export const saveChatDraft = (text: string): Promise<void> =>
  AsyncStorage.setItem(CHAT_DRAFT_KEY, text);
