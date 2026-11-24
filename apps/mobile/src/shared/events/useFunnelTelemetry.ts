import { useEffect } from 'react';
import { useIntroStore } from '@/shared/account/useIntroStore';
import { recordTelemetry } from '@/shared/observability/telemetry';

/**
 * Embudo mínimo de retención, sin PII.
 *
 * Se ejecuta una sola vez por arranque, después de que el onboarding terminó
 * de rehidratar (antes de eso `firstOpenedDate` todavía no es confiable). El
 * store decide si toca emitir; acá sólo se manda el número de días, nunca la
 * fecha ni datos de la cuenta.
 *
 * D1 significa "abrió la app en un día calendario posterior al primero". Los
 * usuarios que ya existían cuando se agregó la métrica arrancan su conteo en
 * la primera apertura posterior a la actualización; es un proxy honesto y no
 * se inventa una fecha de instalación que no tenemos.
 */
export const useFunnelTelemetry = (): void => {
  const hydrated = useIntroStore((state) => state.hydrated);

  useEffect(() => {
    if (!hydrated) return;
    const result = useIntroStore.getState().registerAppOpen();
    if (result.emitted) {
      recordTelemetry('funnel.d1_retained', { daysSinceInstall: result.daysSinceInstall });
    }
  }, [hydrated]);
};
