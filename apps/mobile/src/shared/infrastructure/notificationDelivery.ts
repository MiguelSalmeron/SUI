/**
 * Qué tan visible es una alerta local en Android.
 *
 * La infraestructura no decide el tono: la feature elige el nivel y este
 * módulo solo lo nombra. Tres niveles, y cada uno va a un canal distinto,
 * porque Android no deja subir la importancia de un canal ya creado.
 *
 * - informative: digest, Pomodoro, reporte nocturno, seguimiento suave.
 * - followUp: la ventana de un compromiso firme o exigente.
 * - critical: la única decisión vencida del modo exigente. No prende pantalla.
 */
export type NotificationDelivery = 'informative' | 'followUp' | 'critical';
