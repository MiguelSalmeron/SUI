import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@/shared/ui/Ionicons';
import { AppTheme, SPACING, useAppTheme } from '@/shared/theme/theme';
import type { Achievement } from '@/shared/domain/productivity/pure';
import { useI18n } from '@/shared/i18n/i18n';
import type { TranslationKey } from '@/shared/i18n/translations';

type Props = {
  achievements: Achievement[];
  compact?: boolean;
};

export const AchievementGrid = ({ achievements, compact = false }: Props) => {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = useMemo(() => createStyles(theme, compact), [theme, compact]);
  const { t } = useI18n();
  const achievementTitle = (id: Achievement['id']) =>
    t(`achievement.${id}.title` as TranslationKey);
  const achievementBody = (id: Achievement['id']) => t(`achievement.${id}.body` as TranslationKey);
  const unlocked = achievements.filter((a) => a.unlocked);
  const locked = achievements.filter((a) => !a.unlocked);
  const display = compact ? unlocked.slice(0, 4) : achievements;

  if (compact && unlocked.length === 0) return null;

  const content = (
    <View style={styles.grid}>
      {display.map((a) => (
        <View
          key={a.id}
          style={[styles.badge, a.unlocked ? styles.badgeUnlocked : styles.badgeLocked]}
        >
          <View style={[styles.iconWrap, a.unlocked ? styles.iconUnlocked : styles.iconLocked]}>
            <Ionicons
              name={a.icon as keyof typeof Ionicons.glyphMap}
              size={compact ? 18 : 22}
              color={a.unlocked ? colors.onPrimary : colors.onSurfaceVariant}
            />
          </View>
          <Text
            style={[styles.badgeTitle, !a.unlocked && styles.badgeTitleLocked]}
            numberOfLines={1}
          >
            {achievementTitle(a.id)}
          </Text>
          {!compact && (
            <Text style={styles.badgeDesc} numberOfLines={2}>
              {achievementBody(a.id)}
            </Text>
          )}
        </View>
      ))}
    </View>
  );

  if (compact) {
    return (
      <View style={styles.compactSection}>
        <Text style={styles.sectionTitle}>
          {t('progress.achievementsUnlocked', {
            done: unlocked.length,
            total: achievements.length,
          })}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontal}
        >
          {unlocked.map((a) => (
            <View key={a.id} style={styles.compactBadge}>
              <View style={styles.compactIcon}>
                <Ionicons
                  name={a.icon as keyof typeof Ionicons.glyphMap}
                  size={20}
                  color={colors.onPrimary}
                />
              </View>
              <Text style={styles.compactTitle}>{achievementTitle(a.id)}</Text>
            </View>
          ))}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        {t('progress.achievements', { done: unlocked.length, total: achievements.length })}
      </Text>
      {content}
      {locked.length > 0 && (
        <Text style={styles.hint}>
          {locked.length === 1
            ? t('progress.lockedOne')
            : t('progress.lockedMany', { count: locked.length })}
        </Text>
      )}
    </View>
  );
};

const createStyles = ({ colors, type, radius, elevation, scheme }: AppTheme, compact: boolean) =>
  StyleSheet.create({
    section: {
      marginBottom: SPACING.md,
    },
    compactSection: {
      marginBottom: SPACING.sm,
    },
    sectionTitle: {
      ...type.titleMd,
      color: colors.onSurface,
      marginBottom: SPACING.sm,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: SPACING.sm,
    },
    badge: {
      ...elevation.soft,
      width: compact ? '30%' : '47%',
      borderRadius: radius.lg,
      padding: SPACING.md,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
    },
    badgeUnlocked: {
      borderWidth: 1,
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primary,
    },
    badgeLocked: {
      backgroundColor: colors.surfaceContainer,
      borderColor: colors.outlineVariant,
      opacity: 0.6,
    },
    iconWrap: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: SPACING.xs,
    },
    iconUnlocked: {
      backgroundColor: colors.primary,
    },
    iconLocked: {
      backgroundColor: colors.outlineVariant,
    },
    badgeTitle: {
      ...type.brandLabel,
      color: colors.onSurface,
    },
    badgeTitleLocked: {
      color: colors.onSurfaceVariant,
    },
    badgeDesc: {
      ...type.bodySm,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    hint: {
      ...type.labelMd,
      color: colors.onSurfaceVariant,
      marginTop: SPACING.sm,
    },
    horizontal: {
      gap: SPACING.sm,
      paddingRight: SPACING.md,
    },
    compactBadge: {
      ...elevation.soft,
      alignItems: 'center',
      backgroundColor: colors.primaryContainer,
      borderRadius: radius.lg,
      padding: SPACING.sm,
      paddingHorizontal: SPACING.md,
      borderColor: colors.primary,
      borderWidth: 1,
      minWidth: 90,
    },
    compactIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    compactTitle: {
      ...type.brandLabel,
      color: colors.onPrimaryContainer,
      textAlign: 'center',
      minHeight: type.brandLabel.lineHeight * 2,
    },
  });
