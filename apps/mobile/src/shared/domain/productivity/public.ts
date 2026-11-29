/** Re-exporta la API pura (dominio sin I/O) para compatibilidad. */
export * from './pure';
export { recognizeFirstSave, useCelebrationStore } from './store/useCelebrationStore';
export { useProductivityStore, type ProductivityState } from './store/useProductivityStore';
export { STARTER_KITS } from './model/starterKits';
export type { StarterGoal, StarterHabit, StarterKit } from './model/starterKits';
export {
  clearLocalProductivity,
  hasLocalProductivityData,
  hasMeaningfulProductivityData,
  migrateLocalGuestToUser,
} from './persistence/productivityRepository';

export { applyChatPlan } from './store/applyChatPlan';
export { canSyncProductivity } from './sync/syncAccess';
export type { ApplyChatPlanInput, ChatPlanDestination, ChatPlanResult } from './model/chatPlan';
