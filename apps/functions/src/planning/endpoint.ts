import { Timestamp } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { parseAdaptiveProfile, parseAdaptiveProfileSyncRequest } from '@sui/contracts';
import { authenticateBearer } from '../chat/auth';
import { firestore } from '../chat/firebase';
import { setCorsHeaders } from '../http/cors';
import { verifyAppCheckHeader } from '../http/appCheck';
import { evaluateWindow } from '../chat/rateLimitWindow';
import { mergeAdaptiveProfile } from './profileSync';

export const syncAdaptiveProfile = onRequest({ cors: false }, async (request, response) => {
  if (!setCorsHeaders(request, response)) {
    response.status(403).json({ error: 'Origin not allowed' });
    return;
  }
  if (request.method === 'OPTIONS') {
    response.status(204).send('');
    return;
  }
  if (request.method !== 'POST') {
    response.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (
    !(await verifyAppCheckHeader(
      typeof request.headers['x-firebase-appcheck'] === 'string'
        ? request.headers['x-firebase-appcheck']
        : undefined,
      'syncAdaptiveProfile',
    ))
  ) {
    response.status(401).json({ error: 'Invalid App Check token' });
    return;
  }
  const auth = await authenticateBearer(request.headers.authorization);
  if (!auth.ok) {
    response.status(401).json({ error: 'Invalid authentication' });
    return;
  }
  if (
    auth.signInProvider === 'anonymous' ||
    auth.signInProvider === 'unknown' ||
    (auth.signInProvider === 'password' && !auth.emailVerified)
  ) {
    response.status(403).json({ error: 'Registered account required' });
    return;
  }
  const body = parseAdaptiveProfileSyncRequest(request.body);
  if (!body) {
    response.status(400).json({ error: 'Invalid adaptive profile' });
    return;
  }
  try {
    const ref = firestore
      .collection('users')
      .doc(auth.uid)
      .collection('adaptiveProfile')
      .doc('state');
    const result = await firestore.runTransaction(async (transaction) => {
      const doc = await transaction.get(ref);
      const stored = parseAdaptiveProfile(doc.data());
      if (doc.exists && !stored) throw new Error('Invalid stored adaptive profile');
      const rateRef = firestore.collection('rate_limits').doc(`adaptive-profile:${auth.uid}`);
      const rate = await transaction.get(rateRef);
      const window = evaluateWindow(rate.data()?.timestamps, Date.now(), 100, 300000);
      transaction.set(rateRef, {
        timestamps: window.timestamps,
        expiresAt: Timestamp.fromMillis(Date.now() + 86400000),
      });
      if (!window.allowed) return null;
      const merged = mergeAdaptiveProfile(stored, body);
      if (!merged.conflicts.length && !merged.generationChanged)
        transaction.set(ref, merged.profile);
      return merged;
    });
    if (!result) {
      response.status(429).json({ error: 'Adaptive profile rate limit exceeded' });
      return;
    }
    response.status(200).json(result);
  } catch {
    response.status(503).json({ error: 'Adaptive profile sync unavailable' });
  }
});
