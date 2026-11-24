export interface EffectiveScheduleBlock {
  subjectType: 'goal' | 'habit';
  subjectId: string;
  localDate: string;
  time: string;
}
export interface EffectiveSchedule {
  subjects: string[];
  blocks: EffectiveScheduleBlock[];
}
let current: EffectiveSchedule | null = null;
export const setEffectiveSchedule = (value: EffectiveSchedule | null): void => {
  current = value;
};
export const getEffectiveSchedule = (): EffectiveSchedule | null => current;
