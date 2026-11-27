import { usePlanningCalendar } from '@/shared/infrastructure/calendar/planningCalendar';
import {
  PlanningPanel,
  blocksForDate,
  checkInForToday,
  restrictBlocksToAvailableMinutes,
  usePlanningStore,
} from '@/features/planning/public';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  AppState,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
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
import { SuiMist } from '@/shared/ui/SuiMist';
import { PhotoBand } from '@/shared/ui/PhotoBand';
import { Reveal } from '@/shared/ui/Reveal';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';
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
  const personalizeSeeded = useProductivityStore((s) => s.personalizeSeeded);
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
  // Sólo se marca el aviso si lo sembrado sigue presente: en cuanto el usuario
  // personaliza o descarta, deja de tener sentido anunciarlo.
  const seededItems = useMemo(
    () => timelineItems.filter((item) => isSeeded(item.originalId)),
    [timelineItems, isSeeded],
  );
  const seededGoal = seededItems.find((item) => item.origin === 'goal');
  const seededHabit = seededItems.find((item) => item.origin === 'habit');
  const actionableItems = useMemo(
    () => timelineItems.filter((item) => item.origin !== 'google_calendar'),
    [timelineItems],
  );
  const completedCount = actionableItems.filter((item) => item.completed).length;
  const progress = actionableItems.length
    ? Math.round((completedCount / actionableItems.length) * 100)
    : 0;
  // La barra se llena al abrir en vez de aparecer ya cargada; con Reduce Motion
  // salta directo al valor para no animar por gusto.
  const reduceMotion = useReduceMotion();
  const progressAnim = useRef(new Animated.Value(progress)).current;
  useEffect(() => {
    progressAnim.stopAnimation();
    if (reduceMotion !== false) {
      progressAnim.setValue(progress);
      return;
    }
    const animation = Animated.timing(progressAnim, {
      toValue: progress,
      duration: 600,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [progress, progressAnim, reduceMotion]);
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
      await saveChatDraft(t(bubble.context.draftKey, bubble.context.values));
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
              <Text style={styles.eyebrow}>{t('home.today')}</Text>
              <Text style={styles.title}>
                {formattedToday.charAt(0).toLocaleUpperCase() + formattedToday.slice(1)}
              </Text>
              <Text style={styles.subtitle}>{t('home.subtitle')}</Text>
            </View>
            {!emptyState && bubble.context ? (
              <SuiBubble
                context={bubble.context}
                mood={bubble.mood}
                onOpen={() => void openBubble()}
                onDismiss={bubble.dismiss}
              />
            ) : null}
            {!emptyState && bubble.askMood ? (
              <SuiMoodPrompt onSelect={bubble.selectMood} onSkip={bubble.skipMood} />
            ) : null}
            {emptyState ? (
              <Reveal>
                <PhotoBand
                  source={require('../../../../assets/photos/inicio-band.jpg')}
                  caption={t('home.photoCaption')}
                />
                <View style={styles.firstRunCard}>
                  <SuiDoodle variant="sprout" size={72} color={colors.primary} />
                  <Text style={styles.firstRunTitle}>
                    {spotlight.userIntention === 'habit'
                      ? t('onboarding.intentions.habit')
                      : spotlight.userIntention === 'goal'
                        ? t('onboarding.intentions.goal')
                        : t('home.emptyTitle')}
                  </Text>
                  <Text style={styles.firstRunBody}>
                    {spotlight.userIntention === 'habit'
                      ? t('onboarding.intentions.habitDesc')
                      : spotlight.userIntention === 'goal'
                        ? t('onboarding.intentions.goalDesc')
                        : t('home.emptyBody')}
                  </Text>
                  <View style={styles.firstRunActions}>
                    <TouchableOpacity
                      style={styles.firstRunPrimary}
                      onPress={() => navigation.navigate('Goals', { create: true })}
                      accessibilityRole="button"
                    >
                      <Ionicons name="flag-outline" size={18} color={colors.onPrimary} />
                      <Text style={styles.firstRunPrimaryText}>{t('home.firstGoal')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.firstRunSecondary}
                      onPress={() => navigation.navigate('Habits', { create: true })}
                      accessibilityRole="button"
                    >
                      <Ionicons name="repeat" size={18} color={colors.secondary} />
                      <Text style={styles.firstRunSecondaryText}>{t('home.firstHabit')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </Reveal>
            ) : (
              <>
                {seededItems.length > 0 ? (
                  <StarterSeedBanner
                    goalTitle={seededGoal?.title}
                    habitTitle={seededHabit?.title}
                    onPersonalize={() => {
                      const target = seededGoal ?? seededHabit;
                      if (!target) return;
                      if (target.origin === 'goal') {
                        personalizeSeeded(target.originalId);
                        navigation.navigate('Goals', {
                          editId: target.originalId,
                          returnTo: 'Overview',
                        });
                      } else if (target.origin === 'habit') {
                        personalizeSeeded(target.originalId);
                        navigation.navigate('Habits', {
                          editId: target.originalId,
                          returnTo: 'Overview',
                        });
                      }
                    }}
                    onDismiss={() => {
                      if (seededGoal) dismissSeeded(seededGoal.originalId);
                      if (seededHabit) dismissSeeded(seededHabit.originalId);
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
                  <View style={styles.planShell}>
                    <SuiMist />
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
                  </View>
                </Reveal>
                <Reveal delay={120}>
                  <TouchableOpacity
                    style={styles.progressCard}
                    onPress={() => navigation.navigate('Progress')}
                    accessibilityRole="button"
                    accessibilityLabel={t('home.progressAccessibility', { progress })}
                    accessibilityHint={t('home.progressHint')}
                  >
                    <View style={styles.progressHeader}>
                      <View>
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
                    <View style={styles.progressTrack}>
                      <Animated.View
                        style={[
                          styles.progressFill,
                          {
                            width: progressAnim.interpolate({
                              inputRange: [0, 100],
                              outputRange: ['0%', '100%'],
                            }),
                          },
                        ]}
                      />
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
              <View
                style={[
                  styles.itemIcon,
                  {
                    backgroundColor:
                      item.origin === 'habit' ? colors.flameContainer : colors.primaryContainer,
                  },
                ]}
              >
                <Ionicons name={presentation.icon} size={17} color={accent} />
              </View>
              <TouchableOpacity
                style={styles.itemCopy}
                onPress={() => openItem(item)}
                disabled={isGoogle}
                accessibilityRole={isGoogle ? undefined : 'button'}
              >
                <View style={styles.itemMetaRow}>
                  <Text style={styles.itemTime}>{item.time ?? t('home.allDay')}</Text>
                  <Text style={styles.itemOrigin}>{t(presentation.labelKey)}</Text>
                </View>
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
                  style={[styles.checkButton, item.completed && styles.checkButtonDone]}
                  onPress={() => handleToggleItem(item)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.completed }}
                  accessibilityLabel={item.title || t('calendar.untitledEvent')}
                >
                  {item.completed ? (
                    <Ionicons name="checkmark" size={16} color={colors.onSuccess} />
                  ) : null}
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
      <FirstRunSpotlight
        visible={spotlight.visible}
        step={spotlight.step}
        stepIndex={spotlight.stepIndex}
        totalSteps={spotlight.totalSteps}
        userIntention={spotlight.userIntention}
        onNext={spotlight.nextSpotlight}
        onDismiss={spotlight.skipSpotlight}
      />
    </View>
  );
};

const createStyles = (theme: ReturnType<typeof useAppTheme>) => {
  const { colors, radius, type, elevation, scheme } = theme;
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
    eyebrow: { ...type.labelSm, color: colors.primary, letterSpacing: 1.4 },
    title: {
      ...type.headlineSm,
      color: colors.onSurface,
      marginTop: 2,
    },
    subtitle: { ...type.bodyMd, color: colors.onSurfaceVariant, marginTop: 2 },
    firstRunCard: {
      ...elevation.soft,
      backgroundColor: colors.surfaceContainer,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
      borderColor: colors.outlineVariant,
      borderRadius: radius.xl,
      padding: SPACING.lg,
      alignItems: 'center',
      marginBottom: SPACING.md,
    },
    firstRunTitle: {
      ...type.titleLg,
      color: colors.onSurface,
      textAlign: 'center',
      marginTop: SPACING.sm,
    },
    firstRunBody: {
      ...type.bodyMd,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      marginTop: SPACING.xs,
    },
    firstRunActions: { width: '100%', gap: SPACING.sm, marginTop: SPACING.lg },
    firstRunPrimary: {
      minHeight: 48,
      borderRadius: radius.full,
      backgroundColor: colors.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
    },
    firstRunPrimaryText: { ...type.labelLg, color: colors.onPrimary },
    firstRunSecondary: {
      minHeight: 48,
      borderRadius: radius.full,
      backgroundColor: colors.secondaryContainer,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
    },
    firstRunSecondaryText: { ...type.labelLg, color: colors.onSecondaryContainer },
    planShell: {
      position: 'relative',
      marginHorizontal: -SPACING.md,
      paddingHorizontal: SPACING.md,
    },
    progressCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      ...elevation.soft,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
      borderColor: colors.outlineVariant,
      padding: 20,
      marginBottom: SPACING.xl,
    },
    progressHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: SPACING.sm,
    },
    progressLabel: { ...type.titleSm, color: colors.onSurface },
    progressCount: { ...type.bodySm, color: colors.onSurfaceVariant, marginTop: 1 },
    progressPercent: { ...type.brandDisplaySm, color: colors.primary },
    progressTrack: {
      height: 10,
      borderRadius: radius.full,
      backgroundColor: colors.surfaceContainerHighest,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: radius.full,
      backgroundColor: colors.secondary,
    },
    statsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: SPACING.sm,
      marginTop: SPACING.md,
    },
    statItem: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 5,
      borderRadius: radius.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 6,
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
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.outlineVariant,
      marginTop: SPACING.md,
      paddingTop: SPACING.sm,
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
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radius.lg,
      padding: SPACING.lg,
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.sm,
    },
    emptyDayText: { ...type.bodyMd, color: colors.onSurfaceVariant, textAlign: 'center' },
    timelineRow: {
      ...elevation.soft,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: SPACING.md,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
      borderColor: colors.outlineVariant,
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    itemIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
    },
    itemCopy: { flex: 1, minWidth: 0 },
    itemMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      marginBottom: 2,
    },
    itemTime: { ...type.labelSm, color: colors.primary },
    itemOrigin: { ...type.bodySm, color: colors.onSurfaceVariant },
    itemTitle: { ...type.titleSm, color: colors.onSurface },
    itemDone: { color: colors.onSurfaceVariant, textDecorationLine: 'line-through' },
    itemLink: { ...type.bodySm, color: colors.onSurfaceVariant, marginTop: 2 },
    checkButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 1.5,
      borderColor: colors.outline,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkButtonDone: { backgroundColor: colors.success, borderColor: colors.success },
  });
};
