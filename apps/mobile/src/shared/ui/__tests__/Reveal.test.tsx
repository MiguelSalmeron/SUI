jest.mock('@/shared/theme/theme', () => ({
  useAppTheme: () => ({}),
}));
jest.mock('../motion/useReduceMotion', () => ({ useReduceMotion: () => true }));

import { render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Reveal } from '../Reveal';

describe('Reveal', () => {
  it('con Reduce Motion entrega el contenido ya visible', async () => {
    const screen = await render(
      <Reveal delay={120}>
        <Text>Contenido</Text>
      </Reveal>,
    );

    expect(screen.getByText('Contenido')).toBeTruthy();
  });
});
