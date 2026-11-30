import { useEffect, useMemo, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useI18n } from '@/shared/i18n/i18n';
import type { TranslationKey } from '@/shared/i18n/translations';
import { SPACING, type AppTheme, useAppTheme } from '@/shared/theme/theme';
import { Ionicons } from '@/shared/ui/Ionicons';
import type { PlanStep } from '../model/dayPlan';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface TodayPlanCardProps {
  /** Pasos tal como salen de `buildDayPlan`: el orden y el tope ya vienen resueltos. */
  steps: PlanStep[];
  /** Duración viva de Pomodoro: fijate que manda sobre el bloque sugerido. */
  focusMinutes: number;
  onFocus: (step: PlanStep) => void;
  onOpen: (step: PlanStep) => void;
  onCreateGoal: () => void;
  onFreeFocus: () => void;
}

// Las razones con fecha se resaltan para que vencimientos cercanos no se
// pierdan entre el resto del contexto; el resto va como texto secundario.
const DEADLINE_REASONS = new Set<TranslationKey>([
  'home.plan.reason.overdue',
  'home.plan.reason.dueToday',
  'home.plan.reason.dueTomorrow',
  'home.plan.reason.dueSoon',
]);

const RULED_LINE_GAP = 30;
const RULED_LINE_COUNT = 18;

const originOf = (
  step: PlanStep,
): { labelKey: TranslationKey; icon: 'flag-outline' | 'repeat' | 'git-commit-outline' } => {
  if (step.target.kind === 'habit') return { labelKey: 'home.habit', icon: 'repeat' };
  if (step.target.kind === 'milestone' && step.parentTitle) {
    return { labelKey: 'home.plan.origin.milestone', icon: 'git-commit-outline' };
  }
  return { labelKey: 'home.goal', icon: 'flag-outline' };
};

type Styles = ReturnType<typeof createStyles>;

/**
 * La hoja de la libreta: renglones, margen y cinta van detrás del contenido y
 * no reciben toques. Se dibujan con Views en vez de una textura para que el
 * papel acompañe en claro y oscuro sin cargar un asset nuevo.
 */
const PaperBackdrop = ({ styles }: { styles: Styles }) => (
  <>
    <View pointerEvents="none" style={styles.paperWash} />
    <View pointerEvents="none" style={styles.paperRules}>
      {Array.from({ length: RULED_LINE_COUNT }, (_, index) => (
        <View key={index} style={[styles.paperRule, { top: 22 + index * RULED_LINE_GAP }]} />
      ))}
    </View>
    <View pointerEvents="none" style={styles.paperMargin} />
    <View pointerEvents="none" style={styles.tape} />
  </>
);

export const TodayPlanCard = ({
  steps,
  focusMinutes,
  onFocus,
  onOpen,
  onCreateGoal,
  onFreeFocus,
}: TodayPlanCardProps) => {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();
  const focusScale = useRef(new Animated.Value(1)).current;
  useEffect(() => () => focusScale.stopAnimation(), [focusScale]);
  const animateFocus = (value: number) => {
    Animated.timing(focusScale, {
      toValue: value,
      duration: 100,
      useNativeDriver: true,
    }).start();
  };

  const header = (
    <View style={styles.header}>
      <View style={styles.headerLabel}>
        <Ionicons name="pencil" size={12} color={colors.flame} />
        <Text style={styles.eyebrow}>{t('home.plan.title')}</Text>
      </View>
      <Text style={styles.subtitle}>{t('home.plan.subtitle')}</Text>
    </View>
  );

  if (steps.length === 0) {
    return (
      <View style={styles.card} testID="today-plan-empty">
        <PaperBackdrop styles={styles} />
        {header}
        <Text style={styles.emptyTitle}>{t('home.plan.emptyTitle')}</Text>
        <Text style={styles.emptyBody}>{t('home.plan.emptyBody')}</Text>
        <View style={styles.emptyActions}>
          <TouchableOpacity
            style={styles.focusButton}
            onPress={onCreateGoal}
            accessibilityRole="button"
            accessibilityLabel={t('home.plan.emptyGoal')}
          >
            <View pointerEvents="none" style={styles.stampInset} />
            <Ionicons name="flag-outline" size={17} color={colors.onFlame} />
            <Text style={styles.focusButtonText}>{t('home.plan.emptyGoal')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={onFreeFocus}
            accessibilityRole="button"
            accessibilityLabel={t('home.plan.emptyFocus')}
          >
            <Ionicons name="timer-outline" size={17} color={colors.onSurface} />
            <Text style={styles.secondaryButtonText}>{t('home.plan.emptyFocus')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const [first, ...rest] = steps as [PlanStep, ...PlanStep[]];

  const renderMeta = (step: PlanStep) => {
    const origin = originOf(step);
    const isDeadline = DEADLINE_REASONS.has(step.reasonKey);
    return (
      <View style={styles.metaRow}>
        <View style={styles.origin}>
          <Ionicons name={origin.icon} size={14} color={colors.onSurfaceVariant} />
          <Text style={styles.originText} numberOfLines={1}>
            {step.parentTitle
              ? t(origin.labelKey, { title: step.parentTitle })
              : t(origin.labelKey)}
          </Text>
        </View>
        <Text
          style={isDeadline ? styles.deadlineChip : styles.reasonText}
          numberOfLines={1}
          testID={`today-plan-reason-${step.id}`}
        >
          {t(step.reasonKey, step.reasonParams)}
        </Text>
      </View>
    );
  };

  return (
    <View style={styles.card} testID="today-plan">
      <PaperBackdrop styles={styles} />
      {header}

      <View testID="today-plan-step" style={styles.step}>
        <View style={styles.stepNumber}>
          <Text style={styles.stepNumberText}>1</Text>
        </View>
        <View style={styles.stepBody}>
          <TouchableOpacity
            onPress={() => onOpen(first)}
            accessibilityRole="button"
            activeOpacity={0.75}
          >
            {/* El marcador va detrás del texto, no como fondo de toda la fila:
                así el renglón sigue leyéndose como una libreta. */}
            <View style={styles.highlight}>
              <Text style={styles.firstTitle} numberOfLines={2}>
                {first.title}
              </Text>
            </View>
          </TouchableOpacity>
          {renderMeta(first)}
          <View style={styles.focusRow}>
            <AnimatedPressable
              style={[styles.focusButton, { transform: [{ scale: focusScale }] }]}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                onFocus(first);
              }}
              onPressIn={() => animateFocus(0.97)}
              onPressOut={() => animateFocus(1)}
              accessibilityRole="button"
              accessibilityLabel={t('home.plan.focusA11y', {
                title: first.title,
                minutes: focusMinutes,
              })}
              testID="today-plan-focus"
            >
              <View pointerEvents="none" style={styles.stampInset} />
              <View style={styles.playCircle}>
                <Ionicons name="play" size={15} color={colors.flame} />
              </View>
              <Text style={styles.focusButtonText} numberOfLines={1}>
                {`${t('home.plan.focus')} · ${t('home.plan.minutes', { minutes: focusMinutes })}`}
              </Text>
            </AnimatedPressable>
          </View>
        </View>
      </View>

      {rest.map((step, index) => (
        <View key={step.id} testID="today-plan-step" style={styles.restStep}>
          <View style={styles.stepNumber}>
            <Text style={styles.stepNumberText}>{index + 2}</Text>
          </View>
          <View style={styles.stepBody}>
            <TouchableOpacity
              onPress={() => onOpen(step)}
              accessibilityRole="button"
              activeOpacity={0.75}
            >
              <Text style={styles.restTitle} numberOfLines={2}>
                {step.title}
              </Text>
            </TouchableOpacity>
            {renderMeta(step)}
          </View>
        </View>
      ))}
    </View>
  );
};

const createStyles = ({ colors, radius, type, elevation, scheme }: AppTheme) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: scheme === 'dark' ? colors.outlineVariant : colors.flameOutline,
      ...elevation.soft,
      borderRadius: radius.lg,
      padding: SPACING.lg,
      paddingTop: SPACING.lg + 4,
      marginBottom: SPACING.md,
    },
    // Un velo cálido sobre la superficie convierte el blanco en papel sin
    // inventar un color nuevo fuera de los tokens.
    paperWash: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: colors.flameContainer,
      opacity: scheme === 'dark' ? 0.06 : 0.18,
      borderRadius: radius.lg,
    },
    paperRules: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      overflow: 'hidden',
      borderRadius: radius.lg,
    },
    paperRule: {
      position: 'absolute',
      left: 0,
      right: 0,
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.flameOutline,
      opacity: 0.55,
    },
    paperMargin: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 18,
      width: StyleSheet.hairlineWidth,
      backgroundColor: colors.flameOutline,
      opacity: 0.8,
    },
    tape: {
      position: 'absolute',
      top: -9,
      left: '50%',
      marginLeft: -36,
      width: 72,
      height: 18,
      borderRadius: 2,
      backgroundColor: colors.flameContainer,
      opacity: 0.92,
      transform: [{ rotate: '-2deg' }],
    },
    header: { marginBottom: SPACING.sm },
    headerLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    eyebrow: {
      ...type.brandLabel,
      color: colors.onSurfaceVariant,
    },
    subtitle: {
      ...type.bodySm,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    step: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      paddingTop: SPACING.xs,
    },
    stepBody: { flex: 1, minWidth: 0 },
    stepNumber: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: colors.flame,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 3,
    },
    stepNumberText: { ...type.labelMd, color: colors.onSurfaceVariant },
    highlight: {
      alignSelf: 'flex-start',
      backgroundColor: colors.flameContainer,
      borderRadius: 2,
      paddingHorizontal: 4,
      marginLeft: -4,
      marginBottom: SPACING.xs,
    },
    firstTitle: { ...type.brandDisplaySm, color: colors.onSurface },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: SPACING.sm,
      marginTop: 2,
    },
    origin: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
    originText: { ...type.bodySm, color: colors.onSurfaceVariant, flexShrink: 1 },
    reasonText: { ...type.bodySm, color: colors.onSurfaceVariant },
    deadlineChip: {
      ...type.labelSm,
      color: colors.onFlame,
      backgroundColor: colors.flame,
      borderRadius: radius.xs,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 2,
      overflow: 'hidden',
    },
    focusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      marginTop: SPACING.md,
    },
    focusButton: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      backgroundColor: colors.flame,
      borderRadius: radius.md,
      paddingHorizontal: SPACING.md,
      minHeight: 52,
      overflow: 'hidden',
    },
    // El borde punteado por dentro hace que el CTA se lea como un sello
    // pegado a la hoja, no como una píldora más del sistema.
    stampInset: {
      position: 'absolute',
      top: 4,
      left: 4,
      right: 4,
      bottom: 4,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.onFlame,
      opacity: 0.45,
    },
    focusButtonText: { ...type.labelLg, color: colors.onFlame, flexShrink: 1 },
    playCircle: {
      width: 26,
      height: 26,
      borderRadius: radius.full,
      backgroundColor: colors.onFlame,
      alignItems: 'center',
      justifyContent: 'center',
    },
    restStep: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.flameOutline,
      marginTop: SPACING.md,
      paddingTop: SPACING.md,
    },
    restTitle: { ...type.brandTitle, color: colors.onSurface, marginBottom: 1 },
    emptyTitle: {
      ...type.brandDisplaySm,
      color: colors.onSurface,
      marginTop: SPACING.xs,
    },
    emptyBody: {
      ...type.bodySm,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    emptyActions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
      marginTop: SPACING.md,
    },
    secondaryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderWidth: 1,
      borderColor: colors.outline,
      borderRadius: radius.md,
      paddingHorizontal: SPACING.lg,
      minHeight: 44,
    },
    secondaryButtonText: { ...type.labelLg, color: colors.onSurface },
  });
