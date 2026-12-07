# 049 — Calificaciones multi-fuente (IMDb, Rotten Tomatoes, FilmAffinity y Metacritic)

**Fecha:** 2026-12-07

## Qué se hizo

1. **Agregador de calificaciones sin depender de una sola clave (`src/lib/ratings/parsers.ts`, `src/lib/ratings/aggregator.ts`, `src/lib/omdb/schemas.ts`)**:
   - Creado `getAggregatedRatings(source, kind, sourceId)` para resolver automáticamente enlaces de **Wikidata SPARQL** (`P345` IMDb, `P1258` Rotten Tomatoes, `P1712` Metacritic, `P480` FilmAffinity y fallback `P444`) a partir de títulos de **TMDB** (películas/series) y **AniList** (anime, incluyendo relación con su obra principal).
   - Recolecta en paralelo y cachea por 7 días (`revalidate: 604800`, timeout de `3,5 s`):
     - **IMDb** (`1–10`) vía OMDb (si existe `OMDB_API_KEY`) o **Cinemeta**.
     - **Rotten Tomatoes** (`%` Crítica *Tomatometer* y `%` Audiencia *Popcornmeter*).
     - **FilmAffinity** (`1–10` desde `filmaffinity.com/es/`).
     - **Metacritic** (*Metascore* `0–100` vía JSON-LD `AggregateRating`).
   - Cada fuente incluye su URL canónica para poder abrir la ficha externa en una pestaña nueva.

2. **Iconos de marca y pills interactivos (`src/features/discover/components/score-icons.tsx`, `ratings-badge.tsx`, `src/i18n/messages/{es,en}.json`)**:
   - Añadidos `<FilmaffinityTile />` (distintivo azul real `#004A8F` con estrella dorada y monograma `FA`) y `<PopcornIcon />` para la audiencia de Rotten Tomatoes, junto a `<ImdbWordmark />`, `<TomatoIcon />` y `<MetacriticTile />`.
   - `RatingsBadge` ahora soporta `variant="detail"`, renderizando chips clicables ordenados (`IMDb` → `Rotten Tomatoes` crítica + audiencia → `FilmAffinity` → `Metacritic`) con tooltips traducidos (`externalRatings`).

3. **Integrado en todas las vistas de detalle (`desktop-series-detail.tsx`, `desktop-title-preview.tsx`, `library/[id]/page.tsx`)**:
   - Reemplaza la estrella genérica cuando existen calificaciones externas reales (manteniendo la estrella como fallback si el título no tiene fuentes externas).
   - Ajustado además el encabezado `Historial` + `WatchEntryTrigger` en `desktop-series-detail.tsx` con `flex-wrap` para evitar desborde en pantallas estrechas (`390 px`).
   - Service Worker incrementado a `v15`.

## Por qué

- Mostrar una referencia real y completa de cómo evalúan crítica y comunidad hispanohablante/global cada serie, película o anime (IMDb, Rotten Tomatoes, FilmAffinity y Metacritic) con el logo de cada plataforma junto a su nota.

## Verificación

- Tests unitarios en `tests/unit/ratings-aggregator.test.ts`.
- `pnpm biome check`, `pnpm test`, `pnpm typecheck`, `pnpm lint` y `pnpm build`.
- Despliegue en Vercel (`origin/main`) y verificación visual en el navegador integrado.
