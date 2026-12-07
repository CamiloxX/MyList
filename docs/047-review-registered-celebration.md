# 047 — Pop-up animado con el zorro al registrar una review/visualización

**Fecha:** 2026-12-06

## Qué se hizo

1. **Overlay animado de celebración (`src/features/library/components/review-celebration-overlay.tsx`, `src/app/globals.css`)**:
   - Al guardar una visualización con estrellas, plataforma y notas en `WatchEntryForm`, aparece un modal animado sobre la pantalla protagonizado por el logo completo del zorro sonriente (`<BrandLogo />`).
   - Incluye estallido de partículas radiales con la paleta oficial (`#FD5765`, `#FDE395`, `#A855F7`, `#FEF7E4`), título **«¡Tu review ha quedado registrada!»**, subtítulo con el nombre del título visto, estrellas doradas animadas en cascada (soportando medias estrellas), badge de plataforma y extracto de tus notas.
   - Se cierra automáticamente en 3,8 s con barra de progreso inferior, o al instante tocando el botón **«¡Genial!»**, el fondo o la tecla `Escape` (respetando `prefers-reduced-motion`).

2. **Proveedor global y secuencia ordenada (`src/features/library/components/review-celebration-provider.tsx`, `src/app/[locale]/(app)/layout.tsx`)**:
   - `ReviewCelebrationProvider` vive dentro de `AppLayout` (junto a `BadgeCelebrationProvider`), por lo que la animación sobrevive aunque se cierre el drawer de registro (`WatchEntryTrigger`) y encadena cualquier medalla nueva desbloqueada justo después de cerrarse el pop-up de review, sin solaparse.

3. **Integración, autocierre del cajón e i18n (`watch-entry-form.tsx`, `watch-entry-trigger.tsx`, `library/[id]/page.tsx`, `desktop-series-detail.tsx`, `es.json`, `en.json`, `public/sw.js`)**:
   - Propagado `mediaTitle={item.title}` al formulario desde las vistas móvil y escritorio de detalle.
   - Unificado `<WatchEntryTrigger />` en un único montaje por página usando CSS Grid en `library/[id]/page.tsx` para evitar que en móvil quedaran dos drawers portaled apilados al abrir desde `?log=true`.
   - Separada la actualización discreta de cierre (`onSuccess` / `setOpen(false)` antes de la transición de URL) para que el cajón de calificación se cierre de inmediato al guardar, y subidos los overlays a `z-[60]`.
   - Claves bilingües añadidas en `library.watchEntry.celebration` y versión del Service Worker incrementada a `v11`.

## Por qué

- Reemplazar el toast discreto al terminar de calificar y dejar notas sobre una película, serie o anime por una confirmación memorable centrada en la mascota de **MyList**.
- Evitar que al registrar una visualización tras marcar un título como «Visto» (`?log=true`) quedara abierto el segundo drawer duplicado debajo o se retrasara el cierre durante `revalidatePath`.

## Verificación

- `pnpm biome check` sobre todos los archivos modificados/nuevos.
- `pnpm test` (`i18n-parity.test.ts` y suite unitaria).
- `pnpm typecheck`, `pnpm lint` y `pnpm build`.
- Despliegue en Vercel (`origin/main`).
