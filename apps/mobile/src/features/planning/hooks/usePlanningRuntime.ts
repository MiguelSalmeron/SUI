import { setEffectiveSchedule } from '@/shared/focus/effectiveSchedule';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import {
  isPlanningCalendarStale,
  usePlanningCalendar,
} from '@/shared/infrastructure/calendar/planningCalendar';
import {
  getSessionMinutes,
  hasActivePomodoroSession,
  usePomodoroStore,
} from '@/features/pomodoro/public';
import { reconcileAccountability } from '@/features/accountability/public';
import { PRODUCT_CONFIG } from '@/shared/config/product';
import { localDateKey, useProductivityStore } from '@/shared/domain/productivity/public';
import { recordTelemetry } from '@/shared/observability/telemetry';
import { buildAdaptivePlan, targetKey } from '../model/planner';
import {
  applyProfileSyncResponse,
  makeProfileSyncRequest,
  usePlanningStore,
} from '../store/usePlanningStore';
import { requestProfileSync } from '../services/profileApi';

const active = () =>
  Platform.OS === 'web'
    ? typeof document === 'undefined' || !document.hidden
    : AppState.currentState === 'active';
export function usePlanningRuntime(owner: string, registered: boolean, loading: boolean): void {
  const state = usePlanningStore();
  const calendar = usePlanningCalendar();
  const goals = useProductivityStore((value) => value.goals);
  const habits = useProductivityStore((value) => value.habits);
  const localLoaded = useProductivityStore((value) => value.localLoaded);
  const running = usePomodoroStore((value) => value.running);
  const focusTarget = usePomodoroStore((value) => value.focusTarget);
  const activeSession = usePomodoroStore(hasActivePomodoroSession);
  const [now, setNow] = useState(() => new Date());
  const syncHandler = useRef<(() => Promise<void>) | null>(null);
  const latest = useRef({ registered, owner });
  latest.current = { registered, owner };
  useEffect(() => {
    if (!PRODUCT_CONFIG.adaptivePlanningEnabled || loading) return;
    const current = usePlanningStore.getState();
    if (current.owner !== owner || !current.loaded) void current.switchOwner(owner);
    return () => {
      setEffectiveSchedule(null);
      void usePlanningStore.getState().switchOwner(null);
    };
  }, [owner, loading]);
  useEffect(() => {
    if (!PRODUCT_CONFIG.adaptivePlanningEnabled) return;
    const tick = () => {
      if (active()) setNow(new Date());
    };
    const sub = AppState.addEventListener('change', (value) => {
      if (value === 'active') tick();
    });
    const timer = setInterval(tick, 60000);
    const visibility = () => tick();
    if (Platform.OS === 'web' && typeof document !== 'undefined')
      document.addEventListener('visibilitychange', visibility);
    return () => {
      sub.remove();
      clearInterval(timer);
      if (Platform.OS === 'web' && typeof document !== 'undefined')
        document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  useEffect(() => {
    if (!state.profile.preferences.enabled) setEffectiveSchedule(null);
    if (
      !PRODUCT_CONFIG.adaptivePlanningEnabled ||
      state.storageError ||
      !state.loaded ||
      state.owner !== owner ||
      !localLoaded ||
      !state.profile.preferences.enabled ||
      !active()
    )
      return;
    const stale = isPlanningCalendarStale(calendar, now.getTime());
    if (stale) return;
    const timer = setTimeout(() => {
      const current = usePlanningStore.getState();
      if (current.owner !== owner || !current.loaded || !active()) return;
      const blocks = buildAdaptivePlan({
        goals,
        habits,
        events: calendar.data,
        preferences: current.profile.preferences,
        previous: current.blocks,
        checkIn: current.checkIn,
        now,
        activeTarget:
          hasActivePomodoroSession(usePomodoroStore.getState()) &&
          usePomodoroStore.getState().sessionOwner === owner
            ? usePomodoroStore.getState().focusTarget
            : null,
      });
      current.applyPlan(blocks);
      const moved = usePlanningStore.getState().changes;
      if (current.blocks !== usePlanningStore.getState().blocks && moved.length)
        recordTelemetry('planning.changed', { moved: moved.length });
      if (PRODUCT_CONFIG.accountabilityEnabled) {
        const effectiveBlocks = blocks.flatMap((block) => {
          if (!block.startAt || block.status === 'completed') return [];
          const date = new Date(block.startAt);
          const target = block.step.target;
          return [
            {
              subjectType: target.kind === 'habit' ? ('habit' as const) : ('goal' as const),
              subjectId: target.kind === 'habit' ? target.habitId : target.goalId,
              localDate: localDateKey(date),
              time: `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`,
            },
          ];
        });
        setEffectiveSchedule({
          subjects: [
            ...new Set(
              blocks.map((block) => {
                const target = block.step.target;
                return target.kind === 'habit'
                  ? `habit:${target.habitId}`
                  : `goal:${target.goalId}`;
              }),
            ),
          ],
          blocks: effectiveBlocks,
        });
        void reconcileAccountability();
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [
    state.loaded,
    state.storageError,
    state.owner,
    state.profile.preferences,
    state.checkIn,
    state.blocks,
    owner,
    localLoaded,
    goals,
    habits,
    calendar,
    now,
    running,
    focusTarget,
    activeSession,
  ]);
  useEffect(() => {
    if (
      !PRODUCT_CONFIG.adaptivePlanningEnabled ||
      !state.loaded ||
      state.owner !== owner ||
      !registered
    )
      return;
    let valid = true;
    let busy = false;
    const sync = async () => {
      if (busy || !active()) return;
      const current = usePlanningStore.getState();
      if (current.owner !== owner || !current.loaded || current.syncStatus === 'conflict') return;
      busy = true;
      const request = makeProfileSyncRequest();
      usePlanningStore.setState({ syncStatus: 'syncing' });
      try {
        const response = await requestProfileSync(request);
        if (valid) applyProfileSyncResponse(response, request, owner);
      } catch {
        if (valid && usePlanningStore.getState().owner === owner) {
          usePlanningStore.setState({ syncStatus: 'offline' });
          recordTelemetry('planning.sync', { result: 'error' });
        }
      } finally {
        busy = false;
        if (
          valid &&
          usePlanningStore.getState().owner === owner &&
          usePlanningStore.getState().mutationId !== request.mutationId &&
          usePlanningStore.getState().syncStatus !== 'conflict'
        )
          void sync();
      }
    };
    syncHandler.current = sync;
    const timer = setTimeout(() => {
      void sync();
    }, 700);
    const polling = setInterval(() => {
      void sync();
    }, 300000);
    const sub = AppState.addEventListener('change', (value) => {
      if (value === 'active') void sync();
    });
    return () => {
      valid = false;
      syncHandler.current = null;
      clearTimeout(timer);
      clearInterval(polling);
      sub.remove();
    };
  }, [owner, registered, state.loaded, state.owner]);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (usePlanningStore.getState().syncStatus === 'pending') void syncHandler.current?.();
    }, 800);
    return () => clearTimeout(timer);
  }, [state.mutationId]);
  useEffect(() => {
    if (!PRODUCT_CONFIG.adaptivePlanningEnabled) return;
    return usePomodoroStore.subscribe((next, previous) => {
      const current = usePlanningStore.getState();
      if (
        !current.loaded ||
        current.owner !== latest.current.owner ||
        !current.profile.preferences.windows.length
      )
        return;
      const started = next.running && !previous.running;
      const completed = previous.running && !next.running && next.secondsLeft === 0;
      const paused = previous.running && !next.running && next.secondsLeft > 0;
      const reset = Boolean(previous.sessionId && !next.sessionId && next.secondsLeft > 0);
      if (!started && !completed && !paused && !reset) return;
      const newSession = started && !previous.sessionId;
      if (newSession) usePomodoroStore.setState({ sessionOwner: current.owner });
      if (!newSession && (next.sessionOwner ?? previous.sessionOwner) !== current.owner) return;
      const at = new Date();
      const target = next.focusTarget ?? previous.focusTarget;
      if (!reset)
        current.addFact({
          id: `${next.sessionId ?? previous.sessionId ?? at.getTime()}:${completed ? 'completed' : paused ? `paused:${at.getTime()}` : `started:${at.getTime()}`}`,
          kind: completed ? 'completed' : paused ? 'paused' : 'started',
          occurredAt: at.toISOString(),
          localDate: localDateKey(at),
          localHour: at.getHours(),
          durationMinutes: completed
            ? getSessionMinutes(previous)
            : paused
              ? Math.max(0, (getSessionMinutes(previous) * 60 - next.secondsLeft) / 60)
              : 0,
          subjectKind: target?.kind ?? 'free',
        });
      if (!target) return;
      const key = targetKey(target);
      const candidates = current.blocks.filter(
        (block) => targetKey(block.step.target) === key && block.status !== 'completed',
      );
      const block =
        candidates.find(
          (candidate) =>
            candidate.startAt && localDateKey(new Date(candidate.startAt)) === localDateKey(at),
        ) ?? candidates[0];
      if (!block) return;
      current.setBlocks(
        current.blocks.map((item) =>
          item.id !== block.id
            ? item
            : {
                ...item,
                status: completed
                  ? 'completed'
                  : paused
                    ? 'paused'
                    : reset
                      ? 'scheduled'
                      : 'started',
                startAt: started && item.status === 'scheduled' ? at.toISOString() : item.startAt,
                endAt: started
                  ? new Date(at.getTime() + next.secondsLeft * 1000).toISOString()
                  : item.endAt,
              },
        ),
      );
      if (completed) recordTelemetry('planning.completed');
    });
  }, []);
}
