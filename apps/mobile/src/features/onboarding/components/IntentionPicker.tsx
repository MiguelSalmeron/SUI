import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { UserIntention } from '@/shared/account/introTypes';
import { useI18n } from '@/shared/i18n/i18n';
import { SPACING, type AppTheme, useAppTheme } from '@/shared/theme/theme';
import { Ionicons, type IoniconName } from '@/shared/ui/Ionicons';
import { recordTelemetry } from '@/shared/observability/telemetry';
import { SuiAvatar } from '@/shared/ui/SuiMark';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import { OnboardingButton, OnboardingEntrance } from './OnboardingMotion';

interface IntentionPickerProps {
  selected: UserIntention;
  onSelect: (intention: UserIntention) => void;
  onConfirm: () => void;
  busy?: boolean;
  review?: boolean;
}

const intentions: { id: UserIntention; icon: IoniconName }[] = [
  { id: 'goal', icon: 'flag-outline' },
  { id: 'habit', icon: 'repeat' },
  { id: 'agenda', icon: 'calendar-outline' },
  { id: 'explore', icon: 'compass-outline' },
];

export const IntentionPicker = ({
  selected,
  onSelect,
  onConfirm,
  busy = false,
  review = false,
}: IntentionPickerProps) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const compact = width <= 340;
  const personalityEnabled = useSettingsStore((state) => state.suiPersonalityEnabled);

  const choose = (intention: UserIntention) => {
    if (busy || selected === intention) return;
    onSelect(intention);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    if (!review) recordTelemetry('onboarding.intention_select', { intention });
  };

  return (
    <View>
      <Text style={styles.heading}>{t('onboarding.intentionTitle')}</Text>
      <View
        style={[styles.grid, compact && styles.compactGrid]}
        accessibilityRole="radiogroup"
        accessibilityLabel={t('onboarding.intentionTitle')}
      >
        {intentions.map(({ id, icon }, index) => (
          <View key={id} style={[styles.cell, compact && styles.compactCell]}>
            <OnboardingEntrance delay={180 + index * 60}>
              <OnboardingButton
                style={[
                  styles.option,
                  compact && styles.compactOption,
                  selected === id && styles.optionSelected,
                ]}
                onPress={() => choose(id)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`${t(`onboarding.intentions.${id}`)}. ${t(`onboarding.intentions.${id}Desc`)}`}
                accessibilityState={{ selected: selected === id }}
              >
                <View style={styles.optionHeader}>
                  <Ionicons name={icon} size={22} color={theme.colors.primary} />
                  <View style={styles.selectionMark}>
                    {selected === id ? (
                      <OnboardingEntrance key={id} duration={180}>
                        <Ionicons name="checkmark-circle" size={22} color={theme.colors.primary} />
                      </OnboardingEntrance>
                    ) : null}
                  </View>
                </View>
                <View style={styles.optionContent}>
                  <Text style={styles.optionTitle}>{t(`onboarding.intentions.${id}`)}</Text>
                  <Text style={styles.optionDescription}>
                    {t(`onboarding.intentions.${id}Desc`)}
                  </Text>
                </View>
              </OnboardingButton>
            </OnboardingEntrance>
          </View>
        ))}
      </View>

      {PRODUCT_CONFIG.suiPersonalityEnabled && personalityEnabled ? (
        <View style={styles.suiHint}>
          <SuiAvatar size={32} pose="curious" />
          <Text style={styles.suiHintText} accessibilityLiveRegion="polite">
            {t(`onboarding.sui.${selected}`)}
          </Text>
        </View>
      ) : null}
      <OnboardingEntrance delay={270}>
        <OnboardingButton
          style={styles.confirm}
          onPress={() => {
            if (!busy) onConfirm();
          }}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy, busy }}
        >
          {busy ? (
            <ActivityIndicator size={20} color={theme.colors.onPrimary} />
          ) : (
            <Text style={styles.confirmText}>
              {t(review ? 'welcome.returnHome' : 'welcome.start')}
            </Text>
          )}
        </OnboardingButton>
      </OnboardingEntrance>
    </View>
  );
};

const createStyles = ({ colors, radius, type }: AppTheme) =>
  StyleSheet.create({
    heading: {
      ...type.titleSm,
      color: colors.onSurface,
      marginTop: SPACING.sm,
      marginBottom: SPACING.xs,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    cell: { width: '48%', flexGrow: 1 },
    compactGrid: { flexDirection: 'column' },
    compactCell: { width: '100%' },
    option: {
      minHeight: 112,
      justifyContent: 'center',
      gap: SPACING.sm,
      padding: SPACING.sm,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      backgroundColor: colors.surfaceContainer,
    },
    compactOption: { minHeight: 68, flexDirection: 'row', alignItems: 'center' },
    optionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    optionSelected: { borderColor: colors.primary, backgroundColor: colors.primaryContainer },
    optionContent: { flexShrink: 1, minWidth: 0 },
    selectionMark: { width: 22 },
    optionTitle: { ...type.labelLg, color: colors.onSurface },
    optionDescription: { ...type.bodySm, color: colors.onSurfaceVariant, marginTop: SPACING.xs },
    suiHint: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      paddingVertical: SPACING.sm,
    },
    suiHintText: { ...type.bodySm, color: colors.onSurfaceVariant, flex: 1 },
    confirm: {
      minHeight: 52,
      backgroundColor: colors.primary,
      borderRadius: radius.full,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.lg,
      marginTop: SPACING.sm,
    },
    confirmText: { ...type.labelLg, color: colors.onPrimary, flexShrink: 1, textAlign: 'center' },
  });
