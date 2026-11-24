import { runStorageTask } from '@/shared/infrastructure/storage/storageTasks';

export const runProductivityWrite = <T>(task: () => Promise<T>): Promise<T> =>
  runStorageTask(['sui-productivity-state-write'], task);
