import type { DictationAdapter, DictationError } from '../model/dictation';

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechRecognizer = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  onstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onend: (() => void) | null;
  onnomatch: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechConstructor = {
  new (): SpeechRecognizer;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
};

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechConstructor;
  webkitSpeechRecognition?: SpeechConstructor;
};

const errorReason = (code: string): DictationError => {
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'permission';
  if (code === 'no-speech' || code === 'nomatch') return 'noSpeech';
  if (code === 'language-not-supported') return 'language';
  return 'unavailable';
};

export const getDictationAdapter = (): DictationAdapter | null => {
  if (typeof window === 'undefined' || !window.isSecureContext) return null;
  const { SpeechRecognition, webkitSpeechRecognition } = window as SpeechWindow;
  const Engine = SpeechRecognition ?? webkitSpeechRecognition;
  if (!Engine) return null;
  return {
    supportsLocal: async (language) => {
      if (!Engine.available || !('processLocally' in Engine.prototype)) return false;
      try {
        return (
          (await Engine.available({ langs: [language], processLocally: true })) === 'available'
        );
      } catch {
        return false;
      }
    },
    requestPermission: async () => true,
    start: ({ language, local }, notify) => {
      const engine = new Engine();
      engine.lang = language;
      engine.continuous = false;
      engine.interimResults = true;
      if (local) engine.processLocally = true;
      engine.onstart = () => notify({ type: 'ready' });
      engine.onspeechend = () => notify({ type: 'processing' });
      engine.onend = () => notify({ type: 'end' });
      engine.onnomatch = () => notify({ type: 'error', reason: 'noSpeech' });
      engine.onerror = ({ error }) => notify({ type: 'error', reason: errorReason(error) });
      engine.onresult = ({ results }) => {
        const items = Array.from(results);
        const completed = items.filter((item) => item.isFinal);
        if (completed.length) {
          notify({ type: 'final', text: completed.map((item) => item[0].transcript).join(' ') });
        }
        notify({ type: 'partial', text: items.map((item) => item[0].transcript).join(' ') });
      };
      const close = () => {
        engine.onstart = null;
        engine.onspeechend = null;
        engine.onend = null;
        engine.onnomatch = null;
        engine.onerror = null;
        engine.onresult = null;
        engine.abort();
      };
      try {
        engine.start();
      } catch (error) {
        close();
        throw error;
      }
      return { stop: () => engine.stop(), close };
    },
  };
};
