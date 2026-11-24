import {
  emptyAdaptiveProfile,
  parsePlanningPreferences,
  retainLearningFacts,
  type AdaptiveProfile,
  type AdaptiveProfileSyncRequest,
  type AdaptiveProfileSyncResponse,
  type PlanningPreferences,
} from '@sui/contracts';

export function mergeAdaptiveProfile(
  stored: AdaptiveProfile | null,
  request: AdaptiveProfileSyncRequest,
  now = Date.now(),
): AdaptiveProfileSyncResponse {
  const source = stored ?? emptyAdaptiveProfile();
  const profile: AdaptiveProfile = {
    ...source,
    preferences: { ...source.preferences },
    facts: [...source.facts],
    receipts: [...source.receipts],
  };
  const result = (
    conflicts: (keyof PlanningPreferences)[] = [],
    generationChanged = false,
  ): AdaptiveProfileSyncResponse => ({ profile, conflicts, generationChanged });
  if (profile.receipts.includes(request.mutationId))
    return result([], request.generation !== profile.generation);
  if (request.generation !== profile.generation) return result([], true);
  profile.facts = retainLearningFacts(profile.facts, now);
  const keys = Object.keys(request.patch) as (keyof PlanningPreferences)[];
  const conflicts = keys.filter(
    (key) =>
      request.baseRevision !== profile.revision &&
      JSON.stringify(request.basePreferences[key]) !== JSON.stringify(profile.preferences[key]) &&
      JSON.stringify(request.patch[key]) !== JSON.stringify(profile.preferences[key]),
  );
  if (conflicts.length) return result(conflicts);
  const preferences = parsePlanningPreferences({ ...profile.preferences, ...request.patch });
  if (!preferences) return result(keys);
  profile.preferences = preferences;
  if (request.reset) {
    profile.generation += 1;
    profile.facts = [];
    profile.preferences.rejectedUntil = {};
  } else if (profile.preferences.learningEnabled) {
    profile.facts = retainLearningFacts([...profile.facts, ...request.facts], now);
  }
  if (keys.length || request.facts.length || request.reset) {
    profile.revision += 1;
    profile.receipts = [...profile.receipts, request.mutationId].slice(-100);
  }
  return result();
}
