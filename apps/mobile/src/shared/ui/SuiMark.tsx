import React, { useMemo } from 'react';
import { Image, type ImageStyle, type StyleProp } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { SUI_BRAND } from '@/shared/theme/brand';
import { useAppTheme } from '@/shared/theme/theme';

export type SuiMarkVariant = 'isologo' | 'isotype';
export type SuiMarkTone = 'brand' | 'inverse' | 'monochrome';

type Props = {
  variant?: SuiMarkVariant;
  tone?: SuiMarkTone;
  size: number;
  accessible?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ImageStyle>;
};

const SOURCES = {
  isologo: require('../../../assets/brand/sui-isologo.png'),
  isotype: require('../../../assets/brand/sui-isotype.png'),
} as const;

const ASPECT_RATIOS: Record<SuiMarkVariant, number> = {
  isologo: 1024 / 745,
  isotype: 1024 / 622,
};

export const SuiMark = ({
  variant = 'isologo',
  tone = 'brand',
  size,
  accessible = false,
  accessibilityLabel = 'Sui',
  style,
}: Props) => {
  const { colors } = useAppTheme();
  const tintColor = useMemo(() => {
    if (tone === 'inverse') return SUI_BRAND.white;
    if (tone === 'monochrome') return colors.onSurface;
    return SUI_BRAND.blue;
  }, [colors.onSurface, tone]);

  return (
    <Image
      source={SOURCES[variant]}
      resizeMode="contain"
      tintColor={tintColor}
      style={[{ width: size * ASPECT_RATIOS[variant], height: size }, style]}
      accessible={accessible || undefined}
      accessibilityRole={accessible ? 'image' : undefined}
      accessibilityLabel={accessible ? accessibilityLabel : undefined}
    />
  );
};

export type PresencePose =
  | 'idle'
  | 'wink'
  | 'think'
  | 'read'
  | 'listen'
  | 'speak'
  | 'warm'
  | 'concern'
  | 'curious'
  | 'cheer'
  | 'nod'
  | 'shy';

type SuiAvatarProps = {
  size: number;
  pose?: PresencePose;
  layer?: 'all' | 'body' | 'eyes';
};

/**
 * Cada pose sale de escala y traslación de los dos grupos de ojo: no se agrega
 * un trazado nuevo, así el personaje sigue siendo el mismo y la marca no cambia.
 * La cara no dibuja boca (decisión de marca, `PULIDO_UI_UX.md` §1).
 */
const eyeScaleFor = (pose: PresencePose, side: 'left' | 'right'): number => {
  if (pose === 'warm') return 0.12;
  if (pose === 'think') return 0.82;
  if (pose === 'shy') return 0.5;
  if (pose === 'cheer') return 0.35;
  // Curioso: un ojo se entrecierra y el otro queda atento; lee como duda.
  if (pose === 'curious') return side === 'left' ? 0.7 : 1;
  return 1;
};

const eyeOffsetFor = (pose: PresencePose): string | undefined => {
  if (pose === 'think' || pose === 'curious') return 'translate(0 -5)';
  if (pose === 'read' || pose === 'concern') return 'translate(0 4)';
  if (pose === 'nod') return 'translate(0 2)';
  if (pose === 'shy') return 'translate(0 3)';
  return undefined;
};

export const SuiAvatar = React.memo(function SuiAvatar({
  size,
  pose = 'idle',
  layer = 'all',
}: SuiAvatarProps) {
  const { colors } = useAppTheme();
  return (
    <Svg width={size} height={size * (124 / 208)} viewBox="0 0 208 124" accessible={false}>
      {layer !== 'eyes' && (
        <Path
          d="M62 0 H146 C180.2 0 208 27.8 208 62 C208 96.2 180.2 124 146 124 H62 C27.8 124 0 96.2 0 62 C0 27.8 27.8 0 62 0 Z"
          fill={colors.primary}
        />
      )}
      {layer !== 'body' && (
        <G transform={eyeOffsetFor(pose)}>
          <G transform="translate(86 53) rotate(-4)">
            <G transform={`scale(1 ${eyeScaleFor(pose, 'left')})`}>
              <Path
                fill={colors.onPrimary}
                d="M-10.5 -11.5 C-10.5 -25.5 10.5 -25.5 10.5 -11.5 V11.5 C10.5 25.5 -10.5 25.5 -10.5 11.5 Z"
              />
            </G>
          </G>
          <G transform="translate(140 50) rotate(-4)">
            {pose === 'wink' ? (
              <Path
                d="M-11 0 H11"
                fill="none"
                stroke={colors.onPrimary}
                strokeWidth={7}
                strokeLinecap="round"
              />
            ) : (
              <G transform={`scale(1 ${eyeScaleFor(pose, 'right')})`}>
                <Path
                  fill={colors.onPrimary}
                  d="M-10.5 -11.5 C-10.5 -25.5 10.5 -25.5 10.5 -11.5 V11.5 C10.5 25.5 -10.5 25.5 -10.5 11.5 Z"
                />
              </G>
            )}
          </G>
        </G>
      )}
    </Svg>
  );
});
