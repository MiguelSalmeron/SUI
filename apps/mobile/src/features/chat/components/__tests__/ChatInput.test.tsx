import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('@/shared/theme/theme', () => ({
  SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  useAppTheme: () => ({
    colors: {
      background: '#fff',
      onSurface: '#000',
      onSurfaceVariant: '#333',
      primary: '#00f',
      onPrimary: '#fff',
      surfaceContainerHigh: '#eee',
      surfaceContainerHighest: '#ddd',
      outlineVariant: '#ccc',
      flame: '#f60',
      onFlame: '#111',
    },
    type: { bodyLg: {}, labelXs: {} },
  }),
}));
jest.mock('@/shared/ui/motion/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('@/shared/ui/Ionicons', () => ({ Ionicons: jest.fn(() => null) }));
jest.mock('@/shared/i18n/i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

import { ChatInput } from '../ChatInput';
import { Ionicons } from '@/shared/ui/Ionicons';

describe('ChatInput', () => {
  it('respeta valor controlado y no vacía: el vaciado vive en la pantalla tras la crisis', async () => {
    const onSend = jest.fn();
    const onStop = jest.fn();
    const onChangeText = jest.fn();
    const screen = await render(
      <ChatInput
        busy={false}
        text="Priorizar mi día"
        onChangeText={onChangeText}
        onSend={onSend}
        onStop={onStop}
      />,
    );

    expect(onSend).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole('button', { name: 'chat.send' }));
    expect(onSend).toHaveBeenCalledWith('Priorizar mi día');
    // Acá el campo no se borra solo: la pantalla lo vacía después de pasar
    // detectCrisis, así el borrador sobrevive al overlay.
    expect(onChangeText).not.toHaveBeenCalledWith('');
    expect(onStop).not.toHaveBeenCalled();
  });

  it.each([
    ['', false, '#ddd', '#333'],
    ['Idea', false, '#00f', '#fff'],
    ['', true, '#00f', '#fff'],
  ] as const)(
    'botón %s, streaming %s conserva tokens de acción',
    async (text, busy, backgroundColor, color) => {
      const screen = await render(
        <ChatInput
          busy={busy}
          text={text}
          onChangeText={jest.fn()}
          onSend={jest.fn()}
          onStop={jest.fn()}
        />,
      );
      const button = screen.getByRole('button', { name: busy ? 'chat.stop' : 'chat.send' });
      expect(StyleSheet.flatten(button.props.style).backgroundColor).toBe(backgroundColor);
      expect(jest.mocked(Ionicons).mock.calls.at(-1)![0].color).toBe(color);
      expect(screen.getByPlaceholderText('chat.inputPlaceholder').props.maxLength).toBe(1000);
    },
  );

  it('prefill no autoenvía', async () => {
    const onSend = jest.fn();
    const onStop = jest.fn();
    const onChangeText = jest.fn();
    const screen = await render(
      <ChatInput
        busy={false}
        text=""
        onChangeText={onChangeText}
        onSend={onSend}
        onStop={onStop}
      />,
    );

    fireEvent.changeText(screen.getByPlaceholderText('chat.inputPlaceholder'), 'Dividir una meta');
    expect(onChangeText).toHaveBeenCalledWith('Dividir una meta');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('en streaming el mismo botón detiene y el campo sigue editable', async () => {
    const onSend = jest.fn();
    const onStop = jest.fn();
    const onChangeText = jest.fn();
    const screen = await render(
      <ChatInput
        busy
        text="sigo pensando"
        onChangeText={onChangeText}
        onSend={onSend}
        onStop={onStop}
      />,
    );

    // El campo nunca se bloquea: podés seguir escribiendo mientras Sui responde.
    const input = screen.getByPlaceholderText('chat.inputPlaceholder');
    expect(input.props.editable).toBe(true);

    fireEvent.press(screen.getByRole('button', { name: 'chat.stop' }));
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
  });

  it.each([899, 900, 949, 950])('contador %s respeta visibilidad y color', async (length) => {
    const screen = await render(
      <ChatInput
        busy={false}
        text={'a'.repeat(length)}
        onChangeText={() => undefined}
        onSend={() => undefined}
        onStop={() => undefined}
      />,
    );

    const counter = screen.queryByText(`${length}/1000`);
    if (length < 900) expect(counter).toBeNull();
    else
      expect(StyleSheet.flatten(counter!.props.style).color).toBe(length >= 950 ? '#f60' : '#333');
  });
});
