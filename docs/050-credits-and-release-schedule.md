# 050 — Reparto, directores y estudios clicables (#2) + Agenda semanal de estrenos (#3)

**Fecha:** 2026-12-07

## Qué se hizo

1. **Reparto, dirección y estudios clicables (`src/features/credits/`, `/credits/[source]/[entityKind]/[entityId]`)**:
   - Creado el módulo `credits` con tipos, validación Zod y normalizadores puros (`normalizeTmdbMovieCredits`, `normalizeTmdbTvCredits`, `normalizeAnilistTitleCredits` y `attachLibraryMatchesToWorks`).
   - Agregado `<TitleCreditsSection />` en las 3 vistas de detalle de título (`DesktopSeriesDetail`, `DesktopTitlePreview` y la ficha móvil `library/[id]/page.tsx`) mostrando:
     - Chips clicables de **Dirección / Creación** y **Estudio / Cadena**.
     - Carrusel horizontal de **Reparto principal / Seiyuus** con foto y personaje.
   - Implementada la página `/[locale]/credits/[source]/[entityKind]/[entityId]` con bio, barra de progreso **"Has visto X de Y títulos"** cruzada contra Supabase (`media_items`) y filtros interactivos (*Todos*, *Vistos*, *En mi biblioteca*, *Por descubrir*).

2. **Agenda semanal de estrenos (`src/features/schedule/`, `/schedule`)**:
   - Creada la vista interactiva `<ScheduleView />` con franja de **7 días** (*Hoy*, *Mañana* y siguientes 5 días en zona horaria `America/Bogota`) y filtros por tipo (*Todo*, *Series*, *Anime*, *Películas*).
   - Agrupa próximos episodios de series TMDB (`watching` / `pending`), anime en emisión desde AniList (en lote) y películas pendientes con estreno futuro bajo **Tu agenda** (esta semana + **Más adelante**), junto a una sección **En emisión esta semana** desde AniList (`airingSchedules`) y TMDB (`/tv/on_the_air`).
   - Integrado en el menú lateral (`Sidebar`), drawer móvil (`BottomNav`), popover (`NavMore`), paleta de comandos (`CommandPalette`) y enlace directo desde `/month`.
   - Service Worker incrementado a `v19`.

## Verificación

- Tests unitarios en `tests/unit/credits.test.ts` y `tests/unit/schedule.test.ts`.
- `pnpm biome check`, `pnpm test`, `pnpm typecheck`, `pnpm lint` y `pnpm build`.
- Despliegue en Vercel y verificación visual en el navegador móvil integrado.
