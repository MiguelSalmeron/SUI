# Documentación de Sui

Auditada contra código y configuración: 28 de agosto de 2026.

## Fuentes canónicas

- [PRD](product/PRD.md): visión, alcance, requisitos y criterios de release.
- [Sistema de diseño](product/DESIGN_SYSTEM.md): UX, UI, marca, componentes y
  patrones vigentes.
- [Arquitectura](explanation/architecture.md): límites técnicos y flujos.
- [Roadmap](roadmap.md): estado y próximos gates.
- [Plan de Accountability](product/ACCOUNTABILITY_PLAN.md): seguimiento personalizado, arquitectura, fases y criterios.
- [Entregables del Hackathon](product/HACKATHON_ENTREGABLES.md): criterios de
  evaluación externa por sprint, categoría Startup.

Si documento contradice estas fuentes, PRD define producto; sistema de diseño
define interfaz; ADR más reciente define decisión técnica.

## Empezar

- [Primeros pasos](tutorials/getting-started.md)
- [Guía del desarrollador](reference/developer-guide.md)
- [API, persistencia y tema](reference/api-and-theme.md)

## Operación

- [Completar configuración cloud](how-to/complete-cloud-configuration.md)
- [Desplegar proxy de Chat](how-to/deploy-chat-proxy.md)
- [Preparar lanzamiento](how-to/production-rollout.md)
- [Habilitar App Check nativo](how-to/habilitar-app-check-nativo.md)
- [Publicar el APK](how-to/publicar-apk.md): descarga automática desde
  `/app/descargas/apk` en cada deploy.

## Seguridad y comportamiento

- [Seguridad](explanation/seguridad.md): secretos, rules, App Check, CORS y cabeceras.
- [Triagear hallazgos de secretos](how-to/triage-de-secretos.md)
- [Chat](explanation/chatbot.md)
- [Personalidad de Sui](product/PERSONALIDAD_SUI.md): expresión y reacciones de
  la mascota, con las poses y guardas de marca.
- [Privacidad y crisis](explanation/privacy-and-crisis.md)
- [Ejemplo crisis config NI-ES](reference/examples/crisis-config.json)

## Decisiones

- [ADR-0001: arquitectura por feature](decisions/0001-feature-oriented-architecture.md)
- [ADR-0002: React Navigation](decisions/0002-keep-react-navigation.md)
- [ADR-0003: umbral monorepo](decisions/0003-monorepo-threshold.md)
- [ADR-0004: cuenta local y auth opcional](decisions/0004-local-account-and-auth.md)
- [ADR-0005: local-first versionado](decisions/0005-versioned-local-first-sync.md)
- [ADR-0006: conexiones aisladas](decisions/0006-external-connections.md)
- [ADR-0007: FTUX y estabilidad de sistema](decisions/0007-onboarding-ftux-and-system-remediation.md)
- [ADR-0008: seguimiento personalizado de objetivos](decisions/0008-accountability-follow-up.md)
- [ADR-0009: configuración no versionada y secretos](decisions/0009-config-no-versionada-y-secretos.md)

Material descartado no se conserva en árbol activo. Git mantiene historial.
