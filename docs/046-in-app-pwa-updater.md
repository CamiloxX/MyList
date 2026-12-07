# 046 — Actualizador in-app de PWA, aviso automático y busting de caché de íconos

**Fecha:** 2026-12-06

## Qué se hizo

1. **Tarjeta «Aplicación y actualizaciones» en Ajustes (`src/features/settings/components/app-update-card.tsx`, `src/app/[locale]/(app)/settings/page.tsx`)**:
   - Muestra si la app se está ejecutando instalada como PWA (`standalone`) o desde el navegador y la versión activa de caché del Service Worker (`v9`).
   - Botón **«Actualizar app y limpiar caché»**: busca actualizaciones del Service Worker (`reg.update()` + `SKIP_WAITING` si hay uno en espera) sin desregistrar las suscripciones de Web Push, limpia todas las entradas de `CacheStorage` y recarga la app preservando la sesión.
   - Si no está instalada y el navegador emite `beforeinstallprompt`, ofrece también el botón directo **«Instalar en este dispositivo»**.

2. **Detección automática de nuevas versiones (`src/components/service-worker-register.tsx`)**:
   - Comprueba actualizaciones del Service Worker al volver a enfocar la app (`visibilitychange`, con cooldown de 5 minutos).
   - Al activarse una nueva versión (`controllerchange`, omitiendo la primera instalación y la recarga disparada manualmente desde Ajustes), muestra un toast interactivo con acción **«Actualizar»** para recargar en un toque.

3. **Service Worker y Manifiesto (`public/sw.js`, `src/app/manifest.ts`, `src/i18n/messages/{es,en}.json`)**:
   - `public/sw.js` sube a `VERSION = "v9"` y agrega soporte de mensajes `SKIP_WAITING` y `GET_VERSION` vía `MessageChannel`.
   - `src/app/manifest.ts` añade `?v=9` a las URLs de los íconos para invalidar la caché HTTP previa y facilitar que Android WebAPK actualice el ícono externo de pantalla de inicio.

## Por qué

- Permitir al usuario forzar la descarga de la última versión y limpiar caché desde dentro de la app instalada sin perder su sesión ni sus notificaciones push.
- Aclarar de forma transparente la diferencia entre actualizar la app interna (inmediato con el botón) y el refresco del ícono del sistema en Android/iOS.

## Verificación

- `pnpm biome check` sobre todos los archivos modificados/nuevos.
- `pnpm test` (`i18n-parity.test.ts` y resto de la suite unitaria).
- `pnpm typecheck`, `pnpm lint` y `pnpm build`.
- Despliegue en Vercel (`origin/main`).
