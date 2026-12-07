# 049 — Calificaciones multi-fuente (IMDb, Rotten Tomatoes y Metacritic)

**Fecha:** 2026-12-07

## Qué se hizo

1. **Agregador de calificaciones sin depender de una sola clave (`src/lib/ratings/parsers.ts`, `src/lib/ratings/aggregator.ts`, `src/lib/omdb/schemas.ts`, `src/lib/tmdb/discover.ts`)**:
   - Extendido `getExternalIds` en TMDB para extraer tanto `imdb_id` como `wikidata_id`.
   - Actualizado `getAggregatedRatings(source, kind, sourceId)` para resolver fichas mediante **Wikidata MediaWiki API** (`wbgetentities` + búsqueda `haswbstatement` con soporte de rangos `preferred`/`normal`/`deprecated` y herencia desde obra padre en aniList) dejando **Wikidata SPARQL** solo como respaldo.
   - Recolecta en paralelo y cachea por 7 días (`revalidate: 604800`, timeout de `5,5 s`):
     - **IMDb** (`1–10`) vía OMDb (si existe `OMDB_API_KEY`) o **Cinemeta**.
     - **Rotten Tomatoes** (`%` Crítica *Tomatometer* y `%` Audiencia *Popcornmeter*).
     - **Metacritic** (*Metascore* `0–100` vía JSON-LD `AggregateRating`).
   - Cada fuente incluye su URL canónica para poder abrir la ficha externa en una pestaña nueva.

2. **Logos vectoriales oficiales y pills interactivos (`src/features/discover/components/score-icons.tsx`, `ratings-badge.tsx`, `src/i18n/messages/{es,en}.json`)**:
   - Integrados los **logos vectoriales SVG oficiales** de cada plataforma: `<ImdbWordmark />` (placa 2016 oficial), `<TomatoIcon />` (tomate fresco / mancha verde oficial de *Tomatometer*), `<PopcornIcon />` (palomitas positivas / derramadas oficiales de *Popcornmeter*) y `<MetacriticTile />` (círculo negro/dorado oficial con `m` inclinada).
   - `RatingsBadge` soporta `variant="detail"`, renderizando chips clicables ordenados (`IMDb` → `Rotten Tomatoes` crítica + audiencia → `Metacritic`) con tooltips traducidos (`externalRatings`). Se retiró **FilmAffinity** tras verificar que no ofrece API pública y bloquea con Cloudflare la extracción de nota en servidor.

3. **Integrado en todas las vistas de detalle (`desktop-series-detail.tsx`, `desktop-title-preview.tsx`, `library/[id]/page.tsx`)**:
   - Reemplaza la estrella genérica cuando existen calificaciones externas reales (manteniendo la estrella como fallback si el título no tiene fuentes externas).
   - Ajustado además el encabezado `Historial` + `WatchEntryTrigger` en `desktop-series-detail.tsx` con `flex-wrap` para evitar desborde en pantallas estrechas (`390 px`).
   - Service Worker incrementado a `v18`.

## Por qué

- Mostrar una referencia real, verificable y directa con las puntuaciones de crítica y audiencia (IMDb, Rotten Tomatoes y Metacritic) junto al logotipo oficial de cada plataforma.

## Verificación

- Tests unitarios en `tests/unit/ratings-aggregator.test.ts`.
- `pnpm biome check`, `pnpm test`, `pnpm typecheck`, `pnpm lint` y `pnpm build`.
- Despliegue en Vercel (`origin/main`) y verificación visual en el navegador integrado.
