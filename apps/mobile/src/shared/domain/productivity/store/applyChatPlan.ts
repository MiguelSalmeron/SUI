import { auth } from '@/shared/infrastructure/firebase/firebase';
import { useIntroStore } from '@/shared/account/useIntroStore';
import { persistLocalProductivity } from '../persistence/productivityRepository';
import { planChatGoal, type ApplyChatPlanInput, type ChatPlanResult } from '../model/chatPlan';
import { toProductivityData } from './productivityMappers';
import { canSyncProductivity } from '../sync/syncAccess';
import { productivityRuntime, runProductivityWrite } from './productivityRuntime';
import { useProductivityStore } from './useProductivityStore';

export const applyChatPlan = (input: ApplyChatPlanInput): Promise<ChatPlanResult> =>
  runProductivityWrite(async () => {
    const ownsState = () =>
      (auth.currentUser?.uid ?? null) === input.owner &&
      productivityRuntime.loadedForUid === input.owner &&
      useProductivityStore.getState().stateLoaded;
    if (!ownsState()) throw new Error('owner-changed');
    const state = useProductivityStore.getState();
    const { goal, result } = planChatGoal(state.goals, input);
    const previous = state.goals.find((item) => item.id === goal.id);
    useProductivityStore.setState({
      goals: previous
        ? state.goals.map((item) => (item.id === goal.id ? goal : item))
        : [goal, ...state.goals],
    });
    try {
      const envelope = await persistLocalProductivity(
        toProductivityData(useProductivityStore.getState()),
        input.owner,
      );
      if (!ownsState()) throw new Error('owner-changed');
      const saved = useProductivityStore.getState().goals.find((item) => item.id === goal.id);
      if (
        !saved ||
        saved.completed ||
        result.milestoneIds.some((id) => !saved.milestones.some((step) => step.id === id))
      )
        throw new Error('destination-changed');
      const canSync = canSyncProductivity(auth.currentUser, useIntroStore.getState());
      useProductivityStore.setState({
        syncStatus: canSync && envelope.outbox.length ? 'pending' : 'local',
      });
      if (canSync) void useProductivityStore.getState().syncNow();
      return result;
    } catch (error) {
      if (ownsState()) {
        useProductivityStore.setState((latest) => ({
          goals: latest.goals.flatMap((item) => {
            if (item.id !== goal.id || goal === previous) return [item];
            if (!previous && item === goal) return [];
            if (item === goal && previous) return [previous];
            const addedIds = new Set(
              result.milestoneIds.filter(
                (id) => !previous?.milestones.some((step) => step.id === id),
              ),
            );
            const milestones = item.milestones.filter((step) => !addedIds.has(step.id));
            return [
              {
                ...item,
                milestones,
                progress: milestones.length
                  ? Math.round(
                      (milestones.filter((step) => step.completed).length / milestones.length) *
                        100,
                    )
                  : 0,
              },
            ];
          }),
          syncStatus: 'error',
        }));
      }
      throw error;
    }
  });
