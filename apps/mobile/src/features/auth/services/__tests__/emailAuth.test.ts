import {
  createUserWithEmailAndPassword,
  linkWithCredential,
  sendEmailVerification,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import { auth } from '@/shared/infrastructure/firebase/firebase';
import { createOrLinkEmailAccount, signInEmailAccount } from '../emailAuth';

jest.mock('firebase/auth', () => ({
  EmailAuthProvider: { credential: jest.fn((email, password) => ({ email, password })) },
  createUserWithEmailAndPassword: jest.fn(),
  linkWithCredential: jest.fn(),
  sendEmailVerification: jest.fn(),
  sendPasswordResetEmail: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
}));
jest.mock('@/shared/infrastructure/firebase/firebase', () => ({ auth: { currentUser: null } }));

describe('acceso con correo', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (auth as unknown as { currentUser: unknown }).currentUser = null;
  });

  it.each([false, true])(
    'conserva alta exitosa aunque falle verificación; anónimo=%s',
    async (anonymous) => {
      const user = { uid: 'cuenta', isAnonymous: anonymous };
      if (anonymous) (auth as unknown as { currentUser: unknown }).currentUser = user;
      jest.mocked(createUserWithEmailAndPassword).mockResolvedValue({ user } as never);
      jest.mocked(linkWithCredential).mockResolvedValue({ user } as never);
      jest.mocked(sendEmailVerification).mockRejectedValue(new Error('sin conexión'));

      const result = await createOrLinkEmailAccount(' CORREO@example.com ', 'password');
      expect(result).toEqual({
        ok: true,
        uid: 'cuenta',
        linked: anonymous,
        verificationSent: false,
      });
      expect(anonymous ? linkWithCredential : createUserWithEmailAndPassword).toHaveBeenCalledTimes(
        1,
      );
    },
  );

  it('informa envío de verificación exitoso', async () => {
    jest
      .mocked(createUserWithEmailAndPassword)
      .mockResolvedValue({ user: { uid: 'cuenta' } } as never);
    jest.mocked(sendEmailVerification).mockResolvedValue(undefined);
    await expect(createOrLinkEmailAccount('correo@example.com', 'password')).resolves.toMatchObject(
      { ok: true, verificationSent: true },
    );
  });

  it('conserva linked aunque Firebase cambie isAnonymous durante vínculo', async () => {
    const user = { uid: 'invitado', isAnonymous: true };
    (auth as unknown as { currentUser: unknown }).currentUser = user;
    jest.mocked(linkWithCredential).mockImplementationOnce(async () => {
      user.isAnonymous = false;
      return { user } as never;
    });
    await expect(createOrLinkEmailAccount('correo@example.com', 'password')).resolves.toMatchObject(
      { ok: true, linked: true },
    );
  });

  it('no envía verificación cuando falla creación', async () => {
    jest
      .mocked(createUserWithEmailAndPassword)
      .mockRejectedValue({ code: 'auth/email-already-in-use' });
    await expect(createOrLinkEmailAccount('correo@example.com', 'password')).resolves.toEqual({
      ok: false,
      error: 'auth/email-already-in-use',
    });
    expect(sendEmailVerification).not.toHaveBeenCalled();
  });

  it.each([
    'auth/operation-not-allowed',
    'auth/user-disabled',
    'auth/unauthorized-domain',
    'auth/network-request-failed',
    'auth/too-many-requests',
  ])('conserva código útil %s', async (code) => {
    jest.mocked(signInWithEmailAndPassword).mockRejectedValue({ code });
    await expect(signInEmailAccount('correo@example.com', 'password')).resolves.toEqual({
      ok: false,
      error: code,
    });
  });

  it.each(['auth/user-not-found', 'auth/wrong-password'])(
    'normaliza %s sin revelar existencia de correo',
    async (code) => {
      jest.mocked(signInWithEmailAndPassword).mockRejectedValue({ code });
      await expect(signInEmailAccount('correo@example.com', 'password')).resolves.toEqual({
        ok: false,
        error: 'auth/invalid-credential',
      });
    },
  );
});
