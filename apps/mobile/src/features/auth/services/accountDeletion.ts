import { auth, getAppCheckToken } from '@/shared/infrastructure/firebase/firebase';
import { readEnv } from '@/shared/config/env';

export const deleteRegisteredAccount = async (): Promise<void> => {
  const apiBase = readEnv('EXPO_PUBLIC_CONNECTIONS_API_URL').replace(/\/$/, '');
  const user = auth.currentUser;
  if (!user || user.isAnonymous || !apiBase) throw new Error('account-deletion-unavailable');
  const [idToken, appCheckToken] = await Promise.all([user.getIdToken(), getAppCheckToken()]);
  const response = await fetch(`${apiBase}/deleteAccount`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {}),
    },
    body: JSON.stringify({}),
  });
  if (response.status === 401) throw new Error('account-deletion-unauthorized');
  if (!response.ok) throw new Error('account-deletion-failed');
};
