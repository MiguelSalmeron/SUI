import { useMemo } from 'react';
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { SPACING, useAppTheme } from '@/shared/theme/theme';

type Props = {
  source: ImageSourcePropType;
  /** Bajada breve sobre la foto; nunca datos personales. */
  caption?: string;
  height?: number;
};

/**
 * Banda fotográfica para estados vacíos y cierres serenos.
 *
 * El sistema de diseño reserva la fotografía para acompañar, no para llenar
 * superficies de trabajo: por eso vive sobre una tarjeta con el mismo radio y
 * sombra del resto, con una capa azul marino que garantiza lectura del texto.
 * Nunca lleva caras identificables como dato del usuario, sólo imagen de marca.
 */
export const PhotoBand = ({ source, caption, height = 180 }: Props) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme, height), [theme, height]);

  return (
    <View style={styles.card}>
      <Image
        testID="photo-band-image"
        source={source}
        style={styles.image}
        resizeMode="cover"
        accessible={false}
      />
      <View style={styles.scrim} />
      {caption ? (
        <Text testID="photo-band-caption" style={styles.caption} numberOfLines={2}>
          {caption}
        </Text>
      ) : null}
    </View>
  );
};

const createStyles = (
  { colors, radius, type, elevation }: ReturnType<typeof useAppTheme>,
  height: number,
) =>
  StyleSheet.create({
    card: {
      height,
      borderRadius: radius.xl,
      overflow: 'hidden',
      ...elevation.soft,
      marginBottom: SPACING.md,
      backgroundColor: colors.heroSurface,
    },
    image: { width: '100%', height: '100%' },
    scrim: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors.heroSurface,
      opacity: 0.28,
    },
    caption: {
      ...type.titleSm,
      color: colors.onHeroSurface,
      position: 'absolute',
      left: SPACING.lg,
      right: SPACING.lg,
      bottom: SPACING.md,
    },
  });
