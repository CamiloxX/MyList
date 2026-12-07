# 054 — Barras de desplazamiento de marca y carrusel de recomendados automático

**Fecha:** 2026-12-07

## Qué se implementó

1. **Barras de desplazamiento estilizadas en toda la app ([`src/app/globals.css`](file:///home/antigravity/CamiloxX/MyList/src/app/globals.css))**:
   - **Problema resuelto**: declarar `scrollbar-width: thin` de forma incondicional hacía que Chromium 121+ ignorara `::-webkit-scrollbar`, volviendo a mostrar las barras nativas del sistema operativo con flechas (`◀` `▶` / `▲` `▼`).
   - **Solución cross-browser**: `scrollbar-width: thin` y `scrollbar-color` ahora se aplican exclusivamente bajo `@supports not selector(::-webkit-scrollbar)` (Firefox), mientras que Chromium, Edge y Safari usan nuestras reglas `::-webkit-scrollbar` con:
     - `::-webkit-scrollbar-button { display: none; width: 0; height: 0; }` para eliminar por completo las flechas nativas.
     - Carril translúcido redondeado (`--scrollbar-track`) y pulgar en cápsula con gradiente de marca MyList (morado `#6A0DB6` → coral `#FD5765` en claro; coral `#FD5765` → violeta `#A855F7` en oscuro) con brillo al pasar o arrastrar.
     - Refinamiento en `.scrollbar-subtle` para raíles horizontales y barras laterales (`7 px`).

2. **Carrusel automático de recomendados + botones `‹`/`›` ([`HorizontalRail`](file:///home/antigravity/CamiloxX/MyList/src/components/horizontal-rail.tsx), [`horizontal-rail-math.ts`](file:///home/antigravity/CamiloxX/MyList/src/components/horizontal-rail-math.ts))**:
   - [**«Si te gustó esto»** (`SimilarTitlesSection`)](file:///home/antigravity/CamiloxX/MyList/src/features/similar/components/similar-titles-section.tsx): avanza automáticamente de forma suave cada `3,4 s` (`autoAdvanceMs={3400}`) haciendo bucle continuo, se pausa al pasar el cursor, tocar o enfocar, respeta la interacción manual sin competir con el usuario, y desactiva la animación si `prefers-reduced-motion: reduce` está activo.
   - [**«Reparto principal»** (`TitleCreditsSection`)](file:///home/antigravity/CamiloxX/MyList/src/features/credits/components/title-credits-section.tsx): incorpora botones circulares `‹` / `›` en la cabecera junto a la nueva barra cápsula (desplazamiento manual).
   - [**`AutoCarousel`** (`library-v2` / `Descubrir`)](file:///home/antigravity/CamiloxX/MyList/src/features/library-v2/components/auto-carousel.tsx): añadido degradado suave en los bordes izquierdo y derecho mediante máscara CSS.
   - Añadidas traducciones `carousel.scrollPrev` y `carousel.scrollNext` en [`es.json`](file:///home/antigravity/CamiloxX/MyList/src/i18n/messages/es.json) y [`en.json`](file:///home/antigravity/CamiloxX/MyList/src/i18n/messages/en.json), y Service Worker actualizado a `v24` en [`public/sw.js`](file:///home/antigravity/CamiloxX/MyList/public/sw.js).

## Pruebas añadidas

- [`tests/unit/horizontal-rail.test.ts`](file:///home/antigravity/CamiloxX/MyList/tests/unit/horizontal-rail.test.ts): pruebas unitarias de [`computeNextCarouselScrollLeft`](file:///home/antigravity/CamiloxX/MyList/src/components/horizontal-rail-math.ts) para ausencia de overflow, avance/retroceso parcial y reinicio cíclico vs detención en extremos.
