import { IdentitySheet } from '../components/IdentitySheet';
import { Avatar } from '@/shared/ui/Avatar';
import { defaultIdentity, useIdentityStore } from '@/shared/identity/useIdentityStore';
import { removeLocalPhoto } from '@/shared/infrastructure/profile/localPhoto';
import React, { useContext, useMemo, useRef, useState } from 'react';
import {
  Linking,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@/shared/ui/Ionicons';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { SelectionModal } from '@/shared/ui/SelectionModal';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  AuthContext,
  deleteAnonymousUser,
  deleteRegisteredAccount,
  requestPasswordResetForCurrentUser,
  resendVerificationEmail,
  signOutCurrentUser,
} from '@/features/auth/public';
import { clearGoogleEventsCache } from '@/features/calendar/public';
import { useIntroStore } from '@/features/onboarding/public';
import { auth } from '@/shared/infrastructure/firebase/firebase';
import {
  canSyncProductivity,
  clearLocalProductivity,
  useProductivityStore,
} from '@/shared/domain/productivity/public';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import { clearSuiMemory } from '@/shared/sui/suiMemoryStore';
import { clearDailyMood } from '@/shared/sui/dailyMoodStore';
import { reportError } from '@/shared/observability/telemetry';
import {
  cancelAllAccountabilityNotifications,
  clearAccountability,
  useAccountabilityStore,
} from '@/features/accountability/public';
import {
  cancelAllEngagementNotifications,
  clearEngagement,
  EngagementSettingsSection,
  useEngagementStore,
} from '@/features/engagement/public';
import type { RootStackParamList } from '@/shared/navigation/types';
import { useI18n } from '@/shared/i18n/i18n';
import {
  SCREEN_CONTENT_BOTTOM_PADDING,
  SCREEN_MAX_CONTENT_WIDTH,
  SPACING,
  type AppTheme,
  type ThemeMode,
  useAppTheme,
  useThemeController,
} from '@/shared/theme/theme';
import {
  useSettingsStore,
  type FontSize,
  type LanguagePreference,
} from '@/shared/preferences/useSettingsStore';
import {
  disableNightlyReport,
  scheduleNightlyReport,
  type NotificationEnableResult,
} from '../services/notifications';

type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;
type IconName = keyof typeof Ionicons.glyphMap;

type RowProps = {
  icon: IconName;
  label: string;
  description?: string;
  value?: string;
  onPress?: () => void;
  right?: React.ReactNode;
  destructive?: boolean;
};

const SettingsRow = ({
  icon,
  label,
  description,
  value,
  onPress,
  right,
  destructive,
}: RowProps) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <TouchableOpacity
      style={styles.row}
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={onPress ? 0.68 : 1}
      accessibilityRole={onPress ? 'button' : 'none'}
    >
      <View style={styles.rowIcon}>
        <Ionicons
          name={icon}
          size={21}
          color={destructive ? theme.colors.error : theme.colors.primary}
        />
      </View>
      <View style={styles.rowCopy}>
        <Text style={[styles.rowLabel, destructive && { color: theme.colors.error }]}>{label}</Text>
        {description ? <Text style={styles.rowDescription}>{description}</Text> : null}
      </View>
      {value ? <Text style={styles.rowValue}>{value}</Text> : right}
      {onPress && !right ? (
        <Ionicons name="chevron-forward" size={18} color={theme.colors.onSurfaceVariant} />
      ) : null}
    </TouchableOpacity>
  );
};

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
};

export const SettingsScreen = ({ navigation }: Props) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();
  const { user } = useContext(AuthContext);
  const { mode, setMode } = useThemeController();
  const settings = useSettingsStore();
  const identityState = useIdentityStore();
  const owner = !user || user.isAnonymous ? 'local' : user.uid;
  const identity = identityState.owner === owner ? identityState.identity : defaultIdentity();
  const [identityVisible, setIdentityVisible] = useState(false);
  const profileName = user?.displayName?.trim() || user?.email?.split('@')[0]?.trim() || 'Sui';
  const accountMode = useIntroStore((state) => state.accountMode);
  const syncEnabled = useIntroStore((state) => state.syncEnabled);
  const setSyncEnabled = useIntroStore((state) => state.setSyncEnabled);
  const pendingCloudMerge = useIntroStore((state) => state.pendingCloudMerge);
  const setPendingCloudMerge = useIntroStore((state) => state.setPendingCloudMerge);
  // Al salir o borrar la cuenta se va con `resetIntroAndSeeds`: la siembra es
  // parte del estado de primer ingreso, así que el próximo ingreso arranca
  // limpio y vuelve a elegir intención.
  const resetIntro = useIntroStore((state) => state.resetIntroAndSeeds);
  const home = useProductivityStore();
  const [logoutVisible, setLogoutVisible] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [accountNotice, setAccountNotice] = useState('');
  const accountActionRef = useRef(false);
  const [selection, setSelection] = useState<'theme' | 'font' | 'language' | null>(null);
  const [notificationConfirmVisible, setNotificationConfirmVisible] = useState(false);
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [notificationNotice, setNotificationNotice] = useState('');
  const passwordAccount = Boolean(
    user?.providerData.some((item) => item.providerId === 'password'),
  );
  const cloudActive = Boolean(
    accountMode === 'registered' && canSyncProductivity(user, { syncEnabled, accountMode }),
  );

  const notificationMessage = (result: NotificationEnableResult) =>
    result === 'scheduled'
      ? t('settings.notificationsEnabled')
      : result === 'blocked'
        ? t('settings.notificationsBlocked')
        : result === 'denied'
          ? t('settings.notificationsDenied')
          : t('settings.notificationsError');

  const enableNotifications = async () => {
    setNotificationBusy(true);
    const result = await scheduleNightlyReport();
    setNotificationBusy(false);
    setNotificationConfirmVisible(false);
    setNotificationNotice(notificationMessage(result));
    if (result === 'blocked') {
      Alert.alert(t('settings.notifications'), t('settings.notificationsBlocked'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('settings.openSettings'), onPress: () => void Linking.openSettings() },
      ]);
    }
  };

  // Única mención de respaldo: sólo si el respaldo está activo de verdad
  // y falló. Los demás estados de nube no se anuncian en esta pantalla.
  const showBackupError = cloudActive && home.syncStatus === 'error';
  const themeLabel =
    mode === 'system' ? t('common.system') : mode === 'dark' ? t('common.dark') : t('common.light');
  const fontLabel =
    settings.fontSize === 'small'
      ? t('common.small')
      : settings.fontSize === 'large'
        ? t('common.large')
        : t('common.medium');
  const languageLabel =
    settings.language === 'system'
      ? t('common.system')
      : settings.language === 'es'
        ? t('common.spanish')
        : t('common.english');

  const performLogout = async () => {
    if (accountActionRef.current) return;
    accountActionRef.current = true;
    setLogoutError('');
    setLogoutBusy(true);
    try {
      await signOutCurrentUser();
      useIdentityStore.getState().switchOwner(null);
      const cleanup = [
        ['accountability-notifications', () => cancelAllAccountabilityNotifications()],
        [
          'accountability-session',
          () => useAccountabilityStore.getState().handleAuthUserChanged(null),
        ],
        ['engagement-notifications', () => cancelAllEngagementNotifications()],
        ['engagement-session', () => useEngagementStore.getState().handleAuthUserChanged(null)],
        ['calendar-cache', () => clearGoogleEventsCache()],
      ] as const;
      const results = await Promise.allSettled(
        cleanup.map(([, run]) => Promise.resolve().then<unknown>(() => run())),
      );
      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          reportError(new Error(`auth/logout/${cleanup[index][0]}`));
        }
      });
      await home.clearState({ preserveStorage: true });
      resetIntro();
      setLogoutVisible(false);
      navigation.reset({ index: 0, routes: [{ name: 'Welcome' }] });
    } catch {
      setLogoutError(t('settings.logoutError'));
    } finally {
      accountActionRef.current = false;
      setLogoutBusy(false);
    }
  };

  const confirmLogout = () => {
    setLogoutError('');
    setLogoutVisible(true);
  };

  const performDelete = async () => {
    if (accountActionRef.current) return;
    accountActionRef.current = true;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      const deletionOwner = useIdentityStore.getState().owner;
      const photoUri = useIdentityStore.getState().identity.localPhotoUri;
      const current = auth.currentUser;
      const currentUid = current?.uid;
      if (current && !current.isAnonymous) {
        await deleteRegisteredAccount();
        await signOutCurrentUser();
      } else if (current) {
        await deleteAnonymousUser();
      }
      useIdentityStore.getState().reset(deletionOwner);
      await removeLocalPhoto(photoUri);
      await clearGoogleEventsCache();
      await cancelAllAccountabilityNotifications();
      await clearAccountability(currentUid ?? null);
      await clearEngagement(currentUid ?? null);
      // La memoria corta de Sui es de la persona que se va: no debe sobrevivir
      // al cierre de cuenta ni reaparecer en otra sesión del mismo teléfono.
      await clearSuiMemory();
      // El ánimo elegido es dato personal: no se queda en el teléfono.
      await clearDailyMood();
      if (currentUid) {
        await clearLocalProductivity(currentUid);
      }
      await home.clearState();
      resetIntro();
      setDeleteVisible(false);
      navigation.reset({ index: 0, routes: [{ name: 'Welcome' }] });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      setDeleteError(
        code === 'account-deletion-unavailable'
          ? t('settings.deleteUnavailable')
          : code === 'account-deletion-unauthorized'
            ? t('settings.deleteUnauthorized')
            : t('settings.deleteError'),
      );
    } finally {
      accountActionRef.current = false;
      setDeleteBusy(false);
    }
  };

  const confirmDelete = () => {
    setDeleteError('');
    setDeleteVisible(true);
  };

  const refreshVerification = async () => {
    const current = auth.currentUser;
    if (!current) return;
    try {
      await current.reload();
      if (current.emailVerified) {
        if (pendingCloudMerge) {
          setPendingCloudMerge(false);
          navigation.navigate('MergeData');
          return;
        }
        setSyncEnabled(true);
        await home.syncNow();
        setAccountNotice(t('settings.verificationActive'));
        return;
      }
      await resendVerificationEmail();
      setAccountNotice(t('settings.verificationSent'));
    } catch {
      setAccountNotice(t('auth.genericError'));
    }
  };

  const requestPasswordChange = async () => {
    if (!user?.email) return;
    try {
      await requestPasswordResetForCurrentUser();
      setAccountNotice(t('settings.passwordResetSent'));
    } catch {
      setAccountNotice(t('auth.genericError'));
    }
  };

  return (
    <>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Section title={t('settings.appearance')}>
          <SettingsRow
            icon="contrast-outline"
            label={t('settings.theme')}
            value={themeLabel}
            onPress={() => setSelection('theme')}
          />
          <SettingsRow
            icon="text-outline"
            label={t('settings.textSize')}
            value={fontLabel}
            onPress={() => setSelection('font')}
          />
          <SettingsRow
            icon="language-outline"
            label={t('settings.language')}
            description={t('settings.languageDescription')}
            value={languageLabel}
            onPress={() => setSelection('language')}
          />
        </Section>

        <Section title={t('settings.preferences')}>
          <SettingsRow
            icon="chatbubble-outline"
            label={t('settings.contextualHome')}
            description={t('settings.contextualHomeDescription')}
            right={
              <Switch
                value={settings.contextualHomeEnabled}
                onValueChange={settings.setContextualHomeEnabled}
                accessibilityLabel={t('settings.contextualHome')}
              />
            }
          />
          <SettingsRow
            icon="sparkles-outline"
            label={t('sui.settings.personality')}
            description={t('sui.settings.personalityDescription')}
            right={
              <Switch
                value={settings.suiPersonalityEnabled}
                onValueChange={settings.setSuiPersonalityEnabled}
                accessibilityLabel={t('sui.settings.personality')}
              />
            }
          />
          <SettingsRow
            icon="notifications-outline"
            label={t('settings.notifications')}
            description={t('settings.notificationsDescription')}
            right={
              <Switch
                value={settings.notificationsEnabled}
                onValueChange={(enabled) => {
                  setNotificationNotice('');
                  if (enabled) setNotificationConfirmVisible(true);
                  else void disableNightlyReport();
                }}
                accessibilityLabel={t('settings.notifications')}
              />
            }
          />
          {notificationNotice ? (
            <Text style={styles.notice} accessibilityLiveRegion="polite">
              {notificationNotice}
            </Text>
          ) : null}
          {PRODUCT_CONFIG.accountabilityEnabled ? (
            <SettingsRow
              icon="flag-outline"
              label={t('accountability.settings.title')}
              description={t('accountability.settings.enabledBody')}
              onPress={() => navigation.navigate('AccountabilitySettings')}
            />
          ) : null}
        </Section>

        {PRODUCT_CONFIG.engagementEnabled ? (
          <Section title={t('engagement.settings.title')}>
            <EngagementSettingsSection />
          </Section>
        ) : null}

        <Section title={t('settings.connections')}>
          <SettingsRow
            icon="extension-puzzle-outline"
            label={t('settings.connectionsDescription')}
            onPress={() => navigation.navigate('Connections')}
          />
        </Section>

        <Section title={t('settings.account')}>
          {accountNotice ? (
            <Text style={styles.notice} accessibilityLiveRegion="polite">
              {accountNotice}
            </Text>
          ) : null}
          {accountMode === 'local' ? (
            <SettingsRow
              icon="phone-portrait-outline"
              label={t('settings.accountLocal')}
              description={t('settings.accountLocalDescription')}
            />
          ) : null}
          {showBackupError ? (
            <SettingsRow
              icon="cloud-offline-outline"
              label={t('settings.accountError')}
              description={t('settings.accountErrorDescription')}
            />
          ) : null}
          {accountMode === 'local' ? (
            <SettingsRow
              icon="shield-checkmark-outline"
              label={t('settings.protectData')}
              description={t('settings.protectDataDescription')}
              onPress={() => navigation.navigate('Register')}
            />
          ) : null}
          {user &&
          !user.isAnonymous &&
          !user.emailVerified &&
          user.providerData.some((item) => item.providerId === 'password') ? (
            <SettingsRow
              icon="mail-unread-outline"
              label={t('settings.verifyEmail')}
              description={t('settings.verifyEmailDescription')}
              onPress={() => void refreshVerification()}
            />
          ) : null}
          {passwordAccount ? (
            <SettingsRow
              icon="key-outline"
              label={t('settings.changePassword')}
              description={t('settings.changePasswordDescription')}
              onPress={() => void requestPasswordChange()}
            />
          ) : null}
          <SettingsRow
            icon="person-circle-outline"
            label={t('settings.identity')}
            description={profileName}
            onPress={() => setIdentityVisible(true)}
            right={
              <Avatar
                name={profileName}
                source={identity.localPhotoUri || identity.photoUrl || user?.photoURL || undefined}
                accentColor={identity.accentColor}
                detail={identity.detail}
              />
            }
          />
        </Section>

        <Section title={t('settings.privacy')}>
          {accountMode === 'registered' || (user && !user.isAnonymous) ? (
            <SettingsRow
              icon="log-out-outline"
              label={t('settings.logout')}
              onPress={confirmLogout}
            />
          ) : null}
          <SettingsRow
            icon="trash-outline"
            label={t('settings.delete')}
            onPress={confirmDelete}
            destructive
          />
        </Section>
      </ScrollView>
      {identityVisible ? (
        <IdentitySheet
          key={owner}
          owner={owner}
          visible
          name={profileName}
          onClose={() => setIdentityVisible(false)}
        />
      ) : null}
      <ConfirmModal
        testID="logout-confirm"
        visible={logoutVisible}
        title={t('settings.logout')}
        message={t('settings.logoutConfirm')}
        confirmLabel={t('settings.logout')}
        cancelLabel={t('settings.cancel')}
        destructive
        busy={logoutBusy}
        error={logoutError}
        onConfirm={() => void performLogout()}
        onCancel={() => {
          setLogoutVisible(false);
          setLogoutError('');
        }}
      />
      <ConfirmModal
        testID="delete-confirm"
        visible={deleteVisible}
        title={t('settings.delete')}
        message={t('settings.deleteConfirm')}
        confirmLabel={t('settings.deleteAction')}
        cancelLabel={t('settings.cancel')}
        destructive
        busy={deleteBusy}
        error={deleteError}
        onConfirm={() => void performDelete()}
        onCancel={() => {
          setDeleteVisible(false);
          setDeleteError('');
        }}
      />
      <ConfirmModal
        visible={notificationConfirmVisible}
        title={t('settings.notificationsConfirmTitle')}
        message={t('settings.notificationsConfirmBody')}
        confirmLabel={t('settings.notificationsConfirmAction')}
        cancelLabel={t('common.cancel')}
        busy={notificationBusy}
        onConfirm={() => void enableNotifications()}
        onCancel={() => setNotificationConfirmVisible(false)}
      />
      <SelectionModal<ThemeMode>
        visible={selection === 'theme'}
        title={t('settings.theme')}
        value={mode}
        closeLabel={t('common.close')}
        options={[
          { value: 'system', label: t('common.system') },
          { value: 'light', label: t('common.light') },
          { value: 'dark', label: t('common.dark') },
        ]}
        onSelect={(value) => void setMode(value)}
        onClose={() => setSelection(null)}
      />
      <SelectionModal<FontSize>
        visible={selection === 'font'}
        title={t('settings.textSize')}
        value={settings.fontSize}
        closeLabel={t('common.close')}
        options={[
          { value: 'small', label: t('common.small') },
          { value: 'medium', label: t('common.medium') },
          { value: 'large', label: t('common.large') },
        ]}
        onSelect={settings.setFontSize}
        onClose={() => setSelection(null)}
      />
      <SelectionModal<LanguagePreference>
        visible={selection === 'language'}
        title={t('settings.language')}
        value={settings.language}
        closeLabel={t('common.close')}
        options={[
          { value: 'system', label: t('common.system') },
          { value: 'es', label: t('common.spanish') },
          { value: 'en', label: t('common.english') },
        ]}
        onSelect={settings.setLanguage}
        onClose={() => setSelection(null)}
      />
    </>
  );
};

const createStyles = ({ colors, radius, type }: AppTheme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { paddingBottom: SCREEN_CONTENT_BOTTOM_PADDING, alignItems: 'center' },
    section: {
      width: '100%',
      maxWidth: SCREEN_MAX_CONTENT_WIDTH,
      paddingHorizontal: SPACING.lg,
      marginTop: SPACING.lg,
    },
    sectionTitle: {
      ...type.labelMd,
      color: colors.primary,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      marginBottom: SPACING.xs,
    },
    card: {
      backgroundColor: colors.surfaceContainer,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      overflow: 'hidden',
    },
    row: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.outlineVariant,
    },
    rowIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: SPACING.md,
    },
    rowCopy: { flex: 1 },
    rowLabel: { ...type.titleMd, color: colors.onSurface },
    rowDescription: { ...type.bodySm, color: colors.onSurfaceVariant, marginTop: 1 },
    rowValue: {
      ...type.labelMd,
      color: colors.onSurfaceVariant,
      marginHorizontal: SPACING.sm,
      textTransform: 'capitalize',
    },
    notice: {
      ...type.bodySm,
      color: colors.onSurfaceVariant,
      paddingHorizontal: SPACING.md,
      paddingBottom: SPACING.sm,
    },
  });
