# 055 — Nueva ceremonia de desbloqueo de logros y optimización integral móvil

**Fecha:** 2026-12-07

## Qué se implementó

1. **Ceremonia de desbloqueo de logros hecha a medida ([`BadgeUnlockOverlay`](file:///home/antigravity/CamiloxX/MyList/src/features/badges/components/badge-unlock-overlay.tsx), [`BadgeCelebrationProvider`](file:///home/antigravity/CamiloxX/MyList/src/features/badges/components/badge-celebration-provider.tsx), [`BadgeCard`](file:///home/antigravity/CamiloxX/MyList/src/features/badges/components/badge-card.tsx))**:
   - Reemplazada la tarjeta genérica anterior por una **placa metálica grabada estilo consola**:
     - Medallón dodecagonal SVG con biselado metálico por nivel (`Bronce` cobre, `Plata` platino, `Oro` latón champagne), núcleo esmaltado oscuro, arcos de laurel y marcas cardinales grabadas.
     - Onda de choque fina única en el impacto inicial (`mylist-medal-shockwave`), destello especular diagonal en una sola pasada (`mylist-medal-glint`) y entrada tipográfica escalonada en `Bricolage Grotesque`.
     - Barra de tiempo de precisión en el borde inferior sincronizada con pausa al tocar o pasar el cursor, indicador de cola cuando se desbloquean varios logros (`1/2`) y vibración háptica progresiva en dispositivos compatibles (`navigator.vibrate`).
   - Botón **«Ver animación»** en cada logro ya obtenido dentro de `/badges` para poder reproducir y revisar la animación cuando quieras, junto a `flex-wrap` en la barra de filtros.

2. **Validación y optimización de la versión móvil**:
   - **Rendimiento y batería en [`Particles`](file:///home/antigravity/CamiloxX/MyList/src/components/ui/particles.tsx) y [`particles-config.ts`](file:///home/antigravity/CamiloxX/MyList/src/components/ui/particles-config.ts)**:
     - Eliminado el estado React `MousePosition` que re-renderizaba el componente con cada movimiento del puntero; ahora solo escucha `mousemove` pasivo en dispositivos con puntero fino (`(pointer: fine)`).
     - En pantallas `< 768 px` reduce partículas de `90` a `28`, limita DPR a `1.5`, renderiza un frame de cada 2 (`frameSkip: 2`), pausa `requestAnimationFrame` cuando la pestaña está oculta (`visibilitychange`) y se desactiva por completo con `prefers-reduced-motion: reduce`.
     - Eliminadas las 3 advertencias previas de `Biome` en `particles.tsx`, y actualizado [`BackgroundParticles`](file:///home/antigravity/CamiloxX/MyList/src/components/background-particles.tsx) para observar el cambio de tema claro/oscuro mediante `MutationObserver`.
   - **Safe-areas PWA y ergonomía móvil**:
     - Añadido `width: "device-width"`, `initialScale: 1` y `viewportFit: "cover"` en [`layout.tsx`](file:///home/antigravity/CamiloxX/MyList/src/app/[locale]/layout.tsx), `min-h-dvh` y padding superior seguro en [`(app)/layout.tsx`](file:///home/antigravity/CamiloxX/MyList/src/app/[locale]/(app)/layout.tsx), y `touch-action: manipulation` en [`globals.css`](file:///home/antigravity/CamiloxX/MyList/src/app/globals.css).
     - En [`BottomNav`](file:///home/antigravity/CamiloxX/MyList/src/features/shell/components/bottom-nav.tsx): añadidos los accesos **«Orden de visionado»** (`/watch-order`) y **«Año»** (`/year`) dentro del menú «Más», botones de `44 px` mínimo (`min-h-11`), `z-30` y scroll interno con `max-h-[75dvh]`.
     - En [`ChatBubble`](file:///home/antigravity/CamiloxX/MyList/src/features/chat/components/chat-bubble.tsx) y [`ChatPanel`](file:///home/antigravity/CamiloxX/MyList/src/features/chat/components/chat-panel.tsx): botón flotante más compacto en móvil (`size-12`), `h-[80dvh]` compatible con teclado virtual y padding inferior seguro.
     - En [`DesktopTitlePreview`](file:///home/antigravity/CamiloxX/MyList/src/features/library-v2/components/desktop-title-preview.tsx) y [`DesktopSeriesDetail`](file:///home/antigravity/CamiloxX/MyList/src/features/library-v2/components/desktop-series-detail.tsx): reducido el espaciado del hero en `< sm` para que título, calificaciones y botones principales aparezcan por encima del pliegue en pantallas de `390 px`.
     - Añadido `flex-wrap` a encabezados estrechos en [`month/page.tsx`](file:///home/antigravity/CamiloxX/MyList/src/app/[locale]/(app)/month/page.tsx), [`lists/page.tsx`](file:///home/antigravity/CamiloxX/MyList/src/app/[locale]/(app)/lists/page.tsx) y [`stats/page.tsx`](file:///home/antigravity/CamiloxX/MyList/src/app/[locale]/(app)/stats/page.tsx), y paralelizadas las consultas iniciales de [`settings/page.tsx`](file:///home/antigravity/CamiloxX/MyList/src/app/[locale]/(app)/settings/page.tsx) vía `Promise.all` (con `break-all` para emails largos).
   - Service Worker incrementado a `v25` en [`public/sw.js`](file:///home/antigravity/CamiloxX/MyList/public/sw.js).

## Pruebas añadidas

- [`tests/unit/mobile-and-badges.test.ts`](file:///home/antigravity/CamiloxX/MyList/tests/unit/mobile-and-badges.test.ts): pruebas para `resolveMobileParticleConfig` y `isMobileUserAgent`.
