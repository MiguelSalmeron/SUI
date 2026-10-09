import { act } from 'react';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import * as Native from 'react-native';
import * as Haptics from 'expo-haptics';

let mockWidth = 375;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockWidth, height: 812, scale: 1, fontScale: 1 }),
}));
jest.mock('@/shared/theme/theme', () => {
  const leaf = new Proxy({}, { get: () => '#000' });
  const textStyle = new Proxy({}, { get: () => ({}) });
  return {
    SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
    useAppTheme: () => ({
      scheme: 'dark',
      colors: leaf,
      radius: { full: 999, lg: 12, xl: 16 },
      type: textStyle,
    }),
  };
});
jest.mock('@/shared/i18n/i18n', () => ({
  useI18n: () => ({ locale: 'es', t: (key: string) => key }),
}));
jest.mock('@/shared/ui/Ionicons', () => ({
  Ionicons: Object.assign(() => null, { glyphMap: {} }),
}));
jest.mock('@/shared/ui/motion/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));
jest.mock('@/shared/observability/telemetry', () => ({ recordTelemetry: jest.fn() }));

import type { UserIntention } from '@/shared/account/introTypes';
import { IntentionPicker } from '../IntentionPicker';

const stringsOf = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => stringsOf(item, out));
  return out;
};

const textsOf = (node: ReactTestInstance): string =>
  node
    .findAllByType('Text')
    .flatMap((text) => stringsOf(text.props.children))
    .join(' ');

const pressText = (root: ReactTestInstance, text: string) => {
  const button = root
    .findAll(
      (node) =>
        node.props.accessibilityRole === 'button' &&
        typeof node.props.onPress === 'function' &&
        textsOf(node).includes(text),
    )
    .at(-1);
  if (!button) throw new Error(`Botón con texto ${text} no encontrado`);
  const onPress = button.props.onPress as () => void;
  act(() => {
    onPress();
  });
  return button;
};

const render = (selected: UserIntention = 'explore') => {
  let renderer: ReactTestRenderer;
  act(() => {
    renderer = create(
      <IntentionPicker selected={selected} onSelect={jest.fn()} onConfirm={jest.fn()} />,
    );
  });
  return renderer!.root as ReactTestInstance;
};

describe('IntentionPicker', () => {
  it('ofrece las cuatro intenciones', () => {
    const root = render();
    for (const id of ['goal', 'habit', 'agenda', 'explore']) {
      expect(textsOf(root)).toContain(`onboarding.intentions.${id}`);
    }
  });

  it('expone el grupo como radiogroup accesible', () => {
    const root = render();
    expect(
      root.findAll((node) => node.type === 'View' && node.props.accessibilityRole === 'radiogroup'),
    ).toHaveLength(1);
  });

  it.each([320, 375, 430, 768])('adapta disposición a %sdp', (width) => {
    mockWidth = width;
    const root = render();
    const grid = root.findAll(
      (node) => node.type === 'View' && node.props.accessibilityRole === 'radiogroup',
    )[0];
    expect((Native.StyleSheet.flatten(grid.props.style) as Native.ViewStyle).flexDirection).toBe(
      width <= 340 ? 'column' : 'row',
    );
    expect(textsOf(root)).toContain('welcome.start');
    expect(textsOf(root)).not.toContain('onboarding.seed.heading');
    mockWidth = 375;
  });

  it('muestra descripciones cortas para las cuatro opciones', () => {
    const root = render();
    for (const id of ['goal', 'habit', 'agenda', 'explore']) {
      expect(textsOf(root)).toContain(`onboarding.intentions.${id}Desc`);
    }
  });

  it('devuelve la intención elegida', () => {
    const onSelect = jest.fn();
    let renderer: ReactTestRenderer;
    act(() => {
      renderer = create(
        <IntentionPicker selected="explore" onSelect={onSelect} onConfirm={jest.fn()} />,
      );
    });
    const root = renderer!.root as ReactTestInstance;

    pressText(root, 'onboarding.intentions.agenda');

    expect(onSelect).toHaveBeenCalledWith('agenda');
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
  });

  it('el CTA avanza una sola vez', () => {
    const onConfirm = jest.fn();
    let renderer: ReactTestRenderer;
    act(() => {
      renderer = create(
        <IntentionPicker selected="goal" onSelect={jest.fn()} onConfirm={onConfirm} />,
      );
    });
    const root = renderer!.root as ReactTestInstance;

    pressText(root, 'welcome.start');

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('marca sólo la opción seleccionada para lectores de pantalla', () => {
    const root = render('habit');
    // OnboardingButton reparte las props en varios niveles del árbol, así que
    // se comparan las etiquetas únicas y no la cantidad de nodos.
    const labels = new Set(
      root
        .findAll(
          (node) =>
            node.props.accessibilityRole === 'button' &&
            (node.props.accessibilityState as { selected?: boolean } | undefined)?.selected ===
              true,
        )
        .map((node) => node.props.accessibilityLabel as string),
    );
    expect([...labels]).toHaveLength(1);
    expect([...labels][0]).toContain('onboarding.intentions.habit');
  });
});
