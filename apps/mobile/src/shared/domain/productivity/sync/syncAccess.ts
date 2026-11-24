import type { User } from 'firebase/auth';

type SyncUser = Pick<User, 'isAnonymous' | 'emailVerified' | 'providerData'>;

interface SyncFlags {
  syncEnabled?: boolean;
  accountMode?: string;
}

/**
 * Decide si la cuenta puede hablar con el backend de productividad.
 *
 * El flag `syncEnabled` puede quedar viejo en almacenamiento (por ejemplo, una
 * sesión restaurada de una versión anterior). Por eso una cuenta registrada
 * también habilita el sync: el modo local sólo existe para anónimos.
 *
 * El correo/contraseña sin verificar sigue bloqueado: el backend rechaza esas
 * mutaciones y no tiene sentido intentar cada guardado.
 */
export const canSyncProductivity = (
  user: SyncUser | null | undefined,
  flags: SyncFlags = {},
): boolean => {
  if (!user || user.isAnonymous) return false;
  const passwordProvider = user.providerData.some((item) => item.providerId === 'password');
  if (passwordProvider && !user.emailVerified) return false;
  return Boolean(flags.syncEnabled || flags.accountMode === 'registered');
};
