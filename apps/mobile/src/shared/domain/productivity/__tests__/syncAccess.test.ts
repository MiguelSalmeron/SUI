import type { User } from 'firebase/auth';
import { canSyncProductivity } from '../sync/syncAccess';

const user = (overrides: Partial<User> = {}): User =>
  ({
    isAnonymous: false,
    emailVerified: true,
    providerData: [{ providerId: 'google.com' }],
    ...overrides,
  }) as User;

describe('canSyncProductivity', () => {
  it('habilita una cuenta registrada aunque syncEnabled haya quedado viejo', () => {
    expect(canSyncProductivity(user(), { syncEnabled: false, accountMode: 'registered' })).toBe(
      true,
    );
  });

  it('mantiene el modo local para anónimos', () => {
    expect(
      canSyncProductivity(user({ isAnonymous: true }), {
        syncEnabled: true,
        accountMode: 'local',
      }),
    ).toBe(false);
  });

  it('bloquea password sin verificar aunque syncEnabled esté activo', () => {
    expect(
      canSyncProductivity(
        user({
          emailVerified: false,
          providerData: [{ providerId: 'password' }] as unknown as User['providerData'],
        }),
        { syncEnabled: true, accountMode: 'registered' },
      ),
    ).toBe(false);
  });

  it('habilita password verificado', () => {
    expect(
      canSyncProductivity(
        user({
          emailVerified: true,
          providerData: [{ providerId: 'password' }] as unknown as User['providerData'],
        }),
        { syncEnabled: false, accountMode: 'registered' },
      ),
    ).toBe(true);
  });
});
