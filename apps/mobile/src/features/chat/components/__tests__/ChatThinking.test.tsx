import { render } from '@testing-library/react-native';
import { ChatThinking } from '../ChatThinking';

it('anuncia una sola frase de espera', async () => {
  const screen = await render(<ChatThinking text="Esperando respuesta…" style={{}} />);
  const status = screen.getByTestId('chat-thinking');
  expect(status.props.accessibilityLiveRegion).toBe('polite');
  expect(screen.getAllByText('Esperando respuesta…')).toHaveLength(1);
});
