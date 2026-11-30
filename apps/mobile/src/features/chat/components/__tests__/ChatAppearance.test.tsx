import { render } from '@testing-library/react-native';
import { darkTheme, lightTheme } from '@/shared/theme/appTheme';
import { FONT_SCALE_MAP, scaleTypography } from '@/shared/theme/typography';
import { chat as mockChat } from '@/shared/i18n/messages/chat';
import { ChatMessage } from '../ChatMessage';

let mockTheme = lightTheme;
let mockLocale: 'es' | 'en' = 'es';
jest.mock('@/shared/theme/theme', () => ({
  useAppTheme: () => mockTheme,
  SPACING: jest.requireActual('@/shared/theme/tokens').SPACING,
}));
jest.mock('@/shared/i18n/i18n', () => ({
  useI18n: () => ({
    locale: mockLocale,
    t: (key: keyof typeof mockChat.es) => mockChat[mockLocale][key],
  }),
}));
jest.mock('@/shared/ui/SuiMark', () => ({ SuiAvatar: () => null }));
jest.mock('@/shared/ui/SuiAnimatedMark', () => ({ SuiAnimatedMark: () => null }));
jest.mock('@/shared/ui/Ionicons', () => ({ Ionicons: () => null }));
jest.mock('@/shared/ui/motion/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));

it.each([
  ['light', 'es'],
  ['light', 'en'],
  ['dark', 'es'],
  ['dark', 'en'],
] as const)(
  'tema %s, idioma %s, fuente grande mantienen tokens y acciones',
  async (scheme, locale) => {
    const base = scheme === 'dark' ? darkTheme : lightTheme;
    mockTheme = { ...base, type: scaleTypography(base.type, FONT_SCALE_MAP.large) };
    mockLocale = locale;
    const content = 'Paso concreto con contenido largo para conservar lectura y ajuste del texto.';
    const user = await render(
      <ChatMessage message={{ id: 'u', role: 'user', content, createdAt: 0 }} />,
    );
    const surface = user.getByTestId('chat-user-surface').props.style;
    expect(surface.backgroundColor).toBeUndefined();
    expect(user.getByText(content).props.selectable).toBe(true);
    expect(surface.borderBottomRightRadius).toBeUndefined();
    expect(user.getByText(content).props.style).toEqual(
      expect.objectContaining({
        ...mockTheme.type.bodyLg,
        color: base.colors.onSurface,
      }),
    );
    await user.unmount();
    const assistant = await render(
      <ChatMessage
        message={{ id: 'a', role: 'assistant', content, createdAt: 0 }}
        isLastAssistant
      />,
    );
    expect(
      assistant.getByTestId('chat-assistant-content').props.style.backgroundColor,
    ).toBeUndefined();
    expect(assistant.getByText(content).props.style.color).toBe(base.colors.onSurface);
    expect(assistant.getByRole('button', { name: mockChat[locale]['chat.copy'] })).toBeTruthy();
    expect(assistant.getByRole('button', { name: mockChat[locale]['chat.retry'] })).toBeTruthy();
    expect(assistant.getByText(content).props.numberOfLines).toBeUndefined();
    await assistant.unmount();
  },
);
