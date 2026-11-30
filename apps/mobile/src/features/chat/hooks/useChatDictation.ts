import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { DictationAdapter, DictationError, DictationSession } from '../model/dictation';
import { getDictationAdapter } from '../services/dictation';

type Phase = 'idle' | 'checking' | 'consent' | 'starting' | 'listening' | 'processing';

type Request = {
  id: string;
  adapter: DictationAdapter;
  session?: DictationSession;
  final: string;
  timer?: ReturnType<typeof setTimeout>;
  local?: boolean;
};

const MAX_LISTEN_MS = 30_000;
const FINISH_TIMEOUT_MS = 4000;
let nextRequestId = 0;

export const useChatDictation = ({
  enabled,
  language,
  owner,
  onTranscript,
}: {
  enabled: boolean;
  language: string;
  owner: string | null;
  onTranscript: (text: string) => void;
}) => {
  const request = useRef<Request | null>(null);
  const transcript = useRef(onTranscript);
  transcript.current = onTranscript;
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<DictationError | null>(null);
  const [preview, setPreview] = useState('');

  const dispose = useCallback(() => {
    const active = request.current;
    request.current = null;
    if (active?.timer) clearTimeout(active.timer);
    active?.session?.close();
  }, []);

  const cancel = useCallback(() => {
    dispose();
    setPhase('idle');
    setPreview('');
    setError(null);
  }, [dispose]);

  useEffect(() => {
    cancel();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') cancel();
    });
    return () => {
      subscription.remove();
      dispose();
    };
  }, [cancel, dispose, enabled, language, owner]);

  const finish = useCallback(
    (current: Request, problem?: DictationError) => {
      if (request.current !== current) return;
      dispose();
      setPreview('');
      setPhase('idle');
      if (current.final.trim()) {
        transcript.current(current.final);
        setError(null);
      } else {
        setError(problem ?? 'noSpeech');
      }
    },
    [dispose],
  );

  const stop = useCallback(() => {
    const current = request.current;
    if (!current?.session) {
      cancel();
      return;
    }
    clearTimeout(current.timer);
    setPhase('processing');
    current.timer = setTimeout(() => finish(current, 'unavailable'), FINISH_TIMEOUT_MS);
    try {
      current.session.stop();
    } catch {
      finish(current, 'unavailable');
    }
  }, [cancel, finish]);

  const launch = useCallback(
    async (current: Request, local: boolean) => {
      if (request.current !== current) return;
      setPhase('starting');
      current.local = local;
      try {
        const permission = await current.adapter.requestPermission();
        if (request.current !== current) return;
        if (!permission) {
          finish(current, 'permission');
          return;
        }
        current.timer = setTimeout(stop, MAX_LISTEN_MS);
        const session = current.adapter.start({ id: current.id, language, local }, (event) => {
          if (request.current !== current) return;
          switch (event.type) {
            case 'ready':
              setPhase('listening');
              break;
            case 'processing':
              clearTimeout(current.timer);
              current.timer = setTimeout(() => finish(current, 'unavailable'), FINISH_TIMEOUT_MS);
              setPhase('processing');
              break;
            case 'partial':
              setPreview(event.text);
              break;
            case 'final':
              current.final = event.text;
              setPreview(event.text);
              break;
            case 'end':
              finish(current);
              break;
            case 'error':
              if (
                current.local &&
                !current.final &&
                (event.reason === 'language' || event.reason === 'unavailable')
              ) {
                clearTimeout(current.timer);
                current.session?.close();
                request.current = { ...current, timer: undefined, session: undefined };
                setPreview('');
                setPhase('consent');
              } else {
                finish(current, event.reason);
              }
              break;
          }
        });
        if (request.current === current) current.session = session;
        else session.close();
      } catch {
        finish(current, 'unavailable');
      }
    },
    [finish, language, stop],
  );

  const start = useCallback(async () => {
    if (!enabled || request.current) return;
    setError(null);
    const adapter = getDictationAdapter();
    if (!adapter) {
      setError('unavailable');
      return;
    }

    const current: Request = { id: String(++nextRequestId), adapter, final: '' };
    request.current = current;
    setPhase('checking');
    const local = await adapter.supportsLocal(language).catch(() => false);
    if (request.current !== current) return;
    if (local) void launch(current, true);
    else setPhase('consent');
  }, [enabled, language, launch]);

  const acceptService = useCallback(() => {
    const current = request.current;
    if (current && enabled && phase === 'consent') void launch(current, false);
  }, [enabled, launch, phase]);

  return { phase, preview, error, start, stop, cancel, acceptService };
};
