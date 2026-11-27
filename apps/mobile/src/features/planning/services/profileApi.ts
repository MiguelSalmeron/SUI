import {
  parseAdaptiveProfile,
  type AdaptiveProfileSyncRequest,
  type AdaptiveProfileSyncResponse,
} from '@sui/contracts';
import { auth, getAppCheckToken } from '@/shared/infrastructure/firebase/firebase';
import { readEnv } from '@/shared/config/env';
const base = readEnv('EXPO_PUBLIC_SYNC_API_URL').replace(/\/$/, '');
export async function requestProfileSync(
  request: AdaptiveProfileSyncRequest,
): Promise<AdaptiveProfileSyncResponse> {
  const user = auth.currentUser;
  if (!base || !user || user.isAnonymous) throw new Error('planning-sync-unavailable');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const [token, appCheck] = await Promise.all([user.getIdToken(), getAppCheckToken()]);
    const response = await fetch(`${base}/syncAdaptiveProfile`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(appCheck ? { 'X-Firebase-AppCheck': appCheck } : {}),
      },
      body: JSON.stringify(request),
    });
    if (!response.ok) throw new Error(`planning-sync-${response.status}`);
    const body = await response.json();
    const profile = parseAdaptiveProfile(body.profile);
    if (
      !profile ||
      !Array.isArray(body.conflicts) ||
      body.conflicts.some(
        (key: unknown) => typeof key !== 'string' || !(key in profile.preferences),
      ) ||
      typeof body.generationChanged !== 'boolean'
    )
      throw new Error('planning-invalid-response');
    return { profile, conflicts: body.conflicts, generationChanged: body.generationChanged };
  } finally {
    clearTimeout(timeout);
  }
}
