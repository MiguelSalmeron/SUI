import { usePlanningCalendar } from '@/shared/infrastructure/calendar/planningCalendar';
import {
  PlanningPanel,
  blocksForDate,
  checkInForToday,
  restrictBlocksToAvailableMinutes,
  usePlanningStore,
} from '@/features/planning/public';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@/shared/ui/Ionicons';
import {
  useFocusEffect,
  useNavigation,
  type CompositeNavigationProp,
} from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import {
  SCREEN_CONTENT_BOTTOM_PADDING,
  SCREEN_MAX_CONTENT_WIDTH,
  SPACING,
  useAppTheme,
} from '@/shared/theme/theme';
import { Skeleton } from '@/shared/ui/Skeleton';
import { saveChatDraft } from '@/features/chat/public';
import { buildUnifiedTimeline, loadCachedGoogleEvents } from '@/features/calendar/public';
import {
  hasActivePomodoroSession,
  PomodoroCard,
  usePomodoroStore,
} from '@/features/pomodoro/public';
import type { GoogleEvent, TimelineItem } from '@/shared/types/models';
import { localDateKey, useProductivityStore } from '@/shared/domain/productivity/public';
import type { MainTabParamList, RootStackParamList } from '@/shared/navigation/types';
import { SuiDoodle } from '@/shared/ui/SuiDoodle';
import { PhotoBand } from '@/shared/ui/PhotoBand';
import { Reveal } from '@/shared/ui/Reveal';
import { useI18n } from '@/shared/i18n/i18n';
import type { TranslationKey } from '@/shared/i18n/translations';
import { FirstRunSpotlight } from '../components/FirstRunSpotlight';
import { NightlyReportModal } from '../components/NightlyReportModal';
import { NightlyRitualCard } from '../components/NightlyRitualCard';
import { SuiMoodPrompt } from '../components/SuiMoodPrompt';
import { useNightlyRitual } from '../hooks/useNightlyRitual';
import { ResumeNudge } from '../components/ResumeNudge';
import { StarterSeedBanner } from '../components/StarterSeedBanner';
import { TodayPlanCard } from '../components/TodayPlanCard';
import { SuiBubble } from '../components/SuiBubble';
import { useSuiContext } from '../hooks/useSuiContext';
import { useFirstRunSpotlight } from '../hooks/useFirstRunSpotlight';
import { useSuiReactions } from '@/shared/events/useSuiReactions';
import type { SuiReactionEvent } from '@/shared/sui/reactions';
import { rememberSuiCompletion } from '@/shared/sui/suiMemoryStore';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import { buildDayPlan, type PlanStep } from '../model/dayPlan';

type OverviewNavigation = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'Overview'>,
  NativeStackNavigationProp<RootStackParamList>
>;

const originPresentation = (
  item: TimelineItem,
): { labelKey: TranslationKey; icon: keyof typeof Ionicons.glyphMap } => {
  if (item.origin === 'habit') return { labelKey: 'home.habit', icon: 'repeat' };
  if (item.origin === 'goal') return { labelKey: 'home.goal', icon: 'flag-outline' };
  return { labelKey: 'home.calendar', icon: 'calendar-outline' };
};

export const OverviewScreen = () => {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const navigation = useNavigation<OverviewNavigation>();
  const { t, formatDate } = useI18n();
  const spotlight = useFirstRunSpotlight();
  const localLoaded = useProductivityStore((s) => s.localLoaded);
  const goals = useProductivityStore((s) => s.goals);
  const habits = useProductivityStore((s) => s.habits);
  const streak = useProductivityStore((s) => s.streak);
  const totalXp = useProductivityStore((s) => s.totalXp);
  const lastCompletedDate = useProductivityStore((s) => s.lastCompletedDate);
  const toggleHabit = useProductivityStore((s) => s.toggleHabit);
  const toggleGoal = useProductivityStore((s) => s.toggleGoal);
  // La sesión libre usa la preferencia; el plan muestra la duración de su paso.
  const focusMinutes = usePomodoroStore((s) => s.minutes);
  const isSeeded = useProductivityStore((s) => s.isSeeded);
  const dismissSeeded = useProductivityStore((s) => s.dismissSeeded);

  const calendar = usePlanningCalendar();
  const planning = usePlanningStore();
  const adaptive =
    PRODUCT_CONFIG.adaptivePlanningEnabled &&
    planning.loaded &&
    planning.profile.preferences.enabled;
  const [cachedEvents, setGoogleEvents] = useState<GoogleEvent[]>([]);
  const googleEvents = PRODUCT_CONFIG.adaptivePlanningEnabled ? calendar.data : cachedEvents;
  const [now, setNow] = useState(() => new Date());
  const [ritualOpen, setRitualOpen] = useState(false);
  const openingChat = useRef(false);
  const todayKey = localDateKey(now);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const refresh = () => {
        setNow(new Date());
        void loadCachedGoogleEvents()
          .then((events) => {
            if (active) setGoogleEvents(events);
          })
          .catch(() => undefined);
      };
      refresh();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') refresh();
      });
      const timer = setInterval(() => setNow(new Date()), 60_000);
      return () => {
        active = false;
        subscription.remove();
        clearInterval(timer);
      };
    }, []),
  );

  const timelineItems = useMemo(
    () => buildUnifiedTimeline(todayKey, googleEvents, goals, adaptive ? [] : habits),
    [todayKey, googleEvents, goals, habits, adaptive],
  );
  const seededGoal = goals.find((goal) => isSeeded(goal.id));
  const seededHabit = habits.find((habit) => isSeeded(habit.id));
  const actionableItems = useMemo(
    () => timelineItems.filter((item) => item.origin !== 'google_calendar'),
    [timelineItems],
  );
  const completedCount = actionableItems.filter((item) => item.completed).length;
  const progress = actionableItems.length
    ? Math.round((completedCount / actionableItems.length) * 100)
    : 0;
  const dayPlan = useMemo(() => {
    // El check-in del día (energía + minutos) recorta el plan en ambos modos:
    // en adaptivo se recortan los bloques de hoy; en modo libre pasa a
    // buildDayPlan y declarar cero minutos se traduce en un día sin plan.
    // El check-in sólo se declara con planificación adaptiva activada, pero si
    // el flag se apaga después, lo declarado hoy sigue mandando hasta caducar.
    const checkInToday = checkInForToday(planning.checkIn, todayKey);
    if (adaptive) {
      return restrictBlocksToAvailableMinutes(
        blocksForDate(planning.blocks, todayKey).filter((block) => block.status !== 'completed'),
        checkInToday?.declaredMinutes ?? null,
      ).map((block) => block.step);
    }
    if (checkInToday?.declaredMinutes === 0) return [];
    return buildDayPlan({
      goals,
      habits,
      energy: checkInToday?.energy ?? 'normal',
      availableTime: checkInToday?.availableTime ?? null,
      now,
    });
  }, [goals, habits, now, adaptive, planning.checkIn, planning.blocks, todayKey]);
  const bubble = useSuiContext({ goals, habits, timelineItems, dayPlan, now }, localLoaded);
  // En Inicio no hay streaming de chat, así que la guarda de voz siempre pasa;
  // lo que sí manda es el switch de Ajustes y el flag de producto.
  const personalityEnabled = useSettingsStore((s) => s.suiPersonalityEnabled);
  const rememberCompletion = useCallback((event: SuiReactionEvent, subjectId: string) => {
    // Sólo se recuerda el hecho para mañana; nunca historial ni chat. El id
    // viene del evento para no confundirlo con un sujeto viejo ya completado.
    const state = useProductivityStore.getState();
    const title =
      event === 'productivity.goalCompleted'
        ? (state.goals.find((goal) => goal.id === subjectId)?.title ?? '')
        : event === 'productivity.habitCompleted'
          ? (state.habits.find((habit) => habit.id === subjectId)?.title ?? '')
          : '';
    if (!title) return;
    void rememberSuiCompletion({
      kind:
        event === 'productivity.goalCompleted'
          ? 'goal'
          : event === 'productivity.habitCompleted'
            ? 'habit'
            : event === 'productivity.milestoneCompleted'
              ? 'milestone'
              : 'perfect_day',
      title,
      now: new Date(),
      streak: state.streak,
    }).catch(() => undefined);
  }, []);
  useSuiReactions({
    enabled: personalityEnabled && PRODUCT_CONFIG.suiPersonalityEnabled,
    streaming: false,
    onCompleted: rememberCompletion,
  });
  // El ritual de cierre reusa `NightlyReportModal`, que estaba huérfano: sólo
  // decide si se ofrece, nunca manda una notificación por su cuenta.
  const ritual = useNightlyRitual({
    now,
    hasSubjects: goals.length > 0 || habits.length > 0,
    open: ritualOpen,
  });
  const nightlyStats = useMemo(
    () => ({
      completed: timelineItems.filter((item) => item.completed).map((item) => item.title),
      pending: timelineItems.filter((item) => !item.completed).map((item) => item.title),
      streak,
    }),
    [timelineItems, streak],
  );

  const openBubble = async () => {
    if (!bubble.context || openingChat.current) return;
    openingChat.current = true;
    try {
      await saveChatDraft(t(bubble.context.draftKey, bubble.context.values), bubble.context.focus);
      navigation.navigate('Chat', { focusInput: true });
    } catch {
      Alert.alert(t('home.bubble.draftErrorTitle'), t('home.bubble.draftError'));
    } finally {
      openingChat.current = false;
    }
  };

  const focusStep = (step: PlanStep) => {
    // Si la sesión corre o quedó pausada, conservá su objetivo y duración: sólo
    // se abre Pomodoro para que el usuario vea lo que tiene en curso.
    const pomodoro = usePomodoroStore.getState();
    if (hasActivePomodoroSession(pomodoro)) {
      navigation.navigate('Pomodoro');
      return;
    }
    pomodoro.setFocusTarget(step.target, step.blockMinutes);
    navigation.navigate('Pomodoro', { target: step.target, sessionMinutes: step.blockMinutes });
  };

  const openStep = (step: PlanStep) => {
    if (step.target.kind === 'habit') {
      navigation.navigate('Habits', { editId: step.target.habitId, returnTo: 'Overview' });
    } else {
      navigation.navigate('Goals', { editId: step.target.goalId, returnTo: 'Overview' });
    }
  };

  const handleToggleItem = (item: TimelineItem) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    if (item.origin === 'habit') {
      toggleHabit(item.originalId);
    } else if (item.origin === 'goal') {
      toggleGoal(item.originalId);
    }
  };

  if (!localLoaded) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Skeleton height={58} radius="lg" />
        <Skeleton height={170} radius="xl" />
        <Skeleton height={92} radius="lg" />
        <Skeleton height={220} radius="lg" />
      </ScrollView>
    );
  }

  const formattedToday = formatDate(new Date(`${todayKey}T00:00:00`), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const emptyState = goals.length === 0 && habits.length === 0;
  const { userIntention } = spotlight;
  const showFirstRun =
    emptyState ||
    (spotlight.visible &&
      goals.every((goal) => isSeeded(goal.id)) &&
      habits.every((habit) => isSeeded(habit.id)));
  const firstRunAction = {
    goal: { icon: 'flag-outline', label: 'home.firstGoal' },
    habit: { icon: 'repeat', label: 'home.firstHabit' },
    agenda: { icon: 'calendar-outline', label: 'home.firstRun.agendaAction' },
    explore: { icon: 'flag-outline', label: 'home.firstGoal' },
  } as const;
  const action = firstRunAction[userIntention];
  const example =
    userIntention === 'habit' ? seededHabit : userIntention === 'agenda' ? undefined : seededGoal;
  const openSeedGoal = (id: string) =>
    navigation.navigate('Goals', { editId: id, returnTo: 'Overview' });
  const openSeedHabit = (id: string) =>
    navigation.navigate('Habits', { editId: id, returnTo: 'Overview' });
  const startFirstRun = () => {
    if (userIntention === 'agenda') {
      navigation.navigate('Calendar', { today: true });
    } else if (userIntention === 'habit') {
      if (example) openSeedHabit(example.id);
      else navigation.navigate('Habits', { create: true });
    } else if (example) {
      openSeedGoal(example.id);
    } else {
      navigation.navigate('Goals', { create: true });
    }
  };

  const openItem = (item: TimelineItem) => {
    if (item.origin === 'goal')
      navigation.navigate('Goals', { editId: item.originalId, returnTo: 'Overview' });
    if (item.origin === 'habit')
      navigation.navigate('Habits', { editId: item.originalId, returnTo: 'Overview' });
  };

  return (
    <View style={styles.screenContainer}>
      <FlatList
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        data={emptyState ? [] : timelineItems}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <>
            <View style={styles.intro}>
              <Text style={styles.title}>
                {formattedToday.charAt(0).toLocaleUpperCase() + formattedToday.slice(1)}
              </Text>
              {/* Trazo corto bajo la fecha: marca de mano, no adorno animado. */}
              <Svg
                width={124}
                height={10}
                viewBox="0 0 124 10"
                style={styles.titleScribble}
                accessible={false}
              >
                <Path
                  d="M2 6C22 1 39 8 60 5s38-3 62 1"
                  fill="none"
                  stroke={colors.flame}
                  strokeWidth={3}
                  strokeLinecap="round"
                />
              </Svg>
              <Text style={styles.subtitle}>{t('home.subtitle')}</Text>
            </View>
            {!emptyState && !showFirstRun && bubble.context ? (
              <SuiBubble
                context={bubble.context}
                mood={bubble.mood}
                onOpen={() => void openBubble()}
                onDismiss={bubble.dismiss}
              />
            ) : null}
            {!emptyState && !showFirstRun && bubble.askMood ? (
              <SuiMoodPrompt onSelect={bubble.selectMood} onSkip={bubble.skipMood} />
            ) : null}
            {showFirstRun ? (
              <View style={styles.firstRunCard}>
                <Text style={styles.firstRunTitle}>
                  {userIntention === 'explore'
                    ? t('home.emptyTitle')
                    : t(`onboarding.intentions.${userIntention}`)}
                </Text>
                {spotlight.visible ? (
                  <FirstRunSpotlight
                    text={t(`home.firstRun.${userIntention}`)}
                    onDismiss={spotlight.dismiss}
                  />
                ) : null}
                <View style={styles.firstRunActions}>
                  <TouchableOpacity
                    style={styles.firstRunPrimary}
                    onPress={startFirstRun}
                    accessibilityRole="button"
                  >
                    <Ionicons name={action.icon} size={18} color={colors.onPrimary} />
                    <Text style={styles.firstRunPrimaryText}>
                      {example ? t('home.firstRun.editExample') : t(action.label)}
                    </Text>
                  </TouchableOpacity>
                  {userIntention === 'explore' ? (
                    <TouchableOpacity
                      style={styles.firstRunSecondary}
                      onPress={() => navigation.navigate('Habits', { create: true })}
                      accessibilityRole="button"
                    >
                      <Ionicons name="repeat" size={18} color={colors.primary} />
                      <Text style={styles.firstRunSecondaryText}>{t('home.firstHabit')}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            ) : null}
            {emptyState ? (
              <PhotoBand
                source={require('../../../../assets/photos/inicio-band.jpg')}
                caption={t('home.photoCaption')}
              />
            ) : (
              <>
                {seededGoal || seededHabit ? (
                  <StarterSeedBanner
                    goalTitle={seededGoal?.title}
                    habitTitle={seededHabit?.title}
                    onPersonalize={
                      showFirstRun && example
                        ? undefined
                        : () => {
                            if (seededHabit && (userIntention === 'habit' || !seededGoal)) {
                              openSeedHabit(seededHabit.id);
                            } else if (seededGoal) {
                              openSeedGoal(seededGoal.id);
                            }
                          }
                    }
                    onDismiss={() => {
                      if (seededGoal) dismissSeeded(seededGoal.id);
                      if (seededHabit) dismissSeeded(seededHabit.id);
                    }}
                  />
                ) : null}
                <PlanningPanel />
                {dayPlan[0] && !adaptive ? (
                  <ResumeNudge
                    lastCompletedDate={lastCompletedDate}
                    onStart={() => focusStep(dayPlan[0]!)}
                  />
                ) : null}
                <Reveal delay={40}>
                  {!adaptive ? (
                    <TodayPlanCard
                      steps={dayPlan}
                      focusMinutes={dayPlan[0]?.blockMinutes ?? focusMinutes}
                      onFocus={focusStep}
                      onOpen={openStep}
                      onCreateGoal={() => navigation.navigate('Goals', { create: true })}
                      onFreeFocus={() => {
                        usePomodoroStore.getState().setFocusTarget(null);
                        navigation.navigate('Pomodoro');
                      }}
                    />
                  ) : null}
                </Reveal>
                <Reveal delay={120}>
                  <TouchableOpacity
                    style={styles.progressBlock}
                    onPress={() => navigation.navigate('Progress')}
                    accessibilityRole="button"
                    accessibilityLabel={t('home.progressAccessibility', { progress })}
                    accessibilityHint={t('home.progressHint')}
                  >
                    <View style={styles.progressHeader}>
                      <View style={styles.progressCopy}>
                        <Text style={styles.progressLabel}>{t('home.dailyProgress')}</Text>
                        <Text style={styles.progressCount}>
                          {actionableItems.length
                            ? t('home.completedCount', {
                                done: completedCount,
                                total: actionableItems.length,
                              })
                            : t('home.noPending')}
                        </Text>
                      </View>
                      <Text style={styles.progressPercent}>{progress}%</Text>
                    </View>
                    {/* Marcas de la libreta en vez de una barra: cada casilla es
                        una actividad real y se completa de una en una. */}
                    <View style={styles.marksRow}>
                      {actionableItems.slice(0, 12).map((item) => (
                        <View
                          key={item.id}
                          style={[
                            styles.mark,
                            item.completed ? styles.markDone : styles.markPending,
                          ]}
                        >
                          {item.completed ? (
                            <Ionicons name="checkmark" size={13} color={colors.onSuccess} />
                          ) : null}
                        </View>
                      ))}
                      {actionableItems.length > 12 ? (
                        <Text style={styles.markOverflow}>{`+${actionableItems.length - 12}`}</Text>
                      ) : null}
                    </View>
                    <View style={styles.statsRow}>
                      <View style={[styles.statItem, styles.streakChip]}>
                        <Ionicons name="flame" size={16} color={colors.onFlameContainer} />
                        <Text style={[styles.statValue, styles.streakText]}>{streak}</Text>
                        <Text style={[styles.statLabel, styles.streakText]}>
                          {streak === 1 ? t('home.streakDay') : t('home.streakDays')}
                        </Text>
                      </View>
                      <View style={[styles.statItem, styles.xpChip]}>
                        <Ionicons name="sparkles" size={15} color={colors.onPrimaryContainer} />
                        <Text style={[styles.statValue, styles.xpText]}>{totalXp}</Text>
                        <Text style={[styles.statLabel, styles.xpText]}>{t('home.totalXp')}</Text>
                      </View>
                    </View>
                    <View style={styles.progressLink}>
                      <Text style={styles.progressLinkText}>{t('home.viewProgress')}</Text>
                      <Ionicons name="chevron-forward" size={17} color={colors.primary} />
                    </View>
                  </TouchableOpacity>
                </Reveal>
                <PomodoroCard onPress={() => navigation.navigate('Pomodoro')} />
                {ritual.available ? (
                  <NightlyRitualCard
                    onOpen={() => setRitualOpen(true)}
                    onDismiss={ritual.dismiss}
                  />
                ) : null}
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{t('home.agenda')}</Text>
                  <Text style={styles.sectionMeta}>
                    {timelineItems.length}{' '}
                    {timelineItems.length === 1 ? t('calendar.activity') : t('calendar.activities')}
                  </Text>
                </View>
              </>
            )}
          </>
        }
        ListEmptyComponent={
          emptyState ? null : (
            <View style={styles.emptyDayBox}>
              <SuiDoodle variant="sprout" size={62} color={colors.secondary} />
              <Text style={styles.emptyDayText}>{t('home.emptyAgenda')}</Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const presentation = originPresentation(item);
          const isGoogle = item.origin === 'google_calendar';
          const accent = item.origin === 'habit' ? colors.flame : colors.primary;
          return (
            <View style={styles.timelineRow}>
              <Text style={styles.itemTime}>{item.time ?? t('home.allDay')}</Text>
              <View style={styles.itemRail}>
                <Ionicons name={presentation.icon} size={16} color={accent} />
              </View>
              <TouchableOpacity
                style={styles.itemCopy}
                onPress={() => openItem(item)}
                disabled={isGoogle}
                accessibilityRole={isGoogle ? undefined : 'button'}
              >
                <Text style={styles.itemOrigin}>{t(presentation.labelKey)}</Text>
                <Text
                  style={[styles.itemTitle, item.completed && !isGoogle && styles.itemDone]}
                  numberOfLines={2}
                >
                  {item.title || t('calendar.untitledEvent')}
                </Text>
                {item.linkedGoalTitle ? (
                  <Text style={styles.itemLink} numberOfLines={1}>
                    {t('home.linkedGoal', { title: item.linkedGoalTitle })}
                  </Text>
                ) : null}
              </TouchableOpacity>
              {!isGoogle ? (
                <TouchableOpacity
                  style={styles.checkButton}
                  onPress={() => handleToggleItem(item)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.completed }}
                  accessibilityLabel={item.title || t('calendar.untitledEvent')}
                >
                  <View style={[styles.checkCircle, item.completed && styles.checkCircleDone]}>
                    {item.completed ? (
                      <Ionicons name="checkmark" size={14} color={colors.onSuccess} />
                    ) : null}
                  </View>
                </TouchableOpacity>
              ) : null}
            </View>
          );
        }}
      />
      <NightlyReportModal
        visible={ritualOpen}
        stats={nightlyStats}
        onClose={() => {
          setRitualOpen(false);
          ritual.dismiss();
        }}
      />
    </View>
  );
};

const createStyles = (theme: ReturnType<typeof useAppTheme>) => {
  const { colors, radius, type, scheme } = theme;
  return StyleSheet.create({
    screenContainer: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      width: '100%',
      maxWidth: SCREEN_MAX_CONTENT_WIDTH,
      alignSelf: 'center',
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.sm,
      paddingBottom: SCREEN_CONTENT_BOTTOM_PADDING,
    },
    intro: { marginBottom: SPACING.lg },
    // La fecha es el título de la página, no una etiqueta «HOY» encima.
    title: { ...type.brandDisplayMd, color: colors.onSurface },
    titleScribble: { marginTop: 2, marginLeft: 2 },
    subtitle: { ...type.bodyMd, color: colors.onSurfaceVariant, marginTop: 4 },
    firstRunCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: scheme === 'dark' ? colors.outlineVariant : colors.flameOutline,
      borderRadius: radius.md,
      padding: SPACING.lg,
      gap: SPACING.xs,
      marginBottom: SPACING.md,
    },
    firstRunTitle: { ...type.brandDisplaySm, color: colors.onSurface },
    firstRunActions: { gap: SPACING.sm, marginTop: SPACING.sm },
    firstRunPrimary: {
      minHeight: 48,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
    },
    firstRunPrimaryText: { ...type.labelLg, color: colors.onPrimary },
    firstRunSecondary: {
      minHeight: 48,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.outline,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
    },
    firstRunSecondaryText: { ...type.labelLg, color: colors.onSurface },
    // Progreso como anotación al margen: sin tarjeta ni sombra, la hoja del
    // plan sigue siendo lo único que flota.
    progressBlock: {
      paddingVertical: SPACING.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.outlineVariant,
      marginBottom: SPACING.lg,
    },
    progressHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: SPACING.sm,
    },
    progressCopy: { flex: 1, minWidth: 0 },
    progressLabel: { ...type.brandTitle, color: colors.onSurface },
    progressCount: { ...type.bodySm, color: colors.onSurfaceVariant, marginTop: 1 },
    progressPercent: { ...type.brandDisplaySm, color: colors.primary },
    marksRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 6,
      marginBottom: SPACING.sm,
    },
    mark: {
      width: 22,
      height: 22,
      borderRadius: 6,
      alignItems: 'center',
      justifyContent: 'center',
    },
    markPending: { borderWidth: 1.5, borderColor: colors.outline },
    markDone: { backgroundColor: colors.secondary },
    markOverflow: { ...type.labelSm, color: colors.onSurfaceVariant, marginLeft: 2 },
    statsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: SPACING.sm,
      marginTop: SPACING.xs,
    },
    statItem: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 5,
      borderRadius: radius.xs,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 5,
      maxWidth: '100%',
    },
    streakChip: { backgroundColor: colors.flameContainer },
    streakText: { color: colors.onFlameContainer },
    xpChip: { backgroundColor: colors.primaryContainer },
    xpText: { color: colors.onPrimaryContainer },
    statValue: { ...type.labelLg, color: colors.onSurface },
    statLabel: { ...type.bodySm, color: colors.onSurfaceVariant },
    progressLink: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 2,
      marginTop: SPACING.sm,
    },
    progressLinkText: { ...type.labelMd, color: colors.primary },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      marginBottom: SPACING.sm,
    },
    sectionTitle: { ...type.titleLg, color: colors.onSurface },
    sectionMeta: { ...type.bodySm, color: colors.onSurfaceVariant },
    timelineList: { gap: SPACING.sm },
    emptyDayBox: {
      minHeight: 104,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.outlineVariant,
      borderRadius: radius.md,
      padding: SPACING.lg,
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
    },
    emptyDayText: { ...type.bodyMd, color: colors.onSurfaceVariant, textAlign: 'center' },
    // La agenda pierde la tarjeta por fila: hora al margen, ícono sobre el
    // renglón y una línea que separa, como una lista escrita a mano.
    timelineRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      paddingVertical: SPACING.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.outlineVariant,
    },
    itemTime: {
      ...type.labelSm,
      color: colors.onSurfaceVariant,
      width: 44,
      textAlign: 'right',
      fontVariant: ['tabular-nums'],
    },
    itemRail: { width: 18, alignItems: 'center' },
    itemCopy: { flex: 1, minWidth: 0 },
    itemOrigin: { ...type.labelSm, color: colors.onSurfaceVariant, marginBottom: 1 },
    itemTitle: { ...type.titleSm, color: colors.onSurface },
    itemDone: { color: colors.onSurfaceVariant, textDecorationLine: 'line-through' },
    itemLink: { ...type.bodySm, color: colors.onSurfaceVariant, marginTop: 2 },
    checkButton: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkCircle: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: colors.outline,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkCircleDone: { backgroundColor: colors.success, borderColor: colors.success },
  });
};
