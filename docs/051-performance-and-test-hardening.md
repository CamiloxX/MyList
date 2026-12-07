# 051 — Optimización de rendimiento, caché y endurecimiento de pruebas

**Fecha:** 2026-12-07

## Qué se optimizó

1. **Deduplicación y timeouts en clientes externos**:
   - Agregado `timeoutMs` con `AbortSignal.timeout(8000)` en [`tmdbFetch`](file:///home/antigravity/CamiloxX/MyList/src/lib/tmdb/client.ts) para evitar bloqueos largos en consultas TMDB.
   - Envueltas las consultas diarias (`/tv/:id` 24h) y horarias (`/tv/:id` 1h) en [`React.cache`](file:///home/antigravity/CamiloxX/MyList/src/lib/tmdb/tv.ts) para deduplicar múltiples llamadas paralelas dentro del mismo render de servidor.

2. **Ratings multi-fuente más rápidos y soporte para IDs de MyAnimeList**:
   - [`resolveViaMediaWikiApi`](file:///home/antigravity/CamiloxX/MyList/src/lib/ratings/aggregator.ts) ahora distingue respuestas vacías legítimas (`empty`) de fallos de red (`error`), evitando ejecutar la consulta lenta `query.wikidata.org/sparql` cuando el título simplemente no tiene ficha en Wikidata.
   - Búsqueda unificada en anime mediante `haswbstatement:P4086=<id>|P8729=<id>` para resolver tanto IDs de AniList como de MyAnimeList (por ejemplo `52991` de *Frieren*).
   - Reducido `FETCH_TIMEOUT_MS` de `5500ms` a `3800ms` y envuelto `getAggregatedRatings` en `React.cache`.

3. **Eliminación de waterfalls en detalle, vista previa, créditos y agenda**:
   - [`DesktopSeriesDetail`](file:///home/antigravity/CamiloxX/MyList/src/features/library-v2/components/desktop-series-detail.tsx) ejecuta `getTranslations`, `getFormatter`, `resolveGenreNames` y `getBackdropUrl` en `Promise.all`.
   - [`loadTitlePreview`](file:///home/antigravity/CamiloxX/MyList/src/features/library-v2/preview-data.ts) lanza `loadBase` en paralelo con tráiler, emisión, ratings, plataformas y próximo episodio.
   - [`getWeeklySchedule`](file:///home/antigravity/CamiloxX/MyList/src/features/schedule/queries.ts) se refactorizó con `React.cache`, memoización por `tvId`, concurrencia acotada (`mapWithConcurrency(..., 6)`), separación de la consulta ligera de biblioteca respecto a `raw_metadata`, paralelización de 3 ramas desde `t = 0` y ventana alineada cada 30 minutos (`computeAiringWindowUnix`) para aprovechar la caché de Next.js.
   - [`getCreditEntityDetail`](file:///home/antigravity/CamiloxX/MyList/src/features/credits/queries.ts) consulta `fetchUserLibraryRows` en paralelo con TMDB/AniList, usa [`selectTopWorksPreservingLibrary`](file:///home/antigravity/CamiloxX/MyList/src/features/credits/transform.ts) para no perder títulos de tu biblioteca fuera del top-48 de popularidad y comparte su resultado con `generateMetadata` vía `React.cache`.

4. **Skeletons contextuales, metadatos SEO, imágenes AVIF/WebP y bundle**:
   - Creados [`TitleCreditsSkeleton`](file:///home/antigravity/CamiloxX/MyList/src/features/credits/components/title-credits-skeleton.tsx), `credits/[source]/[entityKind]/[entityId]/loading.tsx` y `schedule/loading.tsx`, junto a `generateMetadata` localizado en `/schedule` y `/credits/...`.
   - Habilitados `optimizePackageImports` (`lucide-react`, `@icons-pack/react-simple-icons`, `date-fns`) y formatos `["image/avif", "image/webp"]` en `next.config.ts`.
   - Service Worker actualizado a `v20` en `public/sw.js`.

## Pruebas añadidas

- `tests/unit/schedule.test.ts`: pruebas de `computeAiringWindowUnix` y `mapWithConcurrency`.
- `tests/unit/credits.test.ts`: prueba de `selectTopWorksPreservingLibrary` sobre 55 obras simuladas.
- `tests/unit/tmdb.test.ts`: pruebas de bloqueo de rutas inválidas y propagación de `api_key`/`language`/`AbortSignal` en `tmdbFetch`.
- `tests/unit/ratings-aggregator.test.ts`: pruebas de `getAggregatedRatings` verificando búsqueda `P4086|P8729` y omisión de SPARQL ante resultados vacíos limpios.
