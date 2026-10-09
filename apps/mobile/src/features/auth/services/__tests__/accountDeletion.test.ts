import { auth, getAppCheckToken } from '@/shared/infrastructure/firebase/firebase';
import { deleteRegisteredAccount } from '../accountDeletion';

jest.mock('@/shared/infrastructure/firebase/firebase', () => ({
  auth: { currentUser: null },
  getAppCheckToken: jest.fn(),
}));

const user = { isAnonymous: false, getIdToken: jest.fn(async () => 'token-prueba') };
const originalApi = process.env.EXPO_PUBLIC_CONNECTIONS_API_URL;
const setUser = (value: unknown) => {
  (auth as unknown as { currentUser: unknown }).currentUser = value;
};

describe('borrado registrado por backend', () => {
  let request: jest.SpyInstance;
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EXPO_PUBLIC_CONNECTIONS_API_URL = 'https://api.example.com/';
    setUser(user);
    jest.mocked(getAppCheckToken).mockResolvedValue('app-check-prueba');
    request = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200 } as Response);
  });
  afterEach(() => {
    request.mockRestore();
  });
  afterAll(() => {
    if (originalApi === undefined) delete process.env.EXPO_PUBLIC_CONNECTIONS_API_URL;
    else process.env.EXPO_PUBLIC_CONNECTIONS_API_URL = originalApi;
  });

  it.each(['sin sesión', 'anónimo', 'sin API'])(
    'rechaza %s sin enviar petición',
    async (condition) => {
      if (condition === 'sin sesión') setUser(null);
      if (condition === 'anónimo') setUser({ ...user, isAnonymous: true });
      if (condition === 'sin API') process.env.EXPO_PUBLIC_CONNECTIONS_API_URL = '';
      await expect(deleteRegisteredAccount()).rejects.toThrow('account-deletion-unavailable');
      expect(request).not.toHaveBeenCalled();
    },
  );

  it('usa endpoint seguro con token Firebase y App Check', async () => {
    await deleteRegisteredAccount();
    expect(request).toHaveBeenCalledWith(
      'https://api.example.com/deleteAccount',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token-prueba',
          'X-Firebase-AppCheck': 'app-check-prueba',
        },
      }),
    );
  });

  it.each([
    [401, 'account-deletion-unauthorized'],
    [500, 'account-deletion-failed'],
  ] as const)('propaga fallo HTTP %s', async (status, code) => {
    request.mockResolvedValueOnce({ ok: false, status } as Response);
    await expect(deleteRegisteredAccount()).rejects.toThrow(code);
  });
});
