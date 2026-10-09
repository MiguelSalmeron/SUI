import {
  browserPopupRedirectResolver,
  linkWithPopup,
  signInWithPopup,
  signInWithCredential,
} from 'firebase/auth';
import { auth } from '@/shared/infrastructure/firebase/firebase';
import { signInWithGooglePopup } from '../googleAuth';

jest.mock('firebase/auth', () => ({
  GoogleAuthProvider: Object.assign(
    jest.fn(() => ({ setCustomParameters: jest.fn() })),
    {
      credentialFromError: jest.fn(() => ({ idToken: 'token-prueba' })),
    },
  ),
  browserPopupRedirectResolver: {},
  linkWithPopup: jest.fn(),
  signInWithPopup: jest.fn(),
  signInWithCredential: jest.fn(),
  linkWithCredential: jest.fn(),
}));
jest.mock('@/shared/infrastructure/firebase/firebase', () => ({ auth: { currentUser: null } }));
const setUser = (value: unknown) => {
  (auth as unknown as { currentUser: unknown }).currentUser = value;
};

describe('Google web mediante Firebase', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setUser(null);
  });

  it('abre proveedor Firebase con resolver web explícito', async () => {
    jest.mocked(signInWithPopup).mockResolvedValueOnce({ user: { uid: 'cuenta' } } as never);
    await expect(signInWithGooglePopup()).resolves.toEqual({
      ok: true,
      uid: 'cuenta',
      linked: false,
    });
    expect(signInWithPopup).toHaveBeenCalledWith(
      auth,
      expect.anything(),
      browserPopupRedirectResolver,
    );
  });

  it('vincula invitado y conserva UID', async () => {
    const guest = { uid: 'invitado', isAnonymous: true };
    setUser(guest);
    jest
      .mocked(linkWithPopup)
      .mockResolvedValueOnce({ user: { uid: 'invitado', isAnonymous: false } } as never);
    await expect(signInWithGooglePopup()).resolves.toEqual({
      ok: true,
      uid: 'invitado',
      linked: true,
    });
    expect(linkWithPopup).toHaveBeenCalledWith(
      guest,
      expect.anything(),
      browserPopupRedirectResolver,
    );
    expect(signInWithPopup).not.toHaveBeenCalled();
  });

  it('colisión entra a cuenta existente y conserva UID previo para migración', async () => {
    setUser({ uid: 'invitado', isAnonymous: true });
    jest.mocked(linkWithPopup).mockRejectedValueOnce({ code: 'auth/credential-already-in-use' });
    jest.mocked(signInWithCredential).mockResolvedValueOnce({ user: { uid: 'cuenta' } } as never);
    await expect(signInWithGooglePopup()).resolves.toEqual({
      ok: true,
      uid: 'cuenta',
      linked: false,
      previousAnonymousUid: 'invitado',
    });
    expect(signInWithCredential).toHaveBeenCalledWith(auth, { idToken: 'token-prueba' });
  });

  it('cancelar no reemplaza sesión ni migra', async () => {
    setUser({ uid: 'invitado', isAnonymous: true });
    jest.mocked(linkWithPopup).mockRejectedValueOnce({ code: 'auth/popup-closed-by-user' });
    await expect(signInWithGooglePopup()).resolves.toMatchObject({ ok: false, cancelled: true });
    expect(signInWithCredential).not.toHaveBeenCalled();
  });

  it('error de dominio conserva código para i18n', async () => {
    jest.mocked(signInWithPopup).mockRejectedValueOnce({ code: 'auth/unauthorized-domain' });
    await expect(signInWithGooglePopup()).rejects.toMatchObject({
      code: 'auth/unauthorized-domain',
    });
  });
});
