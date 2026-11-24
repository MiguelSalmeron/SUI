import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import type { Goal } from '@/shared/types/models';

const mockNavigation = { setParams: jest.fn(), navigate: jest.fn() };
let mockRouteParams:
  { create?: boolean; viewId?: string; editId?: string; returnTo?: string } | undefined;
let mockFormProps: { visible: boolean; initialGoal: Goal | null } | undefined;
const mockGoals: Goal[] = Array.from({ length: 250 }, (_, index) => ({
  id: `goal-${index}`,
  title: `Meta ${index}`,
  deadline: '2030-01-01',
  progress: 0,
  milestones: [],
  impactDays: ['2030-01-01'],
  completed: false,
  gravity: 'low',
  createdAt: '2026-09-01T00:00:00.000Z',
}));
const mockState = {
  goals: mockGoals,
  addGoal: jest.fn(),
  updateGoal: jest.fn(),
  toggleGoal: jest.fn(),
  addMilestone: jest.fn(),
  toggleMilestone: jest.fn(),
  removeGoal: jest.fn(),
};

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: mockRouteParams }),
}));
jest.mock('@/shared/domain/productivity/public', () => ({
  useProductivityStore: (selector: (state: typeof mockState) => unknown) => selector(mockState),
}));
jest.mock('@/shared/i18n/i18n', () => {
  const t = (key: string) => key;
  return { useI18n: () => ({ t, formatDate: () => '1 ene 2030' }) };
});
jest.mock('@/shared/theme/theme', () => {
  const colors = new Proxy({}, { get: () => '#000' });
  const radius = new Proxy({}, { get: () => 8 });
  const type = new Proxy({}, { get: () => ({}) });
  return {
    SCREEN_CONTENT_BOTTOM_PADDING: 80,
    SCREEN_MAX_CONTENT_WIDTH: 560,
    SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
    MD3_RADIUS: new Proxy({}, { get: () => 8 }),
    createSurface: () => ({
      backgroundColor: '#000',
      borderColor: '#000',
      borderWidth: 0,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    }),
    useAppTheme: () => ({
      colors,
      radius,
      type,
      elevation: { soft: {} },
      scheme: 'light',
      stateLayer: { pressed: 0.1, hover: 0.08 },
    }),
  };
});
jest.mock('@/shared/ui/Ionicons', () => ({ Ionicons: () => null }));
jest.mock('@/shared/ui/ScreenIntro', () => ({ ScreenIntro: () => null }));
jest.mock('@/shared/ui/SuiDoodle', () => ({ SuiDoodle: () => null }));
jest.mock('@/shared/ui/PromptModal', () => ({ PromptModal: () => null }));
jest.mock('@/features/calendar/public', () => ({
  enqueueMirror: jest.fn(),
  collectMirrorCandidates: jest.fn(() => []),
  flushMirrorQueue: jest.fn(),
}));
jest.mock('@/features/accountability/public', () => ({
  AccountabilitySetupSheet: () => null,
  activateFollowUp: jest.fn(),
  deactivateFollowUp: jest.fn(),
  useAccountabilityStore: (selector: (state: { commitments: unknown[] }) => unknown) =>
    selector({ commitments: [] }),
}));
jest.mock('../../components/GoalFormModal', () => ({
  GoalFormModal: (props: { visible: boolean; initialGoal: Goal | null; onCancel?: () => void }) => {
    const React = require('react');
    const { Text } = require('react-native');
    mockFormProps = props;
    return props.visible
      ? React.createElement(
          Text,
          { testID: 'goal-form', onPress: props.onCancel },
          props.initialGoal?.id ?? 'create',
        )
      : null;
  },
}));

import { GoalsScreen } from '../GoalsScreen';

describe('GoalsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = undefined;
    mockFormProps = undefined;
  });

  it('virtualiza 250 metas', async () => {
    const screen = await render(<GoalsScreen />);
    const renderedRows = screen.getAllByRole('button', { name: 'goals.editLabel' });
    expect(renderedRows.length).toBeGreaterThan(0);
    expect(renderedRows.length).toBeLessThan(250);
  });

  it('abre entidad correcta desde editId y limpia param', async () => {
    mockRouteParams = { editId: 'goal-42' };
    const screen = await render(<GoalsScreen />);

    await waitFor(() => expect(screen.getByTestId('goal-form').props.children).toBe('goal-42'));
    expect(mockFormProps?.initialGoal?.id).toBe('goal-42');
    expect(mockNavigation.setParams).toHaveBeenCalledWith({
      editId: undefined,
      returnTo: undefined,
    });
  });

  it('tap área principal abre edición', async () => {
    const screen = await render(<GoalsScreen />);
    fireEvent.press(screen.getAllByRole('button', { name: 'goals.editLabel' })[0]);
    await waitFor(() => expect(screen.getByTestId('goal-form')).toBeTruthy());
    expect(mockFormProps?.initialGoal?.id).toBe('goal-0');
  });

  it('retorna a Calendar al cerrar con returnTo', async () => {
    mockRouteParams = { editId: 'goal-7', returnTo: 'Calendar' };
    const screen = await render(<GoalsScreen />);
    await waitFor(() => expect(screen.getByTestId('goal-form')).toBeTruthy());
    fireEvent.press(screen.getByTestId('goal-form'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Calendar');
  });

  it('limpia retorno si editId no existe', async () => {
    mockRouteParams = { editId: 'goal-fantasma', returnTo: 'Calendar' };
    const screen = await render(<GoalsScreen />);
    await waitFor(() =>
      expect(mockNavigation.setParams).toHaveBeenCalledWith({
        editId: undefined,
        returnTo: undefined,
      }),
    );
    expect(screen.queryByTestId('goal-form')).toBeNull();
    expect(mockNavigation.navigate).not.toHaveBeenCalledWith('Calendar');
    expect(screen.getByText('goals.missing')).toBeTruthy();
    expect(screen.getByText('goals.missingBody')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'common.close' }));
  });

  it('abre el menú de acciones y completa la meta', async () => {
    const screen = await render(<GoalsScreen />);
    fireEvent.press(screen.getAllByRole('button', { name: 'goals.actionsLabel' })[0]);

    await waitFor(() => expect(screen.getByText('goals.chooseAction')).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'goals.markComplete' }));

    expect(mockState.toggleGoal).toHaveBeenCalledWith('goal-0');
  });

  it('pide confirmación antes de eliminar una meta', async () => {
    const screen = await render(<GoalsScreen />);
    fireEvent.press(screen.getAllByRole('button', { name: 'goals.actionsLabel' })[0]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'goals.remove' })).toBeTruthy());
    fireEvent.press(screen.getByRole('button', { name: 'goals.remove' }));

    await waitFor(() => expect(screen.getByTestId('goal-delete-confirm')).toBeTruthy());
    const confirm = within(screen.getByTestId('goal-delete-confirm'));
    expect(confirm.getByText('goals.delete')).toBeTruthy();
    expect(mockState.removeGoal).not.toHaveBeenCalled();

    fireEvent.press(confirm.getByRole('button', { name: 'goals.remove' }));
    expect(mockState.removeGoal).toHaveBeenCalledWith('goal-0');
  });
});

it('Ver meta muestra y expande entidad aunque esté fuera de primeras filas virtualizadas', async () => {
  mockRouteParams = { viewId: 'goal-242' };
  const originalOrder = mockGoals.map((goal) => goal.id);
  const view = await render(<GoalsScreen />);
  expect(view.getByText('Meta 242')).toBeTruthy();
  expect(mockNavigation.setParams).toHaveBeenCalledWith({ viewId: undefined });
  expect(view.queryByTestId('goal-form')).toBeNull();
  expect(mockGoals.map((goal) => goal.id)).toEqual(originalOrder);
});
