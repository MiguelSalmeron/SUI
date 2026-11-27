jest.mock('@/shared/theme/theme', () => ({
  SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  useAppTheme: () => ({
    colors: {
      heroSurface: '#0B132B',
      onHeroSurface: '#F5F8FA',
    },
    radius: { xl: 28 },
    type: { titleSm: {} },
    elevation: { soft: {} },
  }),
}));

import { render } from '@testing-library/react-native';
import { PhotoBand } from '../PhotoBand';

describe('PhotoBand', () => {
  it('muestra la imagen y la bajada sin exponerla al lector de pantalla', async () => {
    const screen = await render(
      <PhotoBand source={{ uri: 'photo.jpg' }} caption="Un paso a la vez" />,
    );

    expect(screen.getByText('Un paso a la vez')).toBeTruthy();
    expect(screen.getByTestId('photo-band-image')).toBeTruthy();
    expect(screen.getByTestId('photo-band-image').props.accessibilityElementsHidden).not.toBe(
      false,
    );
    expect(screen.getByTestId('photo-band-image').props.accessible).toBe(false);
  });

  it('sin bajada sólo pinta la imagen', async () => {
    const screen = await render(<PhotoBand source={{ uri: 'photo.jpg' }} />);

    expect(screen.getByTestId('photo-band-image')).toBeTruthy();
    expect(screen.queryByTestId('photo-band-caption')).toBeNull();
  });
});
