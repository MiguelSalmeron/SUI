import type { CalendarRequest } from '../model/chatCalendar';
import type { CalendarWrite } from '@sui/contracts';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@/shared/ui/Ionicons';
import { useI18n } from '@/shared/i18n/i18n';
import { SPACING, useAppTheme } from '@/shared/theme/theme';
import { Reveal } from '@/shared/ui/Reveal';

export type CalendarActivity =
  | 'disconnected'
  | 'reading'
  | 'organizing'
  | 'used'
  | 'unavailable'
  | 'reauth'
  | 'connecting'
  | 'ready'
  | 'skipped';

type CalendarChange = {
  write: CalendarWrite;
  owner: string;
  from?: string;
  state: 'pending' | 'saving' | 'saved' | 'changed' | 'failed';
};

export type TurnActivity = {
  change?: CalendarChange;
  calendarRequest?: CalendarRequest;
  calendar?: CalendarActivity;
  summary?: Record<number, string>;
  incomplete?: boolean;
};

export const CalendarIcon = () => (
  <Image
    source={require('../../../../assets/brand/google-calendar.webp')}
    style={styles.logo}
    accessible={false}
  />
);

export function ChatTurnActivity({
  activity,
  animated,
  onRetryCalendar,
  onSkipCalendar,
  onReconnect,
  onConfirmChange,
}: {
  activity: TurnActivity;
  animated: boolean;
  onRetryCalendar: () => void;
  onSkipCalendar: () => void;
  onReconnect: () => void;
  onConfirmChange: (change: CalendarChange) => void;
}) {
  const { t, formatDate } = useI18n();
  const { colors, type, radius } = useAppTheme();
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const parts = Object.entries(activity.summary ?? {}).filter(([, text]) => text.trim());
  const phase = activity.calendar;
  const change = activity.change;
  const date = (value: string, timeZone: string) =>
    formatDate(new Date(value), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
    });
  const failed =
    phase === 'unavailable' || phase === 'reauth' || phase === 'ready' || phase === 'disconnected';
  const statusStyle = { ...type.labelMd, color: colors.onSurfaceVariant };
  const textStyle = { ...type.bodySm, color: colors.onSurface };
  const linkStyle = { ...type.labelMd, color: colors.primary };
  const logo = <CalendarIcon />;
  const content = (
    <View
      style={[
        styles.panel,
        { backgroundColor: colors.surfaceContainerLow, borderRadius: radius.lg },
      ]}
    >
      {parts.map(([key, text]) => (
        <Text key={key} selectable style={textStyle}>
          {text.trim()}
        </Text>
      ))}
    </View>
  );

  return (
    <View style={styles.root}>
      {phase && phase !== 'skipped' ? (
        <Reveal enabled={animated} key={phase}>
          {phase === 'used' ? (
            <Pressable
              style={styles.line}
              onPress={() => setActivityOpen(!activityOpen)}
              accessibilityRole="button"
              accessibilityState={{ expanded: activityOpen }}
            >
              {logo}
              <Text style={statusStyle}>
                {t('chat.calendar.used')} · {t('chat.calendar.details')}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.line}>
              {logo}
              <Text accessibilityLiveRegion="polite" style={statusStyle}>
                {t(`chat.calendar.${phase}`)}
              </Text>
            </View>
          )}
        </Reveal>
      ) : null}
      {phase === 'used' && activityOpen ? (
        <Text style={textStyle}>{t('chat.calendar.usedDetail')}</Text>
      ) : null}
      {failed || phase === 'connecting' ? (
        <View style={styles.actions}>
          <Pressable
            disabled={phase === 'connecting'}
            style={styles.line}
            onPress={phase === 'reauth' || phase === 'disconnected' ? onReconnect : onRetryCalendar}
            accessibilityRole="button"
          >
            <Text style={linkStyle}>
              {t(
                phase === 'disconnected'
                  ? 'chat.calendar.connect'
                  : phase === 'reauth'
                    ? 'chat.calendar.reconnect'
                    : 'chat.retry',
              )}
            </Text>
          </Pressable>
          <Pressable style={styles.line} onPress={onSkipCalendar} accessibilityRole="button">
            <Text style={linkStyle}>{t('chat.calendar.skip')}</Text>
          </Pressable>
        </View>
      ) : null}
      {change ? (
        <View
          style={[
            styles.panel,
            { backgroundColor: colors.surfaceContainerLow, borderRadius: radius.lg },
          ]}
        >
          <View style={styles.actions}>
            <CalendarIcon />
            <Text style={statusStyle}>{change.write.title}</Text>
          </View>
          <Text style={textStyle}>
            {change.from ? `${date(change.from, change.write.timeZone)} → ` : ''}
            {date(change.write.start, change.write.timeZone)} –{' '}
            {date(change.write.end, change.write.timeZone)}
          </Text>
          {change.state !== 'pending' ? (
            <Text accessibilityLiveRegion="polite" style={statusStyle}>
              {t(
                change.state === 'failed'
                  ? 'chat.calendar.saveFailed'
                  : `chat.calendar.${change.state}`,
              )}
            </Text>
          ) : null}
          {change.state === 'pending' || change.state === 'failed' ? (
            <Pressable
              accessibilityRole="button"
              style={styles.line}
              onPress={() => onConfirmChange(change)}
            >
              <Text style={linkStyle}>{t('chat.calendar.confirm')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {parts.length ? (
        <Reveal enabled={animated}>
          <Pressable
            style={styles.line}
            onPress={() => setSummaryOpen(!summaryOpen)}
            accessibilityRole="button"
            accessibilityState={{ expanded: summaryOpen }}
          >
            <Ionicons
              name={summaryOpen ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={colors.primary}
            />
            <Text style={linkStyle}>{t('chat.reasoning.summary')}</Text>
          </Pressable>
          {summaryOpen ? <Reveal enabled={animated}>{content}</Reveal> : null}
        </Reveal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.xs, alignSelf: 'stretch' },
  line: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    flexShrink: 1,
  },
  logo: { width: 21, height: 21, resizeMode: 'contain' },
  panel: { gap: SPACING.sm, padding: SPACING.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.md },
});
