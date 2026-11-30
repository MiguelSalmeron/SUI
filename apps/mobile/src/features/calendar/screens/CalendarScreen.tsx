import { eventOccursOnDate } from '../services/googleSync';
import { PlanningPanel, usePlanningStore } from '@/features/planning/public';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@/shared/ui/Ionicons';
import {
  SCREEN_CONTENT_BOTTOM_PADDING,
  SCREEN_MAX_CONTENT_WIDTH,
  SPACING,
  useAppTheme,
} from '@/shared/theme/theme';
import { SuiDoodle } from '@/shared/ui/SuiDoodle';
import { PromptModal } from '@/shared/ui/PromptModal';
import {
  isHabitDueToday,
  localDateKey,
  recognizeFirstSave,
  useProductivityStore,
} from '@/shared/domain/productivity/public';
import type { GoalGravity } from '@/shared/types/models';
import { useGoogleCalendar } from '../hooks/useGoogleCalendar';
import { useMirrorEffects } from '../hooks/useMirrorEffects';
import {
  useNavigation,
  useRoute,
  type CompositeNavigationProp,
  type RouteProp,
} from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MainTabParamList, RootStackParamList } from '@/shared/navigation/types';
import { useI18n } from '@/shared/i18n/i18n';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import { useReduceMotion } from '@/shared/ui/motion/useReduceMotion';

export const CalendarScreen = () => {
  const theme = useAppTheme();
  const { colors } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const route = useRoute<RouteProp<MainTabParamList, 'Calendar'>>();
  const navigation =
    useNavigation<
      CompositeNavigationProp<
        BottomTabNavigationProp<MainTabParamList, 'Calendar'>,
        NativeStackNavigationProp<RootStackParamList>
      >
    >();
  const { locale, t, formatDate } = useI18n();
  const daysHeader =
    locale === 'es' ? ['L', 'M', 'X', 'J', 'V', 'S', 'D'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const { data: googleEvents, connected: calendarConnected } = useGoogleCalendar();
  useMirrorEffects(calendarConnected);

  const planning = usePlanningStore();
  const adaptive =
    PRODUCT_CONFIG.adaptivePlanningEnabled &&
    planning.loaded &&
    planning.profile.preferences.enabled;
  const goals = useProductivityStore((s) => s.goals);
  const habits = useProductivityStore((s) => s.habits);
  const addGoal = useProductivityStore((s) => s.addGoal);

  const todayKey = localDateKey();
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  useEffect(() => {
    if (!route.params?.today) return;
    const today = new Date();
    setVisibleMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDate(localDateKey(today));
    navigation.setParams({ today: undefined });
  }, [navigation, route.params?.today]);
  const [addGoalModalVisible, setAddGoalModalVisible] = useState(false);
  // La entrega rápida nace siempre normal: la importancia se ajusta en Metas,
  // no en la hoja de creación. Constante a propósito, no estado.
  const goalGravity: GoalGravity = 'low';
  const [expanded, setExpanded] = useState(false);
  // Descarte persistido: si el usuario la oculta, no vuelve al volver a la tab.
  const connectDismissed = useSettingsStore((s) => s.calendarConnectDismissed);
  const setConnectDismissed = useSettingsStore((s) => s.setCalendarConnectDismissed);
  const reduceMotion = useReduceMotion();
  const gridFade = useRef(new Animated.Value(1)).current;
  const listFade = useRef(new Animated.Value(1)).current;

  // Continuidad visual: fundido corto solo ante acción real (cambiar ventana,
  // día o expandir). Nunca al montar: movimiento sin causa se lee como parpadeo.
  const pulseContinuity = (target: Animated.Value) => {
    if (reduceMotion !== false) return;
    target.setValue(0.7);
    Animated.timing(target, {
      toValue: 1,
      duration: theme.motion.duration.short4,
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    }).start();
  };

  const toggleExpanded = () => {
    setExpanded((value) => !value);
    pulseContinuity(gridFade);
  };

  const selectedDay = useMemo(() => new Date(`${selectedDate}T00:00:00`), [selectedDate]);
  const calendarWeeks = useMemo(() => {
    const start = expanded ? new Date(visibleMonth) : new Date(selectedDay);
    const offset = (start.getDay() + 6) % 7;
    const monthLength = new Date(
      visibleMonth.getFullYear(),
      visibleMonth.getMonth() + 1,
      0,
    ).getDate();
    const weekCount = expanded ? Math.ceil((offset + monthLength) / 7) : 1;
    start.setDate(start.getDate() - offset);

    return Array.from({ length: weekCount }, (_, week) =>
      Array.from({ length: 7 }, (_, column) => {
        const date = new Date(start);
        date.setDate(start.getDate() + week * 7 + column);
        const key = localDateKey(date);
        const dayGoals = goals.filter(
          (goal) => goal.deadline === key || goal.impactDays?.includes(key),
        );
        const dayGoogle = googleEvents.filter((event) => eventOccursOnDate(event, key));
        const dayHabits = adaptive
          ? 0
          : habits.filter((habit) => isHabitDueToday(habit, date)).length;
        return {
          date,
          key,
          inMonth: date.getMonth() === visibleMonth.getMonth(),
          isToday: key === todayKey,
          total: dayGoals.length + dayGoogle.length + dayHabits,
          important: dayGoals.some((goal) => goal.gravity === 'high'),
        };
      }),
    );
  }, [adaptive, expanded, selectedDay, visibleMonth, goals, habits, googleEvents, todayKey]);

  const selectedDayInfo = useMemo(() => {
    return {
      goals: goals.filter(
        (goal) => goal.deadline === selectedDate || goal.impactDays?.includes(selectedDate),
      ),
      habits: habits.filter((habit) => isHabitDueToday(habit, selectedDay)),
      googleEvents: googleEvents.filter((event) => eventOccursOnDate(event, selectedDate)),
    };
  }, [selectedDate, selectedDay, goals, habits, googleEvents]);

  const movePeriod = (delta: number) => {
    const next = new Date(selectedDay);
    if (expanded) {
      const year = visibleMonth.getFullYear();
      const month = visibleMonth.getMonth() + delta;
      const lastDay = new Date(year, month + 1, 0).getDate();
      next.setFullYear(year, month, Math.min(next.getDate(), lastDay));
    } else {
      next.setDate(next.getDate() + delta * 7);
    }
    setVisibleMonth(new Date(next.getFullYear(), next.getMonth(), 1));
    setSelectedDate(localDateKey(next));
    pulseContinuity(gridFade);
    pulseContinuity(listFade);
  };

  const selectDay = (date: Date, key: string) => {
    setSelectedDate(key);
    if (date.getMonth() !== visibleMonth.getMonth()) {
      setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1));
    }
    pulseContinuity(listFade);
  };

  const goToday = () => {
    const today = new Date();
    setVisibleMonth(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedDate(todayKey);
    pulseContinuity(gridFade);
    pulseContinuity(listFade);
  };

  const agendaItems = useMemo(() => {
    const dated = selectedDayInfo.googleEvents.map((item) => ({
      kind: 'google' as const,
      item,
      order: item.allDay ? -Infinity : Date.parse(item.startAt),
    }));
    const deliveries = selectedDayInfo.goals.map((item) => ({
      kind: 'goal' as const,
      item,
      order: Infinity,
    }));
    const routines = (adaptive ? [] : selectedDayInfo.habits).map((item) => {
      const time = item.plannedTime ? Date.parse(`${selectedDate}T${item.plannedTime}:00`) : NaN;
      return {
        kind: 'habit' as const,
        item,
        order: Number.isFinite(time) ? time : Infinity,
      };
    });
    return [...dated, ...deliveries, ...routines].sort((left, right) =>
      left.order === right.order ? 0 : left.order - right.order,
    );
  }, [selectedDayInfo, adaptive, selectedDate]);
  const totalForSelectedDay = agendaItems.length;
  const todaySelected = selectedDate === todayKey;

  return (
    <View style={styles.screen}>
      <FlatList
        data={agendaItems}
        keyExtractor={({ kind, item }) => `${kind}-${item.id}`}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            <View style={styles.pageHeader}>
              <Text accessibilityRole="header" style={styles.pageTitle}>
                {t('calendar.title')}
              </Text>
              {!todaySelected ? (
                <TouchableOpacity
                  style={styles.todayButton}
                  onPress={goToday}
                  accessibilityRole="button"
                  accessibilityLabel={t('calendar.backToday')}
                >
                  <Text style={styles.todayLink}>{t('calendar.today')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <Animated.View style={[styles.calendarCard, { opacity: gridFade }]}>
              <View style={styles.monthHeader}>
                <Text accessibilityRole="header" style={styles.monthTitle}>
                  {capitalizeFirst(formatDate(visibleMonth, { month: 'long', year: 'numeric' }))}
                </Text>
                <View style={styles.monthControls}>
                  <TouchableOpacity
                    style={styles.expandButton}
                    onPress={toggleExpanded}
                    accessibilityRole="button"
                    accessibilityLabel={t(expanded ? 'calendar.showLess' : 'calendar.showMonth')}
                    accessibilityState={{ expanded }}
                  >
                    <Text style={styles.expandText}>
                      {t(expanded ? 'calendar.weekView' : 'calendar.monthView')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.monthButton}
                    onPress={() => movePeriod(-1)}
                    accessibilityRole="button"
                    accessibilityLabel={t(
                      expanded ? 'calendar.previousMonth' : 'calendar.previousWeek',
                    )}
                  >
                    <Ionicons name="chevron-back" size={18} color={colors.onSurface} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.monthButton}
                    onPress={() => movePeriod(1)}
                    accessibilityRole="button"
                    accessibilityLabel={t(expanded ? 'calendar.nextMonth' : 'calendar.nextWeek')}
                  >
                    <Ionicons name="chevron-forward" size={18} color={colors.onSurface} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.daysHeader}>
                {daysHeader.map((day, index) => (
                  <Text key={`${day}-${index}`} style={styles.dayHeaderCell}>
                    {day}
                  </Text>
                ))}
              </View>

              {calendarWeeks.map((week) => (
                <View key={week[0].key} style={styles.week}>
                  {week.map((day) => {
                    const selected = day.key === selectedDate;
                    const dayLabel = formatDate(day.date, {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    });
                    const dayCountLabel =
                      day.total === 1 ? t('calendar.activity') : t('calendar.activities');
                    return (
                      <TouchableOpacity
                        key={day.key}
                        style={styles.dayCell}
                        onPress={() => selectDay(day.date, day.key)}
                        activeOpacity={0.72}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`${dayLabel}, ${day.total} ${dayCountLabel}`}
                      >
                        <View
                          style={[
                            styles.dayFace,
                            day.isToday && !selected && styles.todayFace,
                            selected && styles.dayFaceSelected,
                          ]}
                        >
                          <Text
                            style={[
                              styles.dayNumber,
                              !day.inMonth && styles.dayNumberOutside,
                              day.isToday && !selected && styles.dayNumberToday,
                              selected && styles.dayNumberSelected,
                            ]}
                          >
                            {day.date.getDate()}
                          </Text>
                          <View style={styles.indicatorRow}>
                            {day.total > 0 ? (
                              <>
                                <View
                                  style={[
                                    styles.indicator,
                                    {
                                      backgroundColor: selected
                                        ? colors.onPrimary
                                        : day.important
                                          ? colors.flame
                                          : colors.secondary,
                                    },
                                  ]}
                                />
                                {day.total > 1 ? (
                                  <Text
                                    style={[
                                      styles.indicatorCount,
                                      selected && styles.indicatorCountSelected,
                                    ]}
                                  >
                                    {day.total}
                                  </Text>
                                ) : null}
                              </>
                            ) : null}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </Animated.View>

            <Animated.View style={[styles.detailHeader, { opacity: listFade }]}>
              <View style={styles.detailHeaderCopy}>
                <Text accessibilityRole="header" style={styles.detailTitle}>
                  {capitalizeFirst(
                    formatDate(selectedDay, { weekday: 'long', day: 'numeric', month: 'long' }),
                  )}
                </Text>
                {totalForSelectedDay ? (
                  <Text style={styles.detailMeta}>
                    {totalForSelectedDay}{' '}
                    {t(totalForSelectedDay === 1 ? 'calendar.activity' : 'calendar.activities')}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                style={styles.addButton}
                onPress={() => setAddGoalModalVisible(true)}
                accessibilityRole="button"
                accessibilityLabel={t('calendar.addDate')}
              >
                <Ionicons name="add" size={18} color={colors.onPrimary} />
                <Text style={styles.addLabel}>{t('calendar.delivery')}</Text>
              </TouchableOpacity>
            </Animated.View>
          </>
        }
        ListEmptyComponent={
          <View style={styles.emptyDay}>
            <SuiDoodle variant="calendar" size={36} color={colors.secondary} />
            <Text style={styles.emptyText}>{t('calendar.freeDay')}</Text>
          </View>
        }
        ListFooterComponent={
          <>
            <PlanningPanel date={selectedDate} />
            {!calendarConnected && !connectDismissed ? (
              totalForSelectedDay === 0 ? (
                <View style={styles.ghostRow}>
                  <TouchableOpacity
                    style={styles.ghostMain}
                    onPress={() => navigation.navigate('Connections')}
                    accessibilityRole="button"
                    accessibilityLabel={t('calendar.connectGhost')}
                  >
                    <Ionicons name="calendar-outline" size={20} color={colors.primary} />
                    <View style={styles.ghostCopy}>
                      <Text style={styles.ghostTitle}>{t('calendar.connectTitle')}</Text>
                      <Text style={styles.ghostBody}>{t('calendar.connectBody')}</Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.ghostDismiss}
                    onPress={() => setConnectDismissed(true)}
                    accessibilityRole="button"
                    accessibilityLabel={t('calendar.dismiss')}
                  >
                    <Ionicons name="close" size={16} color={colors.onSurfaceVariant} />
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.ghostCompact}>
                  <TouchableOpacity
                    style={styles.ghostMain}
                    onPress={() => navigation.navigate('Connections')}
                    accessibilityRole="button"
                    accessibilityLabel={t('calendar.connectGhost')}
                  >
                    <Ionicons name="calendar-outline" size={17} color={colors.primary} />
                    <Text style={styles.ghostText}>{t('calendar.connectGhost')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.ghostDismiss}
                    onPress={() => setConnectDismissed(true)}
                    accessibilityRole="button"
                    accessibilityLabel={t('calendar.dismiss')}
                  >
                    <Ionicons name="close" size={16} color={colors.onSurfaceVariant} />
                  </TouchableOpacity>
                </View>
              )
            ) : null}
          </>
        }
        renderItem={({ item: entry, index }) => {
          const last = index === agendaItems.length - 1;
          if (entry.kind === 'google') {
            const start = new Date(entry.item.startAt);
            const time =
              entry.item.allDay || localDateKey(start) !== selectedDate
                ? t(entry.item.allDay ? 'calendar.allDay' : 'calendar.ongoing')
                : formatDate(start, {
                    hour: 'numeric',
                    minute: '2-digit',
                    ...(locale === 'es' ? { hourCycle: 'h23' as const } : {}),
                  });
            return (
              <DayRow
                last={last}
                time={time}
                title={entry.item.title || t('calendar.untitledEvent')}
                meta="Google Calendar"
                color={colors.primary}
              />
            );
          }
          if (entry.kind === 'goal') {
            return (
              <DayRow
                last={last}
                time={t('calendar.deadline')}
                title={entry.item.title}
                meta={t('calendar.goal')}
                color={entry.item.gravity === 'high' ? colors.flame : colors.primary}
                onPress={() =>
                  navigation.navigate('Goals', { editId: entry.item.id, returnTo: 'Calendar' })
                }
              />
            );
          }
          return (
            <DayRow
              last={last}
              time={entry.item.plannedTime || t('calendar.repeat')}
              title={entry.item.title}
              meta={t('calendar.habit')}
              color={colors.secondary}
              onPress={() =>
                navigation.navigate('Habits', { editId: entry.item.id, returnTo: 'Calendar' })
              }
            />
          );
        }}
      />

      <PromptModal
        visible={addGoalModalVisible}
        title={t('calendar.newDelivery')}
        hint={`${t('calendar.newDeliveryHint')} ${formatDate(new Date(`${selectedDate}T00:00:00`), {
          day: 'numeric',
          month: 'long',
        })}.`}
        placeholder={t('calendar.newDeliveryPlaceholder')}
        validate={(value) => (value ? null : t('calendar.titleRequired'))}
        onSubmit={(title) => {
          if (!addGoal({ title, deadline: selectedDate, gravity: goalGravity })) return;
          recognizeFirstSave();
          setAddGoalModalVisible(false);
        }}
        onCancel={() => setAddGoalModalVisible(false)}
      />
    </View>
  );
};

type DayRowProps = {
  title: string;
  meta: string;
  time: string;
  color: string;
  last: boolean;
  onPress?: () => void;
};

const DayRow = ({ title, meta, time, color, last, onPress }: DayRowProps) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const Row = onPress ? TouchableOpacity : View;
  return (
    <Row
      style={styles.dayRow}
      {...(onPress ? { onPress, accessibilityRole: 'button' as const } : {})}
    >
      <Text style={styles.rowTime}>{time}</Text>
      <View
        style={styles.rail}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={[styles.railLine, last && styles.railLast]} />
        <View style={[styles.railPoint, { backgroundColor: color }]} />
      </View>
      <View style={[styles.dayRowCopy, !last && styles.rowRule]}>
        <Text style={styles.dayRowTitle}>{title}</Text>
        <Text style={styles.dayRowMeta}>{meta}</Text>
      </View>
      {onPress ? (
        <Ionicons name="chevron-forward" size={16} color={theme.colors.onSurfaceVariant} />
      ) : null}
    </Row>
  );
};

const capitalizeFirst = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

const createStyles = (theme: ReturnType<typeof useAppTheme>) => {
  const { colors, radius, type, elevation, scheme } = theme;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: {
      width: '100%',
      maxWidth: SCREEN_MAX_CONTENT_WIDTH,
      alignSelf: 'center',
      paddingHorizontal: SPACING.sm,
      paddingTop: SPACING.sm,
      paddingBottom: SCREEN_CONTENT_BOTTOM_PADDING,
    },
    pageHeader: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      marginBottom: SPACING.sm,
    },
    pageTitle: { ...type.headlineMd, color: colors.onSurface },
    calendarCard: {
      backgroundColor: colors.surface,
      borderColor: colors.outlineVariant,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: radius.lg,
      paddingHorizontal: SPACING.sm,
      paddingBottom: SPACING.sm,
      marginBottom: SPACING.lg,
    },
    monthHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.outlineVariant,
      marginBottom: SPACING.sm,
    },
    monthControls: { flexDirection: 'row', alignItems: 'center' },
    monthButton: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    monthTitle: {
      ...type.titleSm,
      color: colors.onSurface,
      flex: 1,
      minWidth: 0,
      paddingLeft: SPACING.xs,
    },
    todayLink: { ...type.labelMd, color: colors.primary },
    todayButton: {
      minHeight: 44,
      minWidth: 44,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: SPACING.sm,
    },
    daysHeader: { flexDirection: 'row' },
    dayHeaderCell: {
      flex: 1,
      textAlign: 'center',
      ...type.labelSm,
      color: colors.onSurfaceVariant,
    },
    week: { flexDirection: 'row' },
    dayCell: {
      flex: 1,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dayFace: {
      width: '90%',
      maxWidth: 44,
      minHeight: 42,
      paddingVertical: SPACING.xs,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    todayFace: { backgroundColor: colors.primaryContainer },
    dayFaceSelected: { backgroundColor: colors.primary },
    dayNumber: { ...type.labelMd, fontVariant: ['tabular-nums'], color: colors.onSurface },
    dayNumberOutside: { color: colors.onSurfaceVariant },
    dayNumberToday: { color: colors.onPrimaryContainer },
    dayNumberSelected: { color: colors.onPrimary },
    indicatorRow: {
      minHeight: 11,
      flexDirection: 'row',
      gap: 3,
      alignItems: 'center',
      justifyContent: 'center',
    },
    indicator: { width: 4, height: 4, borderRadius: 2 },
    indicatorCount: { ...type.labelXs, color: colors.onSurfaceVariant },
    indicatorCountSelected: { color: colors.onPrimary },
    expandButton: {
      minWidth: 44,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: SPACING.xs,
    },
    expandText: { ...type.labelMd, color: colors.primary },
    detailHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: SPACING.sm,
      paddingBottom: SPACING.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.outlineVariant,
    },
    detailHeaderCopy: { flex: 1 },
    detailTitle: { ...type.titleMd, color: colors.onSurface },
    detailMeta: { ...type.bodySm, color: colors.onSurfaceVariant, marginTop: 1 },
    addButton: {
      minHeight: 44,
      paddingHorizontal: SPACING.sm,
      borderRadius: radius.full,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: SPACING.xs,
      flexShrink: 1,
    },
    addLabel: { ...type.labelSm, color: colors.onPrimary, flexShrink: 1 },
    emptyDay: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
      paddingVertical: SPACING.lg,
    },
    emptyText: { ...type.bodyMd, color: colors.onSurfaceVariant, flexShrink: 1 },
    ghostRow: {
      ...elevation.soft,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      backgroundColor: colors.surface,
      borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
      borderColor: colors.outlineVariant,
      borderRadius: radius.lg,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      marginTop: SPACING.sm,
    },
    ghostMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
    ghostCopy: { flex: 1, gap: 2 },
    ghostTitle: { ...type.titleSm, color: colors.onSurface },
    ghostBody: { ...type.bodySm, color: colors.onSurfaceVariant },
    ghostText: { ...type.labelMd, color: colors.primary, flex: 1 },
    ghostDismiss: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ghostCompact: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.outlineVariant,
      paddingHorizontal: SPACING.sm,
      paddingVertical: SPACING.xs,
      marginTop: SPACING.sm,
    },
    dayRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      minHeight: 56,
    },
    rowTime: {
      ...type.labelSm,
      fontVariant: ['tabular-nums'],
      color: colors.onSurfaceVariant,
      width: 62,
      alignSelf: 'flex-start',
      marginTop: SPACING.md,
    },
    rail: {
      width: 10,
      alignItems: 'center',
      alignSelf: 'stretch',
    },
    railLine: {
      position: 'absolute',
      width: StyleSheet.hairlineWidth,
      top: 0,
      bottom: 0,
      backgroundColor: colors.outlineVariant,
    },
    railLast: { bottom: undefined, height: 22 },
    railPoint: { width: 6, height: 6, borderRadius: 3, marginTop: 20 },
    dayRowCopy: {
      flex: 1,
      paddingVertical: SPACING.sm,
      gap: 2,
      alignSelf: 'stretch',
      justifyContent: 'center',
    },
    rowRule: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.outlineVariant,
    },
    dayRowTitle: { ...type.labelLg, color: colors.onSurface },
    dayRowMeta: { ...type.bodySm, color: colors.onSurfaceVariant },
  });
};
