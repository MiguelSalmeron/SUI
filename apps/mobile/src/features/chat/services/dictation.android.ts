import { requireOptionalNativeModule } from 'expo';
import { PermissionsAndroid } from 'react-native';
import type { DictationAdapter, DictationError } from '../model/dictation';

type NativeEvent = { id: string; type: string; value: string };
type VoiceModule = {
  addListener: (
    event: 'onDictation',
    listener: (event: NativeEvent) => void,
  ) => { remove: () => void };
  supportsLocal: (language: string) => Promise<boolean>;
  start: (id: string, language: string, local: boolean) => Promise<void>;
  stop: (id: string) => Promise<void>;
  cancel: (id: string) => Promise<void>;
};

const errorReason = (code: string): DictationError =>
  code === 'permission' || code === 'noSpeech' || code === 'language' ? code : 'unavailable';

export const getDictationAdapter = (): DictationAdapter | null => {
  const engine = requireOptionalNativeModule<VoiceModule>('SuiDictation');
  if (!engine) return null;

  return {
    supportsLocal: (language) => engine.supportsLocal(language),
    requestPermission: async () =>
      (await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)) ===
      PermissionsAndroid.RESULTS.GRANTED,
    start: ({ id, language, local }, notify) => {
      let active = true;
      const subscription = engine.addListener('onDictation', (event) => {
        if (!active || event.id !== id) return;
        switch (event.type) {
          case 'ready':
          case 'processing':
          case 'end':
            notify({ type: event.type });
            break;
          case 'partial':
          case 'final':
            notify({ type: event.type, text: event.value });
            break;
          case 'error':
            notify({ type: 'error', reason: errorReason(event.value) });
            break;
        }
      });
      const fail = () => {
        if (active) notify({ type: 'error', reason: 'unavailable' });
      };
      void engine.start(id, language, local).catch(fail);
      return {
        stop: () => void engine.stop(id).catch(fail),
        close: () => {
          active = false;
          subscription.remove();
          void engine.cancel(id).catch(() => undefined);
        },
      };
    },
  };
};
