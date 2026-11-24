import { isChatPlanDate, parseChatPlan, type ChatPlanProposal } from '@sui/contracts';
import type { Goal } from '@/shared/types/models';
import { localDateKey } from './homeStorage';

export type ChatPlanDestination =
  { kind: 'new'; deadline: string } | { kind: 'existing'; goalId: string };

export interface ApplyChatPlanInput {
  proposal: ChatPlanProposal;
  destination: ChatPlanDestination;
  operationId: string;
  owner: string | null;
}

export interface ChatPlanResult {
  goalId: string;
  milestoneIds: string[];
  title: string;
  firstStepMinutes: number;
}

export const planChatGoal = (
  goals: Goal[],
  input: ApplyChatPlanInput,
): { goal: Goal; result: ChatPlanResult } => {
  const proposal = parseChatPlan(input.proposal, 1);
  if (!proposal || !/^[a-zA-Z0-9_-]{1,80}$/.test(input.operationId))
    throw new Error('invalid-plan');
  const prefix = `chat:${input.operationId}:`;
  const existingOperation = goals.find((goal) =>
    goal.milestones.some((step) => step.id.startsWith(prefix)),
  );
  const goalId = input.destination.kind === 'new' ? `${prefix}goal` : input.destination.goalId;
  if (existingOperation && existingOperation.id !== goalId)
    throw new Error('operation-destination');
  const current = goals.find((goal) => goal.id === goalId);
  if ((input.destination.kind === 'existing' && !current) || current?.completed)
    throw new Error('invalid-destination');
  const alreadySaved = current?.milestones.filter((step) => step.id.startsWith(prefix));
  if (alreadySaved?.length) {
    return {
      goal: current!,
      result: {
        goalId,
        title: current!.title,
        milestoneIds: alreadySaved.map((step) => step.id),
        firstStepMinutes: alreadySaved[0].estimatedMinutes ?? 25,
      },
    };
  }
  if (
    input.destination.kind === 'new' &&
    (!isChatPlanDate(input.destination.deadline) || input.destination.deadline < localDateKey())
  )
    throw new Error('invalid-date');
  const additions = proposal.milestones.map((step) => ({
    ...step,
    id: `${prefix}${step.id}`,
    completed: false,
  }));
  const milestones = [...(current?.milestones ?? []), ...additions];
  if (milestones.length > 500) throw new Error('milestone-limit');
  const progress = Math.round(
    (milestones.filter((step) => step.completed).length / milestones.length) * 100,
  );
  const goal: Goal = current
    ? { ...current, milestones, progress }
    : {
        id: goalId,
        title: proposal.title,
        deadline: input.destination.kind === 'new' ? input.destination.deadline : '',
        progress,
        milestones,
        impactDays: [
          ...new Set([
            localDateKey(),
            input.destination.kind === 'new' ? input.destination.deadline : '',
          ]),
        ],
        completed: false,
        gravity: 'low',
        createdAt: localDateKey(),
        mirrorToGoogle: false,
      };
  return {
    goal,
    result: {
      goalId,
      title: goal.title,
      milestoneIds: additions.map((step) => step.id),
      firstStepMinutes: additions[0].estimatedMinutes,
    },
  };
};
