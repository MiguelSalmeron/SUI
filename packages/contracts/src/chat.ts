const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export const CHAT_PLAN_CAPABILITY = 'goal_proposal_v1';
export const CHAT_PLAN_START = '<sui_goal_proposal>';
export const CHAT_PLAN_END = '</sui_goal_proposal>';
export const CHAT_PLAN_TITLE_LIMIT = 240;

export interface ChatPlanStep {
  id: string;
  title: string;
  estimatedMinutes: number;
}

export interface ChatPlanProposal {
  title: string;
  milestones: ChatPlanStep[];
  deadline?: string;
}

export const isChatPlanDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const isEstimatedMinutes = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 180;

const title = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= CHAT_PLAN_TITLE_LIMIT;

export const parseChatPlan = (value: unknown, minimumSteps = 3): ChatPlanProposal | null => {
  if (
    !isRecord(value) ||
    !title(value.title) ||
    !Array.isArray(value.milestones) ||
    value.milestones.length < minimumSteps ||
    value.milestones.length > 5 ||
    (value.deadline !== undefined && !isChatPlanDate(value.deadline))
  )
    return null;
  const milestones: ChatPlanStep[] = [];
  for (const step of value.milestones) {
    if (
      !isRecord(step) ||
      typeof step.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(step.id) ||
      !title(step.title) ||
      !isEstimatedMinutes(step.estimatedMinutes) ||
      milestones.some((item) => item.id === step.id)
    )
      return null;
    milestones.push({
      id: step.id,
      title: step.title.trim(),
      estimatedMinutes: step.estimatedMinutes,
    });
  }
  return {
    title: value.title.trim(),
    milestones,
    ...(value.deadline ? { deadline: value.deadline as string } : {}),
  };
};
