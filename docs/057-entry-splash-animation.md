# 057 — Animación de entrada y sonido de inicio (PWA móvil y PC)

**Fecha:** 2026-12-08

## Motivación

Cuando un usuario abre MyList desde una pestaña nueva en PC o inicia la PWA instalada en su móvil, la aplicación cargaba directamente el contenido sin una transición de bienvenida ni continuidad visual desde el splash nativo del sistema operativo.

## Qué se implementó

- **Activos de audio de inicio (`public/sounds/`)**:
  - Incorporados `public/sounds/mylist-intro.mp3` y `public/sounds/mylist-intro.wav` (respaldo automático) sin dependencias externas adicionales ni modificaciones sobre `public/logo-mylist-full.png`.
- **Utilidad de audio ([`sounds.ts`](file:///home/antigravity/CamiloxX/MyList/src/components/motion/sounds.ts))**:
  - Precarga del sonido de entrada, soporte para silencio y volumen persistidos en `localStorage` (`mylist:sound-muted`, `mylist:sound-volume`), acotado de volumen con [`clampSoundVolume`](file:///home/antigravity/CamiloxX/MyList/src/components/motion/sounds.ts#L12-L15) y captura silenciosa de errores si el navegador bloquea la reproducción automática en carga fría.
- **Splash de entrada sin parpadeos ([`mylist-intro-splash.tsx`](file:///home/antigravity/CamiloxX/MyList/src/components/motion/mylist-intro-splash.tsx) y [`mylist-intro-splash.css`](file:///home/antigravity/CamiloxX/MyList/src/components/motion/mylist-intro-splash.css))**:
  - Overlay fijo a pantalla completa (`100dvh` + `env(safe-area-inset-*)`) que se renderiza opaco desde el frame 0 del HTML SSR evitando que la pantalla subyacente parpadee antes de hidratar.
  - Paridad visual para modo oscuro (`#14061b`) y claro (`#fdfbf7`), incluyendo detección automática de `@media (prefers-color-scheme: light)` cuando el tema del sistema aún no tiene clase explícita en `<html>`.
  - Sincronización con `img.decode()` sobre `/logo-mylist-full.png` (tope de `180 ms`) para disparar la secuencia de apertura, rebote del logo, anillo concéntrico, brillo satinado recortado por canal alfa y subtítulo traducido vía `next-intl` (`app.splash.*` en [`es.json`](file:///home/antigravity/CamiloxX/MyList/src/i18n/messages/es.json) y [`en.json`](file:///home/antigravity/CamiloxX/MyList/src/i18n/messages/en.json)).
  - Control de sesión única (`mylist:intro-shown` en `sessionStorage`) combinado con script síncrono previo al primer pintado en [`LocaleLayout`](file:///home/antigravity/CamiloxX/MyList/src/app/%5Blocale%5D/layout.tsx) y regla `html[data-mylist-splash="skip"]`, evitando repeticiones al navegar internamente o recargar dentro de la misma sesión.
  - Respeta `prefers-reduced-motion: reduce` acortando la espera mediante [`computeEffectiveSplashHoldMs`](file:///home/antigravity/CamiloxX/MyList/src/components/motion/mylist-intro-splash.tsx#L9-L11) y es compatible con React 19 Strict Mode.
- **Handoff PWA y caché**:
  - Actualizados `background_color` y `theme_color` a `#14061b` en [`manifest.ts`](file:///home/antigravity/CamiloxX/MyList/src/app/manifest.ts) para evitar pantallazos en el arranque `standalone` en Android/iOS.
  - Añadido `<link rel="preload" as="image" href="/logo-mylist-full.png" fetchPriority="high" />` en [`LocaleLayout`](file:///home/antigravity/CamiloxX/MyList/src/app/%5Blocale%5D/layout.tsx).
  - Versión del Service Worker incrementada a `v27` en [`public/sw.js`](file:///home/antigravity/CamiloxX/MyList/public/sw.js).

## Pruebas

- Añadidas pruebas unitarias en [`tests/unit/intro-splash.test.ts`](file:///home/antigravity/CamiloxX/MyList/tests/unit/intro-splash.test.ts) para `clampSoundVolume`, helpers de almacenamiento de audio, duración efectiva bajo `prefers-reduced-motion` y generación segura del script previo al pintado.
