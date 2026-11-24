import { PlanningCalendarContext } from '@/shared/infrastructure/calendar/planningCalendar';
import { useEffect, useRef, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { GoogleCalendarContext, useGoogleCalendarController } from '../hooks/useGoogleCalendar';
import { PRODUCT_CONFIG } from '@/shared/config/product';
export function GoogleCalendarProvider({ children }: { children: ReactNode }) {
  const calendar = useGoogleCalendarController();
  const latest = useRef(calendar);
  latest.current = calendar;
  useEffect(() => {
    if (!PRODUCT_CONFIG.adaptivePlanningEnabled) return;
    const refresh = () => {
      if (AppState.currentState !== 'active' && Platform.OS !== 'web') return;
      if (Platform.OS === 'web' && typeof document !== 'undefined' && document.hidden) return;
      const current = latest.current;
      if (current.connected && current.status !== 'syncing') void current.sync();
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    const timer = setInterval(refresh, 300000);
    const visibility = () => {
      if (!document.hidden) refresh();
    };
    if (Platform.OS === 'web' && typeof document !== 'undefined')
      document.addEventListener('visibilitychange', visibility);
    return () => {
      clearInterval(timer);
      sub.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined')
        document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  return (
    <GoogleCalendarContext.Provider value={calendar}>
      <PlanningCalendarContext.Provider value={calendar}>
        {children}
      </PlanningCalendarContext.Provider>
    </GoogleCalendarContext.Provider>
  );
}
