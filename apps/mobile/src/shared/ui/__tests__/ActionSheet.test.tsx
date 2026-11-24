import { fireEvent, render } from '@testing-library/react-native';

jest.mock('@/shared/theme/theme', () => {
  const colors = new Proxy({}, { get: () => '#000' });
  const radius = new Proxy({}, { get: () => 8 });
  const type = new Proxy({}, { get: () => ({}) });
  return {
    SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
    useAppTheme: () => ({ colors, radius, type, elevation: { soft: {} } }),
  };
});
jest.mock('@/shared/ui/Ionicons', () => ({ Ionicons: () => null }));

import { ActionSheet } from '../ActionSheet';

describe('ActionSheet', () => {
  it('muestra título, subtítulo y cierra antes de ejecutar la acción', async () => {
    const onClose = jest.fn();
    const onPress = jest.fn();
    const screen = await render(
      <ActionSheet
        visible
        title="Opciones"
        subtitle="Elegí qué hacer"
        actions={[{ key: 'complete', label: 'Completar', onPress }]}
        cancelLabel="Cancelar"
        onClose={onClose}
      />,
    );

    expect(screen.getByText('Opciones')).toBeTruthy();
    expect(screen.getByText('Elegí qué hacer')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Completar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(onPress.mock.invocationCallOrder[0]);
  });

  it('permite cerrar sin ejecutar acciones', async () => {
    const onClose = jest.fn();
    const onPress = jest.fn();
    const screen = await render(
      <ActionSheet
        visible
        title="Opciones"
        actions={[{ key: 'remove', label: 'Eliminar', tone: 'destructive', onPress }]}
        cancelLabel="Cancelar"
        onClose={onClose}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('no renderiza contenido cuando está oculto', async () => {
    const screen = await render(
      <ActionSheet
        visible={false}
        title="Opciones"
        actions={[]}
        cancelLabel="Cerrar"
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('action-sheet')).toBeNull();
  });
});
