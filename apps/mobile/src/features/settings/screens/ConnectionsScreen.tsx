import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { getMirrorQueueLength } from '@/features/calendar/public';
import { ConnectionCard } from '@/features/connections/public';
import type { RootStackParamList } from '@/shared/navigation/types';
import { useI18n } from '@/shared/i18n/i18n';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import {
  SCREEN_CONTENT_BOTTOM_PADDING,
  SPACING,
  type AppTheme,
  useAppTheme,
} from '@/shared/theme/theme';
import { ScreenIntro } from '@/shared/ui/ScreenIntro';
import { CONNECTIONS, isConnected, type ConnectionDefinition } from '../connectionRegistry';

type Props = NativeStackScreenProps<RootStackParamList, 'Connections'>;

/**
 * Una tarjeta de provider más su estado propio.
 *
 * La cola de espejo y sus switches son de Calendar, no genéricos: Tasks no
 * tiene cola (su espejo todavía no existe en el cliente) y mostrarle la de
 * Calendar sería mentir. Por eso todo lo de espejo va detrás de `hasMirror`.
 */
const ConnectionSection = ({ definition }: { definition: ConnectionDefinition }) => {
  const theme = useAppTheme();
  const sectionStyles = useMemo(() => createSectionStyles(theme), [theme]);
  const mirrorStyles = useMemo(() => createMirrorStyles(theme), [theme]);
  const provider = definition.useProvider();
  const { t } = useI18n();
  const hasMirror = provider.id === 'google-calendar';
  // Espejo vive en el conector: mismo store que lee `useMirrorEffects`, así
  // que mover los switches de pantalla no cambia el motor.
  const mirrorGoalsEnabled = useSettingsStore((state) => state.mirrorGoalsEnabled);
  const mirrorHabitsEnabled = useSettingsStore((state) => state.mirrorHabitsEnabled);
  const setMirrorGoalsEnabled = useSettingsStore((state) => state.setMirrorGoalsEnabled);
  const setMirrorHabitsEnabled = useSettingsStore((state) => state.setMirrorHabitsEnabled);
  const [mirrorPending, setMirrorPending] = useState(0);
  const connected = isConnected(provider);
  // Sin conexión no hay espejo a la vista: no se renderiza deshabilitado,
  // simplemente no existe hasta conectar.
  const showMirrorSwitches = connected && hasMirror;

  useEffect(() => {
    let active = true;
    if (!hasMirror || !connected) {
      setMirrorPending(0);
      return;
    }
    void getMirrorQueueLength()
      .then((count) => {
        if (active) setMirrorPending(count);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [connected, hasMirror, provider.status]);

  return (
    <View style={sectionStyles.section}>
      <ConnectionCard
        provider={provider}
        icon={definition.icon}
        statusDetail={
          hasMirror && mirrorPending > 0
            ? t('connections.mirrorPending', { count: mirrorPending })
            : null
        }
        onDisconnect={connected ? () => void provider.disconnect() : undefined}
      />
      {showMirrorSwitches ? (
        <View style={mirrorStyles.card}>
          <View style={mirrorStyles.row}>
            <View style={mirrorStyles.copy}>
              <Text style={mirrorStyles.label}>{t('settings.mirrorGoals')}</Text>
              <Text style={mirrorStyles.description}>{t('settings.mirrorGoalsDescription')}</Text>
            </View>
            <Switch
              value={mirrorGoalsEnabled}
              onValueChange={setMirrorGoalsEnabled}
              accessibilityLabel={t('settings.mirrorGoals')}
            />
          </View>
          <View style={mirrorStyles.row}>
            <View style={mirrorStyles.copy}>
              <Text style={mirrorStyles.label}>{t('settings.mirrorHabits')}</Text>
              <Text style={mirrorStyles.description}>{t('settings.mirrorHabitsDescription')}</Text>
            </View>
            <Switch
              value={mirrorHabitsEnabled}
              onValueChange={setMirrorHabitsEnabled}
              accessibilityLabel={t('settings.mirrorHabits')}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
};

export const ConnectionsScreen = (_props: Props) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <ScreenIntro title={t('connections.title')} subtitle={t('connections.subtitle')} />
      {CONNECTIONS.filter((definition) => definition.enabled()).map((definition) => (
        <ConnectionSection key={definition.id} definition={definition} />
      ))}
    </ScrollView>
  );
};

const createStyles = ({ colors }: AppTheme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { padding: SPACING.lg, paddingBottom: SCREEN_CONTENT_BOTTOM_PADDING },
  });

const createSectionStyles = (_theme: AppTheme) =>
  StyleSheet.create({
    section: { marginBottom: SPACING.md },
  });

const createMirrorStyles = ({ colors, radius, type }: AppTheme) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      borderRadius: radius.lg,
      padding: SPACING.md,
      gap: SPACING.md,
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
    copy: { flex: 1 },
    label: { ...type.titleMd, color: colors.onSurface },
    description: { ...type.bodySm, color: colors.onSurfaceVariant, marginTop: 1 },
  });
