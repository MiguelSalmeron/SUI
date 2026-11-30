import { act, renderHook } from '@testing-library/react-native';
import { getDictationAdapter } from '../../services/dictation';
import { appendDictation, type DictationEvent } from '../../model/dictation';
import { useChatDictation } from '../useChatDictation';

jest.mock('../../services/dictation', () => ({ getDictationAdapter: jest.fn() }));

const supportsLocal = jest.fn<Promise<boolean>, [string]>();
const requestPermission = jest.fn<Promise<boolean>, []>();
const stop = jest.fn();
const close = jest.fn();
const start = jest.fn();
let notify: (event: DictationEvent) => void;

beforeEach(() => {
  jest.clearAllMocks();
  supportsLocal.mockResolvedValue(true);
  requestPermission.mockResolvedValue(true);
  start.mockImplementation((_options, callback) => {
    notify = callback;
    return { stop, close };
  });
  jest.mocked(getDictationAdapter).mockReturnValue({ supportsLocal, requestPermission, start });
});

it('usa voz local y entrega solo el texto definitivo al acabar', async () => {
  const onTranscript = jest.fn();
  const { result, unmount } = await renderHook(() =>
    useChatDictation({ enabled: true, language: 'es-US', owner: 'a', onTranscript }),
  );
  await act(async () => result.current.start());
  expect(start).toHaveBeenCalledWith(
    expect.objectContaining({ local: true }),
    expect.any(Function),
  );
  await act(async () => {
    notify({ type: 'ready' });
    notify({ type: 'partial', text: 'primer paso' });
  });
  expect(result.current.phase).toBe('listening');
  expect(result.current.preview).toBe('primer paso');
  expect(onTranscript).not.toHaveBeenCalled();
  await act(async () => result.current.stop());
  expect(stop).toHaveBeenCalledTimes(1);
  await act(async () => {
    notify({ type: 'final', text: 'primer paso de hoy' });
    notify({ type: 'end' });
  });
  expect(onTranscript).toHaveBeenCalledWith('primer paso de hoy');
  expect(close).toHaveBeenCalledTimes(1);
  expect(result.current.phase).toBe('idle');
  await unmount();
});

it('pide autorización antes del servicio y respeta el permiso del micrófono', async () => {
  supportsLocal.mockResolvedValue(false);
  requestPermission.mockResolvedValue(false);
  const onTranscript = jest.fn();
  const { result, unmount } = await renderHook(() =>
    useChatDictation({ enabled: true, language: 'en-US', owner: null, onTranscript }),
  );
  await act(async () => result.current.start());
  expect(result.current.phase).toBe('consent');
  expect(requestPermission).not.toHaveBeenCalled();
  expect(start).not.toHaveBeenCalled();
  await act(async () => result.current.acceptService());
  expect(result.current.error).toBe('permission');
  expect(start).not.toHaveBeenCalled();
  expect(onTranscript).not.toHaveBeenCalled();
  await unmount();
});

it('cambiar de cuenta cancela escucha y descarta respuestas tardías', async () => {
  supportsLocal.mockResolvedValue(false);
  const onTranscript = jest.fn();
  const { result, rerender } = await renderHook(
    (owner: string) => useChatDictation({ enabled: true, language: 'es-US', owner, onTranscript }),
    { initialProps: 'a' },
  );
  await act(async () => result.current.start());
  await act(async () => result.current.acceptService());
  expect(start).toHaveBeenCalledWith(
    expect.objectContaining({ local: false }),
    expect.any(Function),
  );
  await rerender('b');
  await act(async () => {
    notify({ type: 'final', text: 'texto tardío' });
    notify({ type: 'end' });
  });
  expect(close).toHaveBeenCalledTimes(1);
  expect(result.current.preview).toBe('');
  expect(onTranscript).not.toHaveBeenCalled();
});

it('respeta el borrador, el límite y los caracteres del dictado', () => {
  expect(appendDictation('Mi idea', ' para hoy ')).toBe('Mi idea para hoy');
  expect(appendDictation('a'.repeat(998), '🌱')).toBe('a'.repeat(998));
});
