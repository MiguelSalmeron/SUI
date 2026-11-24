import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { updateProfile } from 'firebase/auth';
import { ProfileSetupScreen } from '../ProfileSetupScreen';
import { AuthContext } from '../../context/AuthContext';
import { defaultIdentity, useIdentityStore } from '@/shared/identity/useIdentityStore';
import { syncIdentity } from '@/shared/identity/identitySync';
import {
  saveLocalPhoto,
  pickPhoto,
  removeLocalPhoto,
  removePhotoPreview,
} from '@/shared/infrastructure/profile/localPhoto';

const navigation = { reset: jest.fn() };

jest.mock('firebase/auth', () => ({
  updateProfile: jest.fn(),
  onAuthStateChanged: jest.fn(),
}));
jest.mock('@/shared/infrastructure/firebase/firebase', () => ({
  auth: { currentUser: null },
  getAppCheckToken: jest.fn(async () => ''),
}));
jest.mock('@/shared/identity/identitySync', () => ({
  syncIdentity: jest.fn(async () => undefined),
}));
jest.mock('@/shared/infrastructure/profile/localPhoto', () => ({
  pickPhoto: jest.fn(),
  saveLocalPhoto: jest.fn(async () => 'file:///saved.webp'),
  removeLocalPhoto: jest.fn(async () => undefined),
  removePhotoPreview: jest.fn(),
  resolveLocalPhoto: async (uri?: string) => uri,
}));
jest.mock('@/shared/ui/SuiLoader', () => ({ SuiLoader: () => null }));

const user = {
  uid: 'u1',
  displayName: 'Gonza',
  email: 'gonza@example.com',
  photoURL: null,
  isAnonymous: false,
};

const mount = () =>
  render(
    <AuthContext.Provider value={{ user: user as never, loading: false }}>
      <ProfileSetupScreen navigation={navigation as never} route={{} as never} />
    </AuthContext.Provider>,
  );

beforeEach(async () => {
  jest.clearAllMocks();
  await useIdentityStore.persist.rehydrate();
  useIdentityStore.setState({ owner: null, identity: defaultIdentity(), identities: {} });
});

test('prefill de nombre y continuar sin cambios va a Home', async () => {
  const screen = await mount();
  expect(screen.getByDisplayValue('Gonza')).toBeTruthy();
  await fireEvent.press(screen.getByText('Continuar'));
  expect(updateProfile).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Home' }] }),
  );
});

test('nombre editado se guarda recortado antes de entrar', async () => {
  const screen = await mount();
  await fireEvent.changeText(screen.getByDisplayValue('Gonza'), '  Ana  ');
  await fireEvent.press(screen.getByText('Continuar'));
  await waitFor(() => expect(updateProfile).toHaveBeenCalledWith(user, { displayName: 'Ana' }));
  expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Home' }] });
});

test('error al guardar muestra aviso y no navega', async () => {
  jest.mocked(updateProfile).mockRejectedValueOnce(new Error('auth/network-request-failed'));
  const screen = await mount();
  await fireEvent.changeText(screen.getByDisplayValue('Gonza'), 'Ana');
  await fireEvent.press(screen.getByText('Continuar'));
  await waitFor(() => expect(screen.getByText(/No se pudo guardar tu perfil/)).toBeTruthy());
  expect(navigation.reset).not.toHaveBeenCalled();
});

test('omitir entra sin guardar', async () => {
  const screen = await mount();
  await fireEvent.press(screen.getByText('Omitir por ahora'));
  expect(updateProfile).not.toHaveBeenCalled();
  expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Home' }] });
});

test('elegir foto guarda local y sincroniza identidad', async () => {
  jest.mocked(pickPhoto).mockResolvedValueOnce('file:///picked.webp');
  jest.mocked(saveLocalPhoto).mockResolvedValueOnce('file:///saved-nueva.webp');
  const screen = await mount();
  await fireEvent.press(screen.getByText('Cambiar foto'));
  // El flujo real es pickPhoto → saveLocalPhoto → setLocalPhoto → syncIdentity:
  // la foto nueva queda como fuente activa del usuario actual (u1).
  await waitFor(() =>
    expect(useIdentityStore.getState().identity).toMatchObject({
      localPhotoUri: 'file:///saved-nueva.webp',
      avatarSource: 'photo',
      pending: true,
    }),
  );
  expect(syncIdentity).toHaveBeenCalledTimes(1);
});

test('error de sincronización tras elegir foto anuncia fallo y conserva foto', async () => {
  jest.mocked(pickPhoto).mockResolvedValueOnce('file:///picked.webp');
  jest.mocked(syncIdentity).mockRejectedValueOnce(new Error('offline'));
  const screen = await mount();
  await fireEvent.press(screen.getByText('Cambiar foto'));
  await waitFor(() => expect(screen.getByText(/No se pudo sincronizar/)).toBeTruthy());
  expect(useIdentityStore.getState().identity.localPhotoUri).toBe('file:///saved.webp');
  expect(navigation.reset).not.toHaveBeenCalled();
});

test('foto local previa se conserva al registrarse', async () => {
  useIdentityStore.setState({
    owner: 'local',
    identity: defaultIdentity(),
    identities: {
      local: {
        ...defaultIdentity(),
        avatarSource: 'photo',
        localPhotoUri: 'file:///a.webp',
        pending: true,
        photoPending: true,
      },
    },
  });
  await mount();
  await waitFor(() => expect(useIdentityStore.getState().owner).toBe('u1'));
  expect(useIdentityStore.getState().identity).toMatchObject({
    localPhotoUri: 'file:///a.webp',
    avatarSource: 'photo',
    pending: true,
  });
});

test('cancelar selección no guarda ni sincroniza', async () => {
  jest.mocked(pickPhoto).mockResolvedValueOnce(null);
  const screen = await mount();
  await fireEvent.press(screen.getByText('Cambiar foto'));
  expect(saveLocalPhoto).not.toHaveBeenCalled();
  expect(syncIdentity).not.toHaveBeenCalled();
  expect(removePhotoPreview).not.toHaveBeenCalled();
  expect(useIdentityStore.getState().identity).toEqual(defaultIdentity());
});

test('fallo de copia conserva foto anterior sin borrar preview ni sincronizar', async () => {
  const previous = {
    ...defaultIdentity(),
    avatarSource: 'photo' as const,
    localPhotoUri: 'file:///previous.webp',
  };
  useIdentityStore.setState({ owner: 'u1', identity: previous, identities: { u1: previous } });
  jest.mocked(pickPhoto).mockResolvedValueOnce('file:///preview.webp');
  jest.mocked(saveLocalPhoto).mockRejectedValueOnce(new Error('disk-full'));
  const screen = await mount();
  await fireEvent.press(screen.getByText('Cambiar foto'));
  await waitFor(() => expect(screen.getByText(/No se pudo.*foto/)).toBeTruthy());
  expect(useIdentityStore.getState().identity).toEqual(previous);
  expect(removeLocalPhoto).not.toHaveBeenCalled();
  expect(removePhotoPreview).not.toHaveBeenCalled();
  expect(syncIdentity).not.toHaveBeenCalled();
});

test('identidad existente de cuenta prevalece sobre foto local', async () => {
  const current = { ...defaultIdentity(), accentColor: 'green' as const };
  useIdentityStore.setState({
    owner: 'local',
    identity: defaultIdentity(),
    identities: {
      local: { ...defaultIdentity(), localPhotoUri: 'file:///local.webp', pending: true },
      u1: current,
    },
  });
  await mount();
  expect(useIdentityStore.getState().owner).toBe('u1');
  expect(useIdentityStore.getState().identity).toEqual(current);
});
