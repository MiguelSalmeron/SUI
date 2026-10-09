/**
 * ProfileSetup — paso único tras crear cuenta: nombre y foto.
 *
 * Se entra solo desde el registro (correo o social sin fusión). La cuenta ya
 * existe: acá se pide el nombre visible y se ofrece la foto con el mismo
 * editor de Ajustes. Omitir deja todo para después sin bloquear la entrada.
 */

import { useContext, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { updateProfile } from 'firebase/auth';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/shared/navigation/types';
import { AuthContext } from '../context/AuthContext';
import { Avatar } from '@/shared/ui/Avatar';
import { SuiLoader } from '@/shared/ui/SuiLoader';
import { defaultIdentity, useIdentityStore } from '@/shared/identity/useIdentityStore';
import { syncIdentity } from '@/shared/identity/identitySync';
import {
  pickPhoto,
  removeLocalPhoto,
  removePhotoPreview,
  saveLocalPhoto,
} from '@/shared/infrastructure/profile/localPhoto';
import { SPACING, type AppTheme, useAppTheme } from '@/shared/theme/theme';
import { useI18n } from '@/shared/i18n/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'ProfileSetup'>;

const displayNameOf = (user: { displayName?: string | null; email?: string | null }): string =>
  user.displayName?.trim() || user.email?.split('@')[0]?.trim() || 'Sui';

export const ProfileSetupScreen = ({ navigation }: Props) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useI18n();
  const { user } = useContext(AuthContext);
  const uid = user?.uid ?? null;
  const identityState = useIdentityStore();
  const identity = identityState.owner === uid ? identityState.identity : defaultIdentity();
  const [name, setName] = useState(() => displayNameOf(user ?? {}));
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // La foto y el color elegidos sin cuenta se conservan al registrarse.
  // Las referencias remotas no cruzan de cuenta: solo viaja lo local.
  useEffect(() => {
    if (!uid) return;
    const state = useIdentityStore.getState();
    if (state.owner === uid) return;
    const local = state.identities['local'];
    const current = state.identities[uid];
    state.switchOwner(uid);
    if (local && !current) {
      const worthKeeping = Boolean(
        local.localPhotoUri || local.detail || local.accentColor !== 'blue' || local.pending,
      );
      if (worthKeeping) {
        useIdentityStore.getState().update({
          avatarSource: local.avatarSource,
          accentColor: local.accentColor,
          detail: local.detail,
          localPhotoUri: local.localPhotoUri,
          pending: true,
          photoPending: local.photoPending,
        });
      }
    }
  }, [uid]);

  const goHome = () => navigation.reset({ index: 0, routes: [{ name: 'Home' }] });

  const changePhoto = async () => {
    setPhotoError('');
    setPhotoBusy(true);
    try {
      const picked = await pickPhoto();
      if (!picked) return;
      const uri = await saveLocalPhoto(picked);
      const oldUri = useIdentityStore.getState().identity.localPhotoUri;
      useIdentityStore.getState().setLocalPhoto(uri);
      await removeLocalPhoto(oldUri);
      removePhotoPreview(picked);
      try {
        await syncIdentity();
      } catch {
        setPhotoError(t('settings.identitySyncError'));
      }
    } catch (cause) {
      setPhotoError(
        t(
          cause instanceof Error && cause.message === 'permission-denied'
            ? 'settings.identityPermission'
            : 'settings.identityPhotoError',
        ),
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const save = async () => {
    if (!user) {
      goHome();
      return;
    }
    const trimmed = name.trim().slice(0, 40);
    setError('');
    if (!trimmed || trimmed === user.displayName) {
      goHome();
      return;
    }
    setBusy(true);
    try {
      await updateProfile(user, { displayName: trimmed });
      goHome();
    } catch {
      setBusy(false);
      setError(t('auth.profileSaveError'));
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title} accessibilityRole="header">
          {t('auth.profileTitle')}
        </Text>
        <Text style={styles.subtitle}>{t('auth.profileSubtitle')}</Text>
        <Avatar
          name={name.trim() || displayNameOf(user ?? {})}
          size="lg"
          source={identity.localPhotoUri || identity.photoUrl || user?.photoURL || undefined}
          accentColor={identity.accentColor}
          detail={identity.detail}
          style={styles.preview}
        />
        <Text style={styles.label}>{t('auth.profilePhoto')}</Text>
        <TouchableOpacity
          style={styles.secondary}
          onPress={() => void changePhoto()}
          accessibilityRole="button"
          accessibilityLabel={t('settings.identityChangePhoto')}
          accessibilityState={{ busy: photoBusy, disabled: busy || photoBusy }}
          disabled={busy || photoBusy}
        >
          <Text style={styles.secondaryText}>{t('settings.identityChangePhoto')}</Text>
        </TouchableOpacity>
        {photoError ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {photoError}
          </Text>
        ) : null}
        <Text style={styles.label}>{t('auth.profileName')}</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={(value) => {
            setName(value);
            if (error) setError('');
          }}
          autoCapitalize="words"
          autoComplete="name"
          maxLength={40}
          editable={!busy}
          placeholder={t('auth.profileNamePlaceholder')}
          placeholderTextColor={theme.colors.onSurfaceVariant}
          accessibilityLabel={t('auth.profileName')}
        />
        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <TouchableOpacity
          style={[styles.primary, busy && styles.primaryDisabled]}
          onPress={() => void save()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={t('auth.profileContinue')}
          accessibilityState={{ busy, disabled: busy }}
        >
          {busy ? (
            <SuiLoader color={theme.colors.onPrimary} />
          ) : (
            <Text style={styles.primaryText}>{t('auth.profileContinue')}</Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity onPress={goHome} disabled={busy} accessibilityRole="button">
          <Text style={[styles.link, busy && styles.linkDisabled]}>{t('auth.profileSkip')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const createStyles = ({ colors, radius, type }: AppTheme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { flexGrow: 1, padding: SPACING.lg, gap: SPACING.md, justifyContent: 'center' },
    preview: { alignSelf: 'center', width: 96, height: 96, borderRadius: 48 },
    title: { ...type.titleLg, color: colors.onSurface, textAlign: 'center' },
    subtitle: { ...type.bodyMd, color: colors.onSurfaceVariant, textAlign: 'center' },
    label: { ...type.labelLg, color: colors.onSurface },
    input: {
      ...type.bodyLg,
      minHeight: 50,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: radius.md,
      paddingHorizontal: SPACING.md,
      color: colors.onSurface,
    },
    error: { ...type.bodySm, color: colors.error },
    primary: {
      minHeight: 52,
      borderRadius: radius.full,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryDisabled: { opacity: 0.65 },
    primaryText: { ...type.titleMd, color: colors.onPrimary },
    secondary: {
      minHeight: 44,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryText: { ...type.labelLg, color: colors.onSurface },
    link: { ...type.labelLg, color: colors.primary, textAlign: 'center' },
    linkDisabled: { opacity: 0.5 },
  });
