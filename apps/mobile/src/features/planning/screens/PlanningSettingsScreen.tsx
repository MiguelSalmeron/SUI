import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { DayOfWeek, PlanningPreferences } from '@sui/contracts';
import { parsePlanningPreferences } from '@sui/contracts';
import {
  isPlanningCalendarStale,
  usePlanningCalendar,
} from '@/shared/infrastructure/calendar/planningCalendar';
import { useProductivityStore } from '@/shared/domain/productivity/public';
import { useI18n } from '@/shared/i18n/i18n';
import {
  SCREEN_CONTENT_BOTTOM_PADDING,
  SCREEN_MAX_CONTENT_WIDTH,
  SPACING,
  useAppTheme,
} from '@/shared/theme/theme';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { analyzeLearning } from '../model/learning';
import { buildAdaptivePlan, type ScheduledBlock } from '../model/planner';
import { usePlanningStore } from '../store/usePlanningStore';
const DAYS: DayOfWeek[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const minute = (value: string) =>
  /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
    ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
    : value === '24:00'
      ? 1440
      : NaN;
export function PlanningSettingsScreen() {
  const theme = useAppTheme();
  const { t, locale } = useI18n();
  const state = usePlanningStore();
  const calendar = usePlanningCalendar();
  const goals = useProductivityStore((value) => value.goals);
  const habits = useProductivityStore((value) => value.habits);
  const [draft, setDraft] = useState(state.profile.preferences);
  const [dirty, setDirty] = useState(false);
  const [windows, setWindows] = useState<
    Record<string, { enabled: boolean; start: string; end: string }>
  >({});
  const [duration, setDuration] = useState(String(draft.durationMinutes));
  const [gap, setGap] = useState(String(draft.breakMinutes));
  const [max, setMax] = useState(String(draft.maxBlocksPerDay));
  const [preview, setPreview] = useState<ScheduledBlock[] | null>(null);
  const [error, setError] = useState('');
  const [resetVisible, setResetVisible] = useState(false);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        screen: { backgroundColor: theme.colors.background },
        content: {
          padding: SPACING.lg,
          paddingBottom: SCREEN_CONTENT_BOTTOM_PADDING,
          gap: SPACING.lg,
          width: '100%',
          maxWidth: SCREEN_MAX_CONTENT_WIDTH,
          alignSelf: 'center',
        },
        title: { ...theme.type.titleLg, color: theme.colors.onSurface },
        label: { ...theme.type.titleMd, color: theme.colors.onSurface },
        body: { ...theme.type.bodyMd, color: theme.colors.onSurfaceVariant },
        row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
        group: { gap: SPACING.sm },
        input: {
          ...theme.type.bodyMd,
          color: theme.colors.onSurface,
          borderColor: theme.colors.outline,
          borderWidth: 1,
          borderRadius: theme.radius.sm,
          padding: SPACING.sm,
          minHeight: 44,
          minWidth: 80,
        },
        button: {
          minHeight: 44,
          padding: SPACING.sm,
          justifyContent: 'center',
          backgroundColor: theme.colors.surfaceContainerHigh,
          borderRadius: theme.radius.md,
        },
        action: { ...theme.type.labelMd, color: theme.colors.primary },
        error: { ...theme.type.bodyMd, color: theme.colors.error },
      }),
    [theme],
  );
  useEffect(() => {
    if (dirty) return;
    const prefs = state.profile.preferences;
    setDraft(prefs);
    setDuration(String(prefs.durationMinutes));
    setGap(String(prefs.breakMinutes));
    setMax(String(prefs.maxBlocksPerDay));
    setWindows(
      Object.fromEntries(
        DAYS.map((day) => {
          const window = prefs.windows.find((item) => item.day === day);
          return [
            day,
            {
              enabled: Boolean(window),
              start: hhmm(window?.startMinute ?? 9 * 60),
              end: hhmm(window?.endMinute ?? 17 * 60),
            },
          ];
        }),
      ),
    );
  }, [state.profile.preferences, dirty]);
  const preferenceLabel = (key: keyof PlanningPreferences): string =>
    t(
      (
        {
          enabled: 'planning.configure',
          learningEnabled: 'planning.learning',
          chatContextEnabled: 'planning.chat',
          windows: 'planning.windows',
          restDays: 'planning.rest',
          maxBlocksPerDay: 'planning.max',
          durationMinutes: 'planning.duration',
          breakMinutes: 'planning.break',
          preferredPeriod: 'planning.period',
          rejectedUntil: 'planning.rejected',
        } as const
      )[key],
    );
  const preferenceValue = (
    key: keyof PlanningPreferences,
    preferences: PlanningPreferences,
  ): string => {
    const value = preferences[key];
    if (typeof value === 'boolean') return t(value ? 'planning.on' : 'planning.off');
    if (key === 'windows')
      return preferences.windows
        .map(
          (window) =>
            `${t(`planning.${window.day}`)} ${hhmm(window.startMinute)}–${hhmm(window.endMinute)}`,
        )
        .join(', ');
    if (key === 'restDays')
      return (
        preferences.restDays.map((day) => t(`planning.${day}`)).join(', ') || t('planning.none')
      );
    if (key === 'preferredPeriod')
      return t(
        preferences.preferredPeriod ? `planning.${preferences.preferredPeriod}` : 'planning.none',
      );
    if (key === 'rejectedUntil')
      return (
        Object.values(preferences.rejectedUntil)
          .map((date) => new Date(date).toLocaleDateString(locale))
          .join(', ') || t('planning.none')
      );
    return String(value);
  };
  const suggestions = analyzeLearning(state.profile.facts, state.profile.preferences, Date.now());
  const button = (label: string, action: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.button}
      onPress={action}
    >
      <Text style={styles.action}>{label}</Text>
    </Pressable>
  );
  const modify = (patch: Partial<PlanningPreferences>) => {
    setDirty(true);
    setDraft({ ...draft, ...patch });
    setPreview(null);
  };
  const values = (enabled: boolean) =>
    parsePlanningPreferences({
      ...draft,
      enabled,
      durationMinutes: Number(duration),
      breakMinutes: Number(gap),
      maxBlocksPerDay: Number(max),
      windows: DAYS.filter((day) => windows[day]?.enabled).map((day) => ({
        day,
        startMinute: minute(windows[day]!.start),
        endMinute: minute(windows[day]!.end),
      })),
    });
  const previewPlan = () => {
    const prefs = values(true);
    if (!prefs) {
      setError(t('planning.invalid'));
      return;
    }
    if (isPlanningCalendarStale(calendar)) {
      setError(t('planning.stale'));
      return;
    }
    setPreview(
      buildAdaptivePlan({
        goals,
        habits,
        events: calendar.data,
        preferences: prefs,
        previous: state.blocks,
        now: new Date(),
        checkIn: state.checkIn,
        activeTarget: null,
      }),
    );
    setError('');
  };
  const save = () => {
    const prefs = values(true);
    if (!prefs || (!state.profile.preferences.enabled && preview === null)) {
      setError(t('planning.invalid'));
      return;
    }
    state.updatePreferences(prefs);
    setDirty(false);
    setError('');
  };
  return (
    <>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        testID="planning-settings"
      >
        <Text style={styles.title}>{t('planning.title')}</Text>
        <Text style={styles.body}>{t('planning.description')}</Text>
        <Text style={styles.body}>{t('planning.localAgenda')}</Text>
        <View style={styles.group}>
          <Text style={styles.label}>{t('planning.windows')}</Text>
          <Text style={styles.body}>{t('planning.windowHint')}</Text>
          {DAYS.map((day) => (
            <View key={day} style={styles.group}>
              <View style={styles.row}>
                <Text style={styles.label}>{t(`planning.${day}`)}</Text>
                <Switch
                  value={windows[day]?.enabled ?? false}
                  accessibilityLabel={t(`planning.${day}`)}
                  onValueChange={(enabled) => {
                    setDirty(true);
                    setPreview(null);
                    setWindows({
                      ...windows,
                      [day]: { ...(windows[day] ?? { start: '09:00', end: '17:00' }), enabled },
                    });
                  }}
                />
                <Switch
                  value={draft.restDays.includes(day)}
                  accessibilityLabel={t('planning.rest', { day: t(`planning.${day}`) })}
                  onValueChange={(rest) =>
                    modify({
                      restDays: rest
                        ? [...draft.restDays, day]
                        : draft.restDays.filter((value) => value !== day),
                    })
                  }
                />
                <Text style={styles.body}>{t('planning.rest', { day: t(`planning.${day}`) })}</Text>
              </View>
              {windows[day]?.enabled ? (
                <View style={styles.row}>
                  <TextInput
                    style={styles.input}
                    value={windows[day]!.start}
                    accessibilityLabel={`${t(`planning.${day}`)} ${t('planning.start')}`}
                    onChangeText={(start) => {
                      setDirty(true);
                      setPreview(null);
                      setWindows({ ...windows, [day]: { ...windows[day]!, start } });
                    }}
                  />
                  <TextInput
                    style={styles.input}
                    value={windows[day]!.end}
                    accessibilityLabel={`${t(`planning.${day}`)} ${t('planning.end')}`}
                    onChangeText={(end) => {
                      setDirty(true);
                      setPreview(null);
                      setWindows({ ...windows, [day]: { ...windows[day]!, end } });
                    }}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
        {[
          { label: t('planning.duration'), value: duration, set: setDuration },
          { label: t('planning.break'), value: gap, set: setGap },
          { label: t('planning.max'), value: max, set: setMax },
        ].map((field) => (
          <View style={styles.group} key={field.label}>
            <Text style={styles.label}>{field.label}</Text>
            <TextInput
              style={styles.input}
              keyboardType="number-pad"
              value={field.value}
              accessibilityLabel={field.label}
              onChangeText={(value) => {
                setDirty(true);
                setPreview(null);
                field.set(value);
              }}
            />
          </View>
        ))}
        <View style={styles.group}>
          <Text style={styles.label}>{t('planning.period')}</Text>
          <View style={styles.row}>
            {([null, 'morning', 'afternoon', 'evening'] as const).map((value) => (
              <Pressable
                key={value ?? 'none'}
                style={[
                  styles.button,
                  draft.preferredPeriod === value && {
                    backgroundColor: theme.colors.primaryContainer,
                  },
                ]}
                accessibilityRole="radio"
                accessibilityState={{ selected: draft.preferredPeriod === value }}
                onPress={() => modify({ preferredPeriod: value })}
              >
                <Text style={styles.action}>
                  {t(value ? `planning.${value}` : 'planning.none')}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        {button(t('planning.preview'), previewPlan)}
        {preview ? (
          <View style={styles.group}>
            <Text style={styles.label}>{t('planning.previewTitle')}</Text>
            {preview.map((block) => (
              <Text key={block.id} style={styles.body}>
                {block.step.title} ·{' '}
                {block.startAt
                  ? new Date(block.startAt).toLocaleString(locale, {
                      weekday: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : t('planning.noSpace')}{' '}
                · {t('planning.minutes', { minutes: block.durationMinutes })}
              </Text>
            ))}
            {!preview.length ? <Text style={styles.body}>{t('planning.empty')}</Text> : null}
          </View>
        ) : null}
        {button(t(state.profile.preferences.enabled ? 'planning.save' : 'planning.activate'), save)}
        {state.profile.preferences.enabled
          ? button(t('planning.disable'), () => {
              state.updatePreferences({ enabled: false });
              setDirty(false);
            })
          : null}
        {(['learningEnabled', 'chatContextEnabled'] as const).map((key) => (
          <View key={key} style={styles.group}>
            <View style={styles.row}>
              <Text style={styles.label}>
                {t(key === 'learningEnabled' ? 'planning.learning' : 'planning.chat')}
              </Text>
              <Switch
                value={state.profile.preferences[key]}
                accessibilityLabel={t(
                  key === 'learningEnabled' ? 'planning.learning' : 'planning.chat',
                )}
                onValueChange={(value) => {
                  state.updatePreferences({ [key]: value });
                  setDraft((current) => ({ ...current, [key]: value }));
                }}
              />
            </View>
            <Text style={styles.body}>
              {t(key === 'learningEnabled' ? 'planning.learningBody' : 'planning.chatBody')}
            </Text>
          </View>
        ))}
        {suggestions.length ? (
          suggestions.map((suggestion) => (
            <View style={styles.group} key={suggestion.kind}>
              <Text style={styles.body}>
                {t(
                  suggestion.kind === 'period'
                    ? 'planning.suggestionPeriod'
                    : 'planning.suggestionDuration',
                  {
                    samples: suggestion.samples,
                    value:
                      typeof suggestion.value === 'string'
                        ? t(`planning.${suggestion.value}`)
                        : suggestion.value,
                  },
                )}
              </Text>
              <View style={styles.row}>
                {button(t('planning.accept'), () => {
                  state.updatePreferences(
                    suggestion.kind === 'period'
                      ? {
                          preferredPeriod:
                            suggestion.value as PlanningPreferences['preferredPeriod'],
                        }
                      : { durationMinutes: suggestion.value as number },
                  );
                  setDirty(false);
                })}
                {button(t('planning.reject'), () =>
                  state.updatePreferences({
                    rejectedUntil: {
                      ...state.profile.preferences.rejectedUntil,
                      [suggestion.kind]: new Date(Date.now() + 30 * 86400000).toISOString(),
                    },
                  }),
                )}
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.body}>{t('planning.emptyLearning')}</Text>
        )}
        {button(t('planning.reset'), () => setResetVisible(true))}
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {t(`planning.sync.${state.owner === 'local' ? 'local' : state.syncStatus}`)}
        </Text>
        {state.syncStatus === 'offline'
          ? button(t('planning.retry'), () =>
              usePlanningStore.setState({
                mutationId: `retry:${Date.now()}`,
                syncStatus: 'pending',
              }),
            )
          : null}
        {state.syncStatus === 'conflict' ? (
          <View style={styles.group}>
            {state.conflicts.map((key) => (
              <View key={key}>
                <Text style={styles.label}>{preferenceLabel(key)}</Text>
                <Text style={styles.body}>
                  {t('planning.localValue', {
                    value: preferenceValue(key, state.profile.preferences),
                  })}
                </Text>
                <Text style={styles.body}>
                  {t('planning.remoteValue', {
                    value: preferenceValue(key, state.remote!.preferences),
                  })}
                </Text>
              </View>
            ))}
            {button(t('planning.keepLocal'), () => {
              state.resolveConflict(true);
              setDirty(false);
            })}
            {button(t('planning.keepRemote'), () => {
              state.resolveConflict(false);
              setDirty(false);
            })}
          </View>
        ) : null}
        {state.importAvailable ? (
          <View style={styles.group}>
            <Text style={styles.body}>{t('planning.import')}</Text>
            {button(t('planning.importAction'), () => {
              void state.importGuest(true);
            })}
            {button(t('planning.reject'), () => {
              void state.importGuest(false);
            })}
          </View>
        ) : null}
        {error || state.storageError ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {error || t('planning.storageError')}
          </Text>
        ) : null}
        {state.storageError ? button(t('planning.retryStorage'), state.retryStorage) : null}
      </ScrollView>
      <ConfirmModal
        visible={resetVisible}
        title={t('planning.reset')}
        message={t('planning.resetBody')}
        confirmLabel={t('planning.reset')}
        cancelLabel={t('common.cancel')}
        destructive
        onConfirm={() => {
          state.resetLearning();
          setResetVisible(false);
        }}
        onCancel={() => setResetVisible(false)}
      />
    </>
  );
}
