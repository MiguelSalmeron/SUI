import { act, fireEvent, render } from '@testing-library/react-native';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ChatPlanCard } from '../ChatPlanCard';
import { useChatStore } from '../../store/useChatStore';
import { applyChatPlan } from '@/shared/domain/productivity/public';
import type { ChatMessage } from '../../types/chat';
import { chat as mockChat } from '@/shared/i18n/messages/chat';

jest.mock('@expo/ui/community/datetime-picker', () => ({ DateTimePicker: () => null }));
jest.mock('@/shared/ui/Ionicons', () => ({ Ionicons: () => null }));
jest.mock('@/shared/theme/theme', () => ({
  SCREEN_MAX_CONTENT_WIDTH: 560,
  SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  useAppTheme: () => ({
    colors: {
      surface: '#fff',
      onSurface: '#111',
      onSurfaceVariant: '#333',
      primary: '#145343',
      onPrimary: '#fff',
      primaryContainer: '#ccebdd',
      outlineVariant: '#777',
      error: '#b00020',
      scrim: '#0008',
      surfaceContainerLow: '#f2f2f2',
    },
    radius: { md: 8, lg: 12, xl: 24 },
    type: { titleLg: {}, labelLg: {}, bodyLg: {}, bodySm: {}, bodyMd: {} },
  }),
}));
jest.mock('@/shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: (key: string, values: Record<string, string | number> = {}) => {
      let text =
        key === 'common.cancel'
          ? 'Cancelar'
          : key === 'goalForm.exactDate'
            ? 'Fecha exacta'
            : (mockChat.es[key as keyof typeof mockChat.es] ?? key);
      for (const [name, value] of Object.entries(values))
        text = text.replaceAll(`{${name}}`, String(value));
      return text;
    },
  }),
}));
jest.mock('@/shared/domain/productivity/public', () => ({
  applyChatPlan: jest.fn(),
  localDateKey: () => '2026-10-21',
  useProductivityStore: (selector: (state: object) => unknown) =>
    selector({
      goals: [{ id: 'g-real', title: 'Meta existente', deadline: '2026-12-01', completed: false }],
      syncStatus: 'local',
    }),
}));

const result = {
  goalId: 'g-creada',
  milestoneIds: ['id-real-3', 'id-real-1'],
  title: 'Demo editada',
  firstStepMinutes: 15,
};
const onFocus = jest.fn();
const onViewGoal = jest.fn();
const message = (): ChatMessage => ({
  id: 'a1',
  role: 'assistant',
  content: 'Revisá estos pasos.',
  createdAt: Date.now(),
  plan: {
    owner: null,
    operationId: 'ui-operacion',
    proposal: {
      title: 'Demo',
      milestones: [1, 2, 3].map((n) => ({
        id: `p${n}`,
        title: `Paso ${n}`,
        estimatedMinutes: n * 5,
      })),
    },
    selectedIds: ['p1', 'p2', 'p3'],
    destination: { kind: 'new', deadline: '' },
  },
});
const Fixture = ({ owner = null }: { owner?: string | null }) => {
  const item = useChatStore((state) => state.messages[0]);
  return (
    <ChatPlanCard
      message={{ ...item, plan: item.plan! }}
      owner={owner}
      onFocus={onFocus}
      onViewGoal={onViewGoal}
    />
  );
};

beforeEach(async () => {
  jest.clearAllMocks();
  await useChatStore.persist.rehydrate();
  useChatStore.setState({ messages: [message()], hydrated: true, owner: null });
  jest.mocked(applyChatPlan).mockReset().mockResolvedValue(result);
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
});

it('cero cambios sin confirmar; cancelar conserva edición, selección y orden', async () => {
  const view = await render(<Fixture />);
  await fireEvent.press(view.getByRole('button', { name: 'Revisar propuesta' }));
  await fireEvent.changeText(view.getByLabelText('Título de la meta'), 'Demo editada');
  await fireEvent.changeText(view.getByLabelText('Paso 1'), 'Preparar guion');
  await fireEvent.press(view.getByLabelText('Incluir paso 2'));
  await fireEvent.press(view.getByRole('button', { name: 'Subir paso 3' }));
  await fireEvent.press(view.getByRole('button', { name: 'Subir paso 2' }));
  await fireEvent.press(view.getByRole('button', { name: 'Cancelar' }));
  expect(applyChatPlan).not.toHaveBeenCalled();
  await fireEvent.press(view.getByRole('button', { name: 'Revisar propuesta' }));
  expect(view.getByLabelText('Título de la meta').props.value).toBe('Demo editada');
  expect(view.getByLabelText('Paso 2').props.value).toBe('Preparar guion');
  expect(view.getByLabelText('Incluir paso 3').props.accessibilityState.checked).toBe(false);
});

it('exige fecha, confirma selección parcial y abre IDs reales tras éxito durable', async () => {
  const view = await render(<Fixture />);
  await fireEvent.press(view.getByRole('button', { name: 'Revisar propuesta' }));
  await act(async () =>
    fireEvent.press(view.getByRole('button', { name: 'Crear meta con 3 pasos' })),
  );
  expect(view.getByText(mockChat.es['chat.plan.dateRequired'])).toBeTruthy();
  expect(applyChatPlan).not.toHaveBeenCalled();
  await fireEvent.changeText(view.getByLabelText('Fecha exacta'), '2026-12-01');
  await fireEvent.press(view.getByLabelText('Incluir paso 2'));
  await fireEvent.changeText(view.getByLabelText('Minutos del paso 1'), '180');
  await act(async () =>
    fireEvent.press(view.getByRole('button', { name: 'Crear meta con 2 pasos' })),
  );
  expect(applyChatPlan).toHaveBeenCalledWith(
    expect.objectContaining({
      operationId: 'ui-operacion',
      destination: { kind: 'new', deadline: '2026-12-01' },
      proposal: {
        title: 'Demo',
        milestones: [
          { id: 'p1', title: 'Paso 1', estimatedMinutes: 180 },
          { id: 'p3', title: 'Paso 3', estimatedMinutes: 15 },
        ],
      },
    }),
  );
  expect(view.getByText('Guardado en este dispositivo')).toBeTruthy();
  expect(view.getByText(mockChat.es['chat.plan.cloudSeparate'])).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'Enfocar primer paso' }));
  expect(onFocus).toHaveBeenCalledWith(result);
  await fireEvent.press(view.getByRole('button', { name: 'Ver meta' }));
  expect(onViewGoal).toHaveBeenCalledWith('g-creada');
});

it('destino existente exige selección del usuario; conserva fecha propia', async () => {
  const view = await render(<Fixture />);
  await fireEvent.press(view.getByRole('button', { name: 'Revisar propuesta' }));
  await fireEvent.press(view.getByRole('radio', { name: 'Añadir a meta existente' }));
  expect(useChatStore.getState().messages[0].plan!.destination).toEqual({
    kind: 'existing',
    goalId: '',
  });
  await fireEvent.press(view.getByRole('radio', { name: 'Meta existente, 2026-12-01' }));
  await act(async () => fireEvent.press(view.getByRole('button', { name: 'Añadir 3 pasos' })));
  expect(applyChatPlan).toHaveBeenCalledWith(
    expect.objectContaining({ destination: { kind: 'existing', goalId: 'g-real' } }),
  );
});

it('rechaza duración inválida y no permite selección vacía', async () => {
  const view = await render(<Fixture />);
  await fireEvent.press(view.getByRole('button', { name: 'Revisar propuesta' }));
  await fireEvent.changeText(view.getByLabelText('Minutos del paso 1'), '181');
  await act(async () =>
    fireEvent.press(view.getByRole('button', { name: 'Crear meta con 3 pasos' })),
  );
  expect(view.getByText(mockChat.es['chat.plan.invalid'])).toBeTruthy();
  for (const n of [1, 2, 3]) await fireEvent.press(view.getByLabelText(`Incluir paso ${n}`));
  expect(
    view.getByRole('button', { name: 'Crear meta con 0 pasos' }).props.accessibilityState.disabled,
  ).toBe(true);
  expect(applyChatPlan).not.toHaveBeenCalled();
});

it('fallo durable conserva confirmación; doble toque/reintento usa misma operación', async () => {
  let rejectSave!: (error: Error) => void;
  jest.mocked(applyChatPlan).mockImplementationOnce(
    () =>
      new Promise((_resolve, reject) => {
        rejectSave = reject;
      }),
  );
  const view = await render(<Fixture />);
  await fireEvent.press(view.getByRole('button', { name: 'Revisar propuesta' }));
  await fireEvent.changeText(view.getByLabelText('Fecha exacta'), '2026-12-01');
  await fireEvent.press(view.getByRole('button', { name: 'Crear meta con 3 pasos' }));
  await fireEvent.press(view.getByRole('button', { name: 'Guardando…' }));
  await act(async () => rejectSave(new Error('disco lleno')));
  expect(applyChatPlan).toHaveBeenCalledTimes(1);
  expect(view.queryByText('Guardado en este dispositivo')).toBeNull();
  expect(view.getByText(mockChat.es['chat.plan.saveError'])).toBeTruthy();
  await act(async () => fireEvent.press(view.getByRole('button', { name: 'Reintentar guardado' })));
  expect(jest.mocked(applyChatPlan).mock.calls[0][0]).toEqual(
    jest.mocked(applyChatPlan).mock.calls[1][0],
  );
  expect(await AsyncStorage.getItem('sui-chat-v1')).toContain('ui-operacion');
});

it('cuenta distinta invalida acciones pendientes', async () => {
  const view = await render(<Fixture owner="otra-cuenta" />);
  expect(view.queryByRole('button', { name: 'Revisar propuesta' })).toBeNull();
  expect(applyChatPlan).not.toHaveBeenCalled();
});

it('destino vacío no congela propuesta; rechazo seguro permite corregir elección', async () => {
  const view = await render(<Fixture />);
  await fireEvent.press(view.getByRole('button', { name: 'Revisar propuesta' }));
  await fireEvent.press(view.getByRole('radio', { name: 'Añadir a meta existente' }));
  await fireEvent.press(view.getByRole('button', { name: 'Añadir 3 pasos' }));
  expect(applyChatPlan).not.toHaveBeenCalled();
  expect(useChatStore.getState().messages[0].plan!.confirmed).toBeUndefined();
  expect(view.getByLabelText('Título de la meta').props.editable).toBe(true);
  await fireEvent.press(view.getByRole('radio', { name: 'Meta existente, 2026-12-01' }));
  jest.mocked(applyChatPlan).mockRejectedValueOnce(new Error('invalid-destination'));
  await act(async () => fireEvent.press(view.getByRole('button', { name: 'Añadir 3 pasos' })));
  expect(useChatStore.getState().messages[0].plan!.confirmed).toBeUndefined();
  await fireEvent.press(view.getByRole('radio', { name: 'Meta nueva' }));
  await fireEvent.changeText(view.getByLabelText('Fecha exacta'), '2026-12-01');
  await act(async () =>
    fireEvent.press(view.getByRole('button', { name: 'Crear meta con 3 pasos' })),
  );
  expect(view.getByText('Guardado en este dispositivo')).toBeTruthy();
});
