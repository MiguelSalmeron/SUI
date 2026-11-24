import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import {
  isPlanningCalendarStale,
  usePlanningCalendar,
} from '@/shared/infrastructure/calendar/planningCalendar';
import { hasActivePomodoroSession, usePomodoroStore } from '@/features/pomodoro/public';
import { localDateKey, useProductivityStore } from '@/shared/domain/productivity/public';
import { useI18n } from '@/shared/i18n/i18n';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import type { RootStackNavigationProp } from '@/shared/navigation/types';
import { SPACING, useAppTheme } from '@/shared/theme/theme';
import { recordTelemetry } from '@/shared/observability/telemetry';
import { blocksForDate, eventIntervals, type ScheduledBlock } from '../model/planner';
import { canPlaceBlock } from '../model/actions';
import { usePlanningStore } from '../store/usePlanningStore';

export function PlanningPanel({ date }: { date?: string }) {
  const { t, locale } = useI18n();
  const theme = useAppTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        section: {
          gap: SPACING.md,
          padding: SPACING.md,
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.xl,
          ...theme.elevation.soft,
          borderWidth: theme.scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
          borderColor: theme.colors.outlineVariant,
        },
        title: { ...theme.type.titleMd, color: theme.colors.onSurface },
        body: { ...theme.type.bodyMd, color: theme.colors.onSurfaceVariant },
        row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, alignItems: 'center' },
        button: {
          minHeight: 44,
          paddingHorizontal: SPACING.md,
          paddingVertical: SPACING.sm,
          justifyContent: 'center',
          borderRadius: theme.radius.full,
          backgroundColor: theme.colors.surfaceContainerHigh,
        },
        action: { ...theme.type.labelMd, color: theme.colors.primary },
        block: {
          gap: SPACING.xs,
          paddingVertical: SPACING.sm,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.colors.outlineVariant,
        },
        input: {
          ...theme.type.bodyMd,
          color: theme.colors.onSurface,
          borderWidth: 1,
          borderColor: theme.colors.outline,
          padding: SPACING.sm,
          minHeight: 44,
          borderRadius: theme.radius.sm,
          minWidth: 100,
        },
        error: { ...theme.type.bodySm, color: theme.colors.error },
      }),
    [theme],
  );
  const navigation = useNavigation<RootStackNavigationProp>();
  const state = usePlanningStore();
  const calendar = usePlanningCalendar();
  const [checkVisible, setCheckVisible] = useState(false);
  const [energy, setEnergy] = useState<'low' | 'normal' | 'high'>('normal');
  const [available, setAvailable] = useState('');
  const [details, setDetails] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<ScheduledBlock | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  if (!PRODUCT_CONFIG.adaptivePlanningEnabled || !state.loaded) return null;
  const today = localDateKey();
  const selected = date ?? today;
  const prefs = state.profile.preferences;
  const stale = isPlanningCalendarStale(calendar);
  const blocks = blocksForDate(state.blocks, selected);
  const button = (label: string, onPress: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, disabled && { opacity: 0.5 }]}
    >
      <Text style={styles.action}>{label}</Text>
    </Pressable>
  );
  if (!prefs.enabled)
    return (
      <View style={styles.section}>
        {button(t('planning.configure'), () => navigation.navigate('PlanningSettings'))}
      </View>
    );
  const format = (value: string | null) =>
    value
      ? new Date(value).toLocaleString(locale, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : t('planning.noSpace');
  const move = () => {
    if (
      !editing ||
      stale ||
      !/^\d{4}-\d{2}-\d{2}$/.test(editDate) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(editTime)
    ) {
      setError(t('planning.moveError'));
      return;
    }
    const at = new Date(`${editDate}T${editTime}:00`);
    const target = editing.step.target;
    const deadline =
      target.kind === 'habit'
        ? undefined
        : useProductivityStore.getState().goals.find((goal) => goal.id === target.goalId)?.deadline;
    if (
      localDateKey(at) !== editDate ||
      (deadline && deadline >= today && editDate > deadline) ||
      !canPlaceBlock(editing, at, state.blocks, calendar.data, prefs, new Date())
    ) {
      setError(t('planning.moveError'));
      return;
    }
    state.setBlocks(
      state.blocks.map((block) =>
        block.id !== editing.id
          ? block
          : {
              ...block,
              startAt: at.toISOString(),
              endAt: new Date(at.getTime() + block.durationMinutes * 60000).toISOString(),
              status: 'scheduled',
              fixed: true,
              reason: 'preference',
            },
      ),
    );
    const now = new Date();
    state.addFact({
      id: `move:${now.getTime()}:${Math.random().toString(36).slice(2)}`,
      kind: 'moved',
      occurredAt: now.toISOString(),
      localDate: localDateKey(now),
      localHour: at.getHours(),
      durationMinutes: editing.durationMinutes,
      subjectKind: target.kind,
    });
    setEditing(null);
    setError('');
  };
  const undo = () => {
    if (!state.undoBlocks || stale) {
      setError(t('planning.undoConflict'));
      return;
    }
    let result = [...state.blocks];
    let conflict = false;
    for (const change of state.changes) {
      const old = state.undoBlocks.find((block) => block.id === change.id);
      const current = result.find((block) => block.id === change.id);
      if (
        !old ||
        !current ||
        !old.startAt ||
        current.status !== 'scheduled' ||
        !canPlaceBlock(old, new Date(old.startAt), result, calendar.data, prefs, new Date())
      ) {
        conflict = true;
        continue;
      }
      result = result.map((block) =>
        block.id === old.id ? { ...old, fixed: true, fixedUntil: today } : block,
      );
    }
    state.setBlocks(result);
    usePlanningStore.setState({ undoBlocks: null, changes: [] });
    recordTelemetry('planning.undo', { conflict });
    setError(conflict ? t('planning.undoConflict') : '');
  };
  return (
    <View style={styles.section} testID="planning-panel">
      <View style={styles.row}>
        <Text style={styles.title}>{t('planning.schedule')}</Text>
        {button(t('planning.title'), () => navigation.navigate('PlanningSettings'))}
      </View>
      {stale ? (
        <View>
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {t('planning.stale')}
          </Text>
          {button(t('planning.refresh'), () => {
            void calendar.sync();
          })}
        </View>
      ) : null}
      {state.changes.length ? (
        <View>
          <Text style={styles.body} accessibilityLiveRegion="polite">
            {t('planning.changed', { count: state.changes.length })}
          </Text>
          <View style={styles.row}>
            {button(t('planning.undo'), undo, stale)}
            {button(t('planning.details'), () => setDetails(!details))}
          </View>
          {details
            ? state.changes.map((change) => (
                <Text style={styles.body} key={change.id}>
                  {state.blocks.find((block) => block.id === change.id)?.step.title}:{' '}
                  {format(change.before)} → {format(change.after)} ·{' '}
                  {t(`planning.reason.${change.reason}`)}
                </Text>
              ))
            : null}
        </View>
      ) : null}
      {selected === today
        ? button(t('planning.checkin'), () => setCheckVisible(!checkVisible))
        : null}
      {checkVisible ? (
        <View style={styles.block}>
          <Text style={styles.body}>{t('planning.energy')}</Text>
          <View style={styles.row}>
            {(['low', 'normal', 'high'] as const).map((value) => (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ selected: energy === value }}
                onPress={() => setEnergy(value)}
                style={[
                  styles.button,
                  energy === value && { backgroundColor: theme.colors.primaryContainer },
                ]}
              >
                <Text style={styles.action}>{t(`planning.${value}`)}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.body}>{t('planning.available')}</Text>
          <TextInput
            style={styles.input}
            keyboardType="number-pad"
            value={available}
            onChangeText={setAvailable}
            placeholder={t('planning.unknown')}
            placeholderTextColor={theme.colors.onSurfaceVariant}
            accessibilityLabel={t('planning.available')}
          />
          {button(t('planning.updateCheckin'), () => {
            const minutes = available.trim() ? Number(available) : null;
            if (minutes !== null && (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440)) {
              setError(t('planning.invalid'));
              return;
            }
            state.setCheckIn({
              date: today,
              energy,
              availableMinutes: minutes,
              recordedAt: new Date().toISOString(),
            });
            setCheckVisible(false);
            setError('');
          })}
        </View>
      ) : null}
      {!blocks.length ? (
        <Text style={styles.body}>{t('planning.empty')}</Text>
      ) : (
        blocks.map((block) => {
          const busy = block.status === 'started' || block.status === 'paused';
          const overlap =
            (busy || block.fixed) &&
            block.startAt &&
            block.endAt &&
            eventIntervals(calendar.data).some(
              (event) =>
                Date.parse(block.startAt!) < event.end && Date.parse(block.endAt!) > event.start,
            );
          return (
            <View style={styles.block} key={block.id} testID={`planning-block-${block.id}`}>
              <Text style={styles.title}>{block.step.title}</Text>
              <Text style={styles.body}>
                {block.startAt
                  ? `${format(block.startAt)} · ${t('planning.minutes', { minutes: block.durationMinutes })}`
                  : t('planning.noSpace')}
                {block.fixed ? ` · ${t('planning.fixed')}` : ''}
              </Text>
              {overlap ? <Text style={styles.error}>{t('planning.activeConflict')}</Text> : null}
              <View style={styles.row}>
                {block.status !== 'completed'
                  ? button(t('planning.begin'), () => {
                      const focus = usePomodoroStore.getState();
                      if (!hasActivePomodoroSession(focus))
                        focus.setFocusTarget(block.step.target, block.durationMinutes);
                      navigation.navigate('Pomodoro', {
                        target: block.step.target,
                        sessionMinutes: block.durationMinutes,
                      });
                    })
                  : null}
                {!busy && block.status !== 'completed' ? (
                  <>
                    {button(
                      t(block.fixed ? 'planning.unfix' : 'planning.fix'),
                      () =>
                        state.setBlocks(
                          state.blocks.map((item) =>
                            item.id === block.id
                              ? { ...item, fixed: !item.fixed, fixedUntil: undefined }
                              : item,
                          ),
                        ),
                      !block.startAt,
                    )}
                    {button(
                      t('planning.move'),
                      () => {
                        setEditing(block);
                        setEditDate(
                          block.startAt
                            ? localDateKey(new Date(block.startAt))
                            : block.occurrenceDate,
                        );
                        const at = block.startAt ? new Date(block.startAt) : new Date();
                        setEditTime(
                          `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`,
                        );
                      },
                      stale,
                    )}
                  </>
                ) : null}
              </View>
            </View>
          );
        })
      )}
      {editing ? (
        <View style={styles.block}>
          <Text style={styles.title}>{editing.step.title}</Text>
          <TextInput
            style={styles.input}
            value={editDate}
            onChangeText={setEditDate}
            accessibilityLabel={t('planning.date')}
          />
          <TextInput
            style={styles.input}
            value={editTime}
            onChangeText={setEditTime}
            accessibilityLabel={t('planning.time')}
          />
          <View style={styles.row}>
            {button(t('planning.save'), move)}
            {button(t('common.cancel'), () => setEditing(null))}
          </View>
        </View>
      ) : null}
      {error || state.storageError ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error || t('planning.storageError')}
        </Text>
      ) : null}
    </View>
  );
}
