import { useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { isChatPlanDate, parseChatPlan, CHAT_PLAN_TITLE_LIMIT } from '@sui/contracts';
import {
  applyChatPlan,
  localDateKey,
  useProductivityStore,
  type ChatPlanResult,
} from '@/shared/domain/productivity/public';
import { useI18n } from '@/shared/i18n/i18n';
import { SPACING, SCREEN_MAX_CONTENT_WIDTH, useAppTheme } from '@/shared/theme/theme';
import { Ionicons } from '@/shared/ui/Ionicons';
import { useChatStore, flushChatHistory } from '../store/useChatStore';
import type { ChatMessage, ChatPlanDraft } from '../types/chat';
import { CHAT_TTL_MS } from '../types/chat';

interface Props {
  message: ChatMessage & { plan: ChatPlanDraft };
  owner: string | null;
  onFocus: (result: ChatPlanResult) => void;
  onViewGoal: (goalId: string) => void;
}

export const ChatPlanCard = ({ message, owner, onFocus, onViewGoal }: Props) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const goals = useProductivityStore((state) => state.goals);
  const syncStatus = useProductivityStore((state) => state.syncStatus);
  const [visible, setVisible] = useState(false);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const plan = message.plan;
  const edited = plan.edited ?? {
    title: plan.proposal.title,
    milestones: plan.proposal.milestones.map((step) => ({
      id: step.id,
      title: step.title,
      minutes: String(step.estimatedMinutes),
    })),
  };
  const unavailable =
    plan.invalidated || plan.owner !== owner || message.createdAt < Date.now() - CHAT_TTL_MS;
  const locked = busy || !!plan.confirmed;
  const selected = edited.milestones.filter((step) => plan.selectedIds.includes(step.id));
  const change = (patch: Partial<ChatPlanDraft>) => {
    if (locked || unavailable) return;
    useChatStore.getState().updatePlan(message.id, { ...plan, ...patch });
    setError('');
  };
  const changeStep = (id: string, patch: Partial<(typeof edited.milestones)[number]>) =>
    change({
      edited: {
        ...edited,
        milestones: edited.milestones.map((step) =>
          step.id === id ? { ...step, ...patch } : step,
        ),
      },
    });
  const move = (index: number, delta: number) => {
    const milestones = [...edited.milestones];
    [milestones[index], milestones[index + delta]] = [milestones[index + delta], milestones[index]];
    change({ edited: { ...edited, milestones } });
  };
  const confirm = async () => {
    if (saving.current || unavailable) return;
    const current = useChatStore.getState().messages.find((item) => item.id === message.id);
    if (!current?.plan || current.plan.invalidated || current.createdAt < Date.now() - CHAT_TTL_MS)
      return;
    const proposal = parseChatPlan(
      {
        title: edited.title,
        milestones: selected.map((step) => ({
          id: step.id,
          title: step.title,
          estimatedMinutes: /^\d+$/.test(step.minutes) ? Number(step.minutes) : NaN,
        })),
      },
      1,
    );
    if (!plan.confirmed && !proposal) {
      setError(t('chat.plan.invalid'));
      return;
    }
    if (
      !plan.confirmed &&
      plan.destination.kind === 'new' &&
      (!isChatPlanDate(plan.destination.deadline) || plan.destination.deadline < localDateKey())
    ) {
      setError(t('chat.plan.dateRequired'));
      return;
    }
    if (
      !plan.confirmed &&
      plan.destination.kind === 'existing' &&
      !goals.some(
        (goal) =>
          plan.destination.kind === 'existing' &&
          goal.id === plan.destination.goalId &&
          !goal.completed,
      )
    ) {
      setError(t('chat.plan.destinationMissing'));
      return;
    }
    const input = plan.confirmed ?? {
      proposal: proposal!,
      destination: plan.destination,
      operationId: plan.operationId,
      owner: plan.owner,
    };
    saving.current = true;
    setBusy(true);
    setError('');
    const confirmed = { ...plan, confirmed: input };
    useChatStore.getState().updatePlan(message.id, confirmed);
    try {
      await flushChatHistory();
      const result = await applyChatPlan(input);
      const latest = useChatStore.getState().messages.find((item) => item.id === message.id);
      if (latest?.plan && !latest.plan.invalidated && latest.plan.owner === owner) {
        useChatStore.getState().updatePlan(message.id, { ...latest.plan, saved: result });
        setVisible(false);
      }
    } catch (failure) {
      const code = failure instanceof Error ? failure.message : '';
      if (code === 'invalid-destination') {
        const latest = useChatStore.getState().messages.find((item) => item.id === message.id);
        if (latest?.plan && !latest.plan.invalidated)
          useChatStore.getState().updatePlan(message.id, { ...latest.plan, confirmed: undefined });
      }

      setError(
        t(
          code === 'invalid-destination' ||
            code === 'destination-changed' ||
            code === 'operation-destination'
            ? 'chat.plan.destinationMissing'
            : code === 'owner-changed'
              ? 'chat.plan.ownerChanged'
              : 'chat.plan.saveError',
        ),
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const button = (label: string, onPress: () => void, primary = false, disabled = false) => (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, primary && styles.primary, disabled && styles.disabled]}
    >
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
    </TouchableOpacity>
  );
  if (unavailable) return <Text style={styles.note}>{t('chat.plan.ownerChanged')}</Text>;
  return (
    <View style={styles.card} testID="chat-plan-card">
      <Text style={styles.title} accessibilityRole="header">
        {plan.saved?.title ?? edited.title}
      </Text>
      <Text style={styles.status} accessibilityLiveRegion="polite">
        {t(plan.saved ? 'chat.plan.saved' : 'chat.plan.unsaved')}
      </Text>
      {plan.saved ? (
        <>
          <Text style={styles.body}>
            {t('chat.plan.count', { count: plan.saved.milestoneIds.length })}
          </Text>
          <Text style={styles.note}>
            {t(syncStatus === 'synced' ? 'chat.plan.cloudSynced' : 'chat.plan.cloudSeparate')}
          </Text>
          {button(t('chat.plan.focus'), () => onFocus(plan.saved!), true)}
          {button(t('chat.plan.view'), () => onViewGoal(plan.saved!.goalId))}
        </>
      ) : (
        <>
          {selected.map((step, index) => (
            <View key={step.id} style={styles.previewStep}>
              <Text style={styles.body}>
                {index + 1}. {step.title}
              </Text>
              <Text style={styles.note}>{t('chat.plan.minutes', { count: step.minutes })}</Text>
            </View>
          ))}
          {button(t('chat.plan.review'), () => setVisible(true), true)}
        </>
      )}
      <Modal
        visible={visible}
        transparent
        animationType="none"
        onRequestClose={() => {
          if (!busy) setVisible(false);
        }}
        statusBarTranslucent
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View
            style={[
              styles.sheet,
              {
                paddingBottom: Math.max(insets.bottom, SPACING.md),
                paddingTop: Math.max(insets.top, SPACING.md),
              },
            ]}
            accessibilityViewIsModal
          >
            <View style={styles.header}>
              <Text style={styles.title} accessibilityRole="header">
                {t('chat.plan.review')}
              </Text>
              {button(
                t('common.cancel'),
                () => {
                  setPickerVisible(false);
                  setVisible(false);
                },
                false,
                busy,
              )}
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.fields}>
              <Text style={styles.note}>
                {t(plan.confirmed ? 'chat.plan.retryLocked' : 'chat.plan.reviewHint')}
              </Text>
              <Text style={styles.label}>{t('chat.plan.title')}</Text>
              <TextInput
                style={styles.input}
                accessibilityLabel={t('chat.plan.title')}
                value={edited.title}
                editable={!locked}
                maxLength={CHAT_PLAN_TITLE_LIMIT}
                multiline
                onChangeText={(title) => change({ edited: { ...edited, title } })}
              />
              {edited.milestones.map((step, index) => (
                <View key={step.id} style={styles.editorStep}>
                  <TouchableOpacity
                    style={styles.select}
                    accessibilityRole="checkbox"
                    accessibilityLabel={t('chat.plan.selectStep', { count: index + 1 })}
                    accessibilityState={{
                      checked: plan.selectedIds.includes(step.id),
                      disabled: locked,
                    }}
                    disabled={locked}
                    onPress={() =>
                      change({
                        selectedIds: plan.selectedIds.includes(step.id)
                          ? plan.selectedIds.filter((id) => id !== step.id)
                          : [...plan.selectedIds, step.id],
                      })
                    }
                  >
                    <Ionicons
                      name={plan.selectedIds.includes(step.id) ? 'checkbox' : 'square-outline'}
                      size={24}
                      color={theme.colors.primary}
                    />
                    <Text style={styles.label}>{t('chat.plan.step', { count: index + 1 })}</Text>
                  </TouchableOpacity>
                  <TextInput
                    style={styles.input}
                    accessibilityLabel={t('chat.plan.step', { count: index + 1 })}
                    value={step.title}
                    editable={!locked}
                    maxLength={CHAT_PLAN_TITLE_LIMIT}
                    multiline
                    onChangeText={(title) => changeStep(step.id, { title })}
                  />
                  <Text style={styles.label}>{t('chat.plan.duration')}</Text>
                  <TextInput
                    style={styles.input}
                    accessibilityLabel={t('chat.plan.stepMinutes', { count: index + 1 })}
                    value={step.minutes}
                    editable={!locked}
                    keyboardType="number-pad"
                    maxLength={3}
                    onChangeText={(minutes) => changeStep(step.id, { minutes })}
                  />
                  <View style={styles.reorder}>
                    {button(
                      t('chat.plan.moveUp', { count: index + 1 }),
                      () => move(index, -1),
                      false,
                      locked || index === 0,
                    )}
                    {button(
                      t('chat.plan.moveDown', { count: index + 1 }),
                      () => move(index, 1),
                      false,
                      locked || index === edited.milestones.length - 1,
                    )}
                  </View>
                </View>
              ))}
              <Text style={styles.label}>{t('chat.plan.destination')}</Text>
              <TouchableOpacity
                style={[styles.button, plan.destination.kind === 'new' && styles.selected]}
                accessibilityRole="radio"
                accessibilityState={{ selected: plan.destination.kind === 'new', disabled: locked }}
                disabled={locked}
                onPress={() =>
                  change({ destination: { kind: 'new', deadline: plan.proposal.deadline ?? '' } })
                }
              >
                <Text style={styles.buttonText}>{t('chat.plan.newGoal')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, plan.destination.kind === 'existing' && styles.selected]}
                accessibilityRole="radio"
                accessibilityState={{
                  selected: plan.destination.kind === 'existing',
                  disabled: locked,
                }}
                disabled={locked}
                onPress={() => change({ destination: { kind: 'existing', goalId: '' } })}
              >
                <Text style={styles.buttonText}>{t('chat.plan.existingGoal')}</Text>
              </TouchableOpacity>
              {plan.destination.kind === 'existing' ? (
                <>
                  <Text style={styles.note}>{t('chat.plan.keepDate')}</Text>
                  {goals
                    .filter((goal) => !goal.completed)
                    .map((goal) => (
                      <TouchableOpacity
                        key={goal.id}
                        style={[
                          styles.button,
                          plan.destination.kind === 'existing' &&
                            plan.destination.goalId === goal.id &&
                            styles.selected,
                        ]}
                        accessibilityRole="radio"
                        accessibilityLabel={`${goal.title}, ${goal.deadline}`}
                        accessibilityState={{
                          selected:
                            plan.destination.kind === 'existing' &&
                            plan.destination.goalId === goal.id,
                          disabled: locked,
                        }}
                        disabled={locked}
                        onPress={() =>
                          change({ destination: { kind: 'existing', goalId: goal.id } })
                        }
                      >
                        <Text style={styles.buttonText}>
                          {goal.title} · {goal.deadline}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  {!goals.some((goal) => !goal.completed) && (
                    <Text style={styles.note}>{t('chat.plan.noGoals')}</Text>
                  )}
                </>
              ) : (
                <>
                  <Text style={styles.label}>{t('goalForm.deadline')}</Text>
                  {Platform.OS === 'web' ? (
                    <TextInput
                      style={styles.input}
                      accessibilityLabel={t('goalForm.exactDate')}
                      placeholder="YYYY-MM-DD"
                      placeholderTextColor={theme.colors.onSurfaceVariant}
                      value={plan.destination.deadline}
                      editable={!locked}
                      onChangeText={(deadline) =>
                        change({ destination: { kind: 'new', deadline } })
                      }
                    />
                  ) : (
                    <>
                      {button(
                        plan.destination.deadline || t('chat.plan.chooseDate'),
                        () => setPickerVisible(true),
                        false,
                        locked,
                      )}
                      {pickerVisible && (
                        <DateTimePicker
                          value={
                            new Date(
                              `${isChatPlanDate(plan.destination.deadline) ? plan.destination.deadline : localDateKey()}T12:00:00`,
                            )
                          }
                          mode="date"
                          minimumDate={new Date(`${localDateKey()}T00:00:00`)}
                          {...(Platform.OS === 'android'
                            ? { presentation: 'dialog' as const }
                            : {})}
                          onValueChange={(_, date) => {
                            change({ destination: { kind: 'new', deadline: localDateKey(date) } });
                            setPickerVisible(false);
                          }}
                          onDismiss={() => setPickerVisible(false)}
                        />
                      )}
                    </>
                  )}
                </>
              )}
              {error ? (
                <Text style={styles.error} accessibilityLiveRegion="assertive">
                  {error}
                </Text>
              ) : null}
              {button(
                t(
                  busy
                    ? 'chat.plan.saving'
                    : plan.confirmed
                      ? 'chat.plan.retrySave'
                      : plan.destination.kind === 'new'
                        ? 'chat.plan.create'
                        : 'chat.plan.add',
                  { count: selected.length },
                ),
                () => {
                  void confirm();
                },
                true,
                busy || (!plan.confirmed && selected.length === 0),
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const createStyles = ({ colors, type, radius }: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    card: {
      width: '100%',
      padding: SPACING.md,
      gap: SPACING.sm,
      marginBottom: SPACING.lg,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      backgroundColor: colors.surfaceContainerLow,
    },
    title: { ...type.titleLg, color: colors.onSurface, flexShrink: 1 },
    body: { ...type.bodyLg, color: colors.onSurface, flexShrink: 1 },
    note: { ...type.bodySm, color: colors.onSurfaceVariant },
    status: { ...type.labelLg, color: colors.primary },
    previewStep: { gap: SPACING.xs, paddingVertical: SPACING.xs },
    button: {
      minWidth: 44,
      minHeight: 44,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: radius.md,
    },
    primary: { backgroundColor: colors.primary },
    buttonText: { ...type.labelLg, color: colors.primary, textAlign: 'center', flexShrink: 1 },
    primaryText: { color: colors.onPrimary },
    disabled: { opacity: 0.5 },
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
    sheet: {
      width: '100%',
      maxWidth: SCREEN_MAX_CONTENT_WIDTH,
      alignSelf: 'center',
      maxHeight: '94%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      paddingHorizontal: SPACING.md,
    },
    header: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    fields: { gap: SPACING.sm, paddingBottom: SPACING.md },
    label: { ...type.labelLg, color: colors.onSurface },
    input: {
      ...type.bodyLg,
      minHeight: 48,
      padding: SPACING.sm,
      color: colors.onSurface,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      borderRadius: radius.md,
    },
    editorStep: {
      gap: SPACING.sm,
      paddingVertical: SPACING.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.outlineVariant,
    },
    select: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: SPACING.sm },
    reorder: { flexDirection: 'row', flexWrap: 'wrap' },
    selected: {
      backgroundColor: colors.primaryContainer,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    error: { ...type.bodyMd, color: colors.error },
  });
