import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@/shared/ui/Ionicons';
import {
  SCREEN_CONTENT_BOTTOM_PADDING,
  SCREEN_MAX_CONTENT_WIDTH,
  SPACING,
  useAppTheme,
} from '@/shared/theme/theme';
import { ScreenIntro } from '@/shared/ui/ScreenIntro';
import { SuiDoodle } from '@/shared/ui/SuiDoodle';
import { ActionSheet, type ActionSheetAction } from '@/shared/ui/ActionSheet';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import {
  isHabitDueToday,
  localDateKey,
  recognizeFirstSave,
  useProductivityStore,
} from '@/shared/domain/productivity/public';
import type { Habit } from '@/shared/types/models';
import { useI18n } from '@/shared/i18n/i18n';
import type { MainTabParamList } from '@/shared/navigation/types';
import {
  enqueueMirror,
  collectMirrorCandidates,
  flushMirrorQueue,
} from '@/features/calendar/public';
import { getMirrorPreferences } from '@/shared/preferences/useSettingsStore';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import {
  AccountabilitySetupSheet,
  activateFollowUp,
  deactivateFollowUp,
  useAccountabilityStore,
  type SetupDraft,
} from '@/features/accountability/public';
import { HabitFormModal } from '../components/HabitFormModal';

type Filter = 'today' | 'all';

export const HabitsScreen = () => {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();
  const route = useRoute<RouteProp<MainTabParamList, 'Habits'>>();
  const navigation = useNavigation<BottomTabNavigationProp<MainTabParamList, 'Habits'>>();
  const habits = useProductivityStore((state) => state.habits);
  const goals = useProductivityStore((state) => state.goals);
  const addHabit = useProductivityStore((state) => state.addHabit);
  const updateHabit = useProductivityStore((state) => state.updateHabit);
  const isSeeded = useProductivityStore((state) => state.isSeeded);
  const personalizeSeeded = useProductivityStore((state) => state.personalizeSeeded);
  const toggleHabit = useProductivityStore((state) => state.toggleHabit);
  const freezeStreak = useProductivityStore((state) => state.freezeStreak);
  const removeHabit = useProductivityStore((state) => state.removeHabit);
  const [filter, setFilter] = useState<Filter>('today');
  const [formVisible, setFormVisible] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);
  const [followUpHabitId, setFollowUpHabitId] = useState<string | null>(null);
  const [actionsHabit, setActionsHabit] = useState<Habit | null>(null);
  const [removingHabit, setRemovingHabit] = useState<Habit | null>(null);
  const [missingNotice, setMissingNotice] = useState(false);
  // Retorno a origen: evita varar al usuario fuera de Agenda/Inicio.
  const returnToRef = useRef<keyof import('@/shared/navigation/types').MainTabParamList | null>(
    null,
  );
  const closeAndReturn = () => {
    const destination = returnToRef.current;
    returnToRef.current = null;
    if (destination === 'Overview' || destination === 'Calendar') navigation.navigate(destination);
  };
  const commitments = useAccountabilityStore((state) => state.commitments);
  const followUpHabit = habits.find((habit) => habit.id === followUpHabitId) ?? null;
  const followUpCommitment = followUpHabit
    ? (commitments.find(
        (item) => item.subjectType === 'habit' && item.subjectId === followUpHabit.id,
      ) ?? null)
    : null;

  useEffect(() => {
    if (!route.params?.create) return;
    if (route.params?.returnTo) returnToRef.current = route.params.returnTo;
    setEditingHabit(null);
    setFormVisible(true);
    navigation.setParams({ create: undefined, returnTo: undefined });
  }, [navigation, route.params?.create, route.params?.returnTo]);

  useEffect(() => {
    const editId = route.params?.editId;
    if (!editId) return;
    if (route.params?.returnTo) returnToRef.current = route.params.returnTo;
    const habit = habits.find((item) => item.id === editId);
    navigation.setParams({ editId: undefined, returnTo: undefined });
    if (!habit) {
      // Aviso en vez de silencio: el botón en agenda parecía roto si no pasaba nada.
      setMissingNotice(true);
      returnToRef.current = null;
      return;
    }
    setMissingNotice(false);
    setEditingHabit(habit);
    setFormVisible(true);
  }, [habits, navigation, t, route.params?.editId, route.params?.returnTo]);

  const todayHabits = useMemo(() => habits.filter((habit) => isHabitDueToday(habit)), [habits]);
  const completedToday = todayHabits.filter((habit) => habit.completed).length;
  const progress = todayHabits.length ? Math.round((completedToday / todayHabits.length) * 100) : 0;
  const visibleHabits = filter === 'today' ? todayHabits : habits;

  const tapHaptic = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  };

  const openActions = (habit: Habit) => setActionsHabit(habit);

  const buildActions = (habit: Habit): ActionSheetAction[] => {
    const frozen = Boolean(habit.frozenUntil && habit.frozenUntil >= localDateKey());
    return [
      ...(!frozen
        ? [
            {
              key: 'freeze',
              label: t('habits.protectStreak'),
              icon: 'snow-outline' as const,
              onPress: () => {
                tapHaptic();
                freezeStreak(habit.id);
              },
            },
          ]
        : []),
      ...(PRODUCT_CONFIG.accountabilityEnabled
        ? [
            {
              key: 'followUp',
              label: t('accountability.setup.cta'),
              icon: 'shield-checkmark-outline' as const,
              onPress: () => setFollowUpHabitId(habit.id),
            },
          ]
        : []),
      {
        key: 'remove',
        label: t('goals.remove'),
        icon: 'trash-outline',
        tone: 'destructive',
        onPress: () => setRemovingHabit(habit),
      },
    ];
  };

  const header = (
    <>
      <ScreenIntro
        title={t('habits.title')}
        subtitle={t('habits.subtitle')}
        actionLabel={t('habits.create')}
        onAction={() => {
          setEditingHabit(null);
          setFormVisible(true);
        }}
      />
      <View style={styles.todayCard}>
        <View style={styles.todayTopRow}>
          <View style={styles.todayCopy}>
            <Text style={styles.todayLabel}>{t('habits.todayConsistency')}</Text>
            <Text style={styles.todayCount}>
              {todayHabits.length
                ? t('habits.completedCount', { done: completedToday, total: todayHabits.length })
                : t('habits.noneToday')}
            </Text>
          </View>
          <View style={styles.percentCircle}>
            <Text style={styles.percentText}>{progress}%</Text>
          </View>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progress}%` }]} />
        </View>
        <Text style={styles.todayNote}>
          {progress === 100 && todayHabits.length
            ? t('habits.completeNote')
            : t('habits.progressNote')}
        </Text>
      </View>
      <View style={styles.filters} accessibilityRole="tablist">
        {(['today', 'all'] as const).map((value) => {
          const selected = filter === value;
          const count = value === 'today' ? todayHabits.length : habits.length;
          return (
            <TouchableOpacity
              key={value}
              style={[styles.filter, selected && styles.filterActive]}
              onPress={() => setFilter(value)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
            >
              <Text style={[styles.filterText, selected && styles.filterTextActive]}>
                {t(value === 'today' ? 'habits.today' : 'habits.mine')}
              </Text>
              <View style={[styles.countBadge, selected && styles.countBadgeActive]}>
                <Text style={[styles.countText, selected && styles.countTextActive]}>{count}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </>
  );

  return (
    <View style={styles.screen}>
      <FlatList
        data={visibleHabits}
        keyExtractor={(habit) => habit.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <SuiDoodle variant="rhythm" size={76} color={colors.secondary} />
            <Text style={styles.emptyTitle}>
              {filter === 'today' ? t('habits.emptyToday') : t('habits.emptyAll')}
            </Text>
            <Text style={styles.emptyText}>
              {filter === 'today' ? t('habits.emptyTodayBody') : t('habits.emptyAllBody')}
            </Text>
            {filter === 'today' && habits.length ? (
              <TouchableOpacity style={styles.emptyAction} onPress={() => setFilter('all')}>
                <Text style={styles.emptyActionText}>{t('habits.viewMine')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        }
        renderItem={({ item: habit }) => {
          const linkedGoal = goals.find((goal) => goal.id === habit.linkedGoalId);
          const frozen = Boolean(habit.frozenUntil && habit.frozenUntil >= localDateKey());
          const frequencyLabel =
            habit.frequency === 'daily'
              ? t('habits.everyDay')
              : t('habits.daysPerWeek', { count: habit.frequency.length });
          return (
            <View style={styles.habitCard}>
              <TouchableOpacity
                style={[styles.checkButton, habit.completed && styles.checkButtonDone]}
                onPress={() => {
                  tapHaptic();
                  toggleHabit(habit.id);
                }}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: habit.completed }}
                accessibilityLabel={habit.title}
              >
                {habit.completed ? (
                  <Ionicons name="checkmark" size={19} color={colors.onSecondary} />
                ) : null}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.habitCopy}
                onPress={() => {
                  setEditingHabit(habit);
                  setFormVisible(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={t('habits.editLabel', { title: habit.title })}
                accessibilityHint={t('habits.editHint')}
              >
                <Text
                  style={[styles.habitTitle, habit.completed && styles.habitDone]}
                  numberOfLines={2}
                >
                  {habit.title}
                </Text>
                <View style={styles.metadataRow}>
                  <Ionicons name="calendar-outline" size={13} color={colors.onSurfaceVariant} />
                  <Text style={styles.metadataText}>{frequencyLabel}</Text>
                </View>
                {linkedGoal ? (
                  <View style={styles.goalLink}>
                    <Ionicons name="flag-outline" size={13} color={colors.primary} />
                    <Text style={styles.goalLinkText} numberOfLines={1}>
                      {t('habits.drivesGoal', { title: linkedGoal.title })}
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>
              <View style={styles.trailing}>
                <View style={[styles.streakPill, frozen && styles.frozenPill]}>
                  <Ionicons
                    name={frozen ? 'snow-outline' : 'flame'}
                    size={15}
                    color={frozen ? colors.primary : colors.flame}
                  />
                  <Text style={[styles.streakText, frozen && { color: colors.primary }]}>
                    {habit.streak}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.menuButton}
                  onPress={() => openActions(habit)}
                  accessibilityRole="button"
                  accessibilityLabel={t('habits.actionsLabel', { title: habit.title })}
                >
                  <Ionicons name="ellipsis-horizontal" size={20} color={colors.onSurfaceVariant} />
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
      />
      <HabitFormModal
        visible={formVisible}
        initialHabit={editingHabit}
        goals={goals}
        onSubmit={(draft) => {
          const example = editingHabit && isSeeded(editingHabit.id);
          const saved = editingHabit ? updateHabit(editingHabit.id, draft) : addHabit(draft);
          if (!saved) return;
          if (editingHabit && example) personalizeSeeded(editingHabit.id);
          if (!editingHabit || example) recognizeFirstSave();
          setFormVisible(false);
          setEditingHabit(null);
          setFilter('today');
          closeAndReturn();
          void (async () => {
            const state = useProductivityStore.getState();
            for (const job of collectMirrorCandidates(
              state.goals,
              state.habits,
              getMirrorPreferences(),
            )) {
              await enqueueMirror(job);
            }
            await flushMirrorQueue();
          })();
        }}
        onCancel={() => {
          setFormVisible(false);
          setEditingHabit(null);
          closeAndReturn();
        }}
      />
      {PRODUCT_CONFIG.accountabilityEnabled ? (
        <AccountabilitySetupSheet
          visible={followUpHabitId !== null && Boolean(followUpHabit)}
          subjectType="habit"
          subjectTitle={followUpHabit?.title ?? ''}
          existing={followUpCommitment}
          onSubmit={(draft: SetupDraft) => {
            if (followUpHabit) {
              void activateFollowUp({
                subjectType: 'habit',
                subjectId: followUpHabit.id,
                nextAction: draft.nextAction,
                ...(draft.minimumAction ? { minimumAction: draft.minimumAction } : {}),
                ...(draft.durationMinutes ? { durationMinutes: draft.durationMinutes } : {}),
                intensity: draft.intensity,
                escalation: draft.escalation,
                schedule: draft.schedule,
              });
            }
            setFollowUpHabitId(null);
          }}
          onDisable={
            followUpHabit && followUpCommitment
              ? () => {
                  void deactivateFollowUp('habit', followUpHabit.id);
                  setFollowUpHabitId(null);
                }
              : undefined
          }
          onCancel={() => setFollowUpHabitId(null)}
        />
      ) : null}
      <ActionSheet
        visible={actionsHabit !== null}
        title={actionsHabit?.title ?? ''}
        subtitle={t('habits.chooseAction')}
        actions={actionsHabit ? buildActions(actionsHabit) : []}
        cancelLabel={t('common.cancel')}
        onClose={() => setActionsHabit(null)}
      />
      <ConfirmModal
        visible={removingHabit !== null}
        testID="habit-delete-confirm"
        title={t('habits.delete')}
        message={t('habits.deleteBody', { title: removingHabit?.title ?? '' })}
        confirmLabel={t('goals.remove')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={() => {
          if (!removingHabit) return;
          removeHabit(removingHabit.id);
          void enqueueMirror({
            suiId: removingHabit.id,
            suiType: 'habit',
            operation: 'delete',
          });
          setRemovingHabit(null);
        }}
        onCancel={() => setRemovingHabit(null)}
      />
      <ActionSheet
        visible={missingNotice}
        title={t('habits.missing')}
        subtitle={t('habits.missingBody')}
        actions={[]}
        cancelLabel={t('common.close')}
        onClose={() => setMissingNotice(false)}
      />
    </View>
  );
};

const createStyles = (theme: ReturnType<typeof useAppTheme>) => {
  const { colors, radius, type, elevation, scheme } = theme;
  const floatingBorder = scheme === 'dark' ? StyleSheet.hairlineWidth : 0;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: {
      width: '100%',
      maxWidth: SCREEN_MAX_CONTENT_WIDTH,
      alignSelf: 'center',
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.sm,
      paddingBottom: SCREEN_CONTENT_BOTTOM_PADDING,
      gap: SPACING.sm,
    },
    todayCard: {
      backgroundColor: colors.secondaryContainer,
      borderRadius: radius.xl,
      padding: SPACING.lg,
      marginBottom: SPACING.sm,
      ...elevation.soft,
    },
    todayTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: SPACING.md,
    },
    todayCopy: { flex: 1 },
    todayLabel: { ...type.titleMd, color: colors.onSecondaryContainer },
    todayCount: { ...type.bodySm, color: colors.onSecondaryContainer, opacity: 0.75, marginTop: 1 },
    percentCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    percentText: { ...type.brandDisplaySm, color: colors.secondary },
    progressTrack: {
      height: 8,
      borderRadius: radius.full,
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    progressFill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.flame },
    todayNote: {
      ...type.bodySm,
      color: colors.onSecondaryContainer,
      opacity: 0.8,
      marginTop: SPACING.sm,
    },
    filters: {
      flexDirection: 'row',
      gap: SPACING.xs,
      backgroundColor: colors.surfaceContainer,
      borderRadius: radius.lg,
      padding: SPACING.xs,
      marginBottom: SPACING.xs,
    },
    filter: {
      flex: 1,
      minHeight: 44,
      borderRadius: radius.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    filterActive: { backgroundColor: colors.surface },
    filterText: { ...type.labelMd, color: colors.onSurfaceVariant },
    filterTextActive: { color: colors.onSurface },
    countBadge: {
      minWidth: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: colors.surfaceContainerHighest,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 5,
    },
    countBadgeActive: { backgroundColor: colors.secondaryContainer },
    countText: { ...type.labelSm, color: colors.onSurfaceVariant },
    countTextActive: { color: colors.onSecondaryContainer },
    emptyCard: {
      minHeight: 260,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radius.xl,
      padding: SPACING.xl,
    },
    emptyTitle: { ...type.titleMd, color: colors.onSurface, textAlign: 'center' },
    emptyText: {
      ...type.bodyMd,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      marginTop: SPACING.xs,
    },
    emptyAction: {
      minHeight: 44,
      borderRadius: 22,
      backgroundColor: colors.secondary,
      justifyContent: 'center',
      paddingHorizontal: SPACING.lg,
      marginTop: SPACING.lg,
    },
    emptyActionText: { ...type.labelLg, color: colors.onSecondary },
    habitCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      backgroundColor: colors.surface,
      borderWidth: floatingBorder,
      borderColor: colors.outlineVariant,
      borderRadius: radius.xl,
      padding: SPACING.md,
      ...elevation.soft,
    },
    checkButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 1.5,
      borderColor: colors.outline,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkButtonDone: { backgroundColor: colors.secondary, borderColor: colors.secondary },
    habitCopy: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' },
    habitTitle: { ...type.titleMd, color: colors.onSurface },
    habitDone: { color: colors.onSurfaceVariant, textDecorationLine: 'line-through' },
    metadataRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
    metadataText: { ...type.bodySm, color: colors.onSurfaceVariant },
    goalLink: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
    goalLinkText: { ...type.bodySm, color: colors.primary, flex: 1 },
    trailing: { alignItems: 'center' },
    streakPill: {
      minWidth: 40,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.flameContainer,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      paddingHorizontal: 7,
    },
    frozenPill: { backgroundColor: colors.primaryContainer },
    streakText: { ...type.labelMd, color: colors.flame },
    menuButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  });
};
