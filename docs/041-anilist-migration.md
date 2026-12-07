# 041 — Migración completa de anime a AniList GraphQL v2 (+ fix de sincronización en SearchInput)

**Fecha:** 2026-12-06

## Qué se hizo

1. **Nuevo cliente y transformadores de AniList (`src/lib/anilist/`)**:
   - `src/lib/env/server.ts` y `.env.local.example`: agregada `ANILIST_API_URL` validada con Zod (default `https://graphql.anilist.co`).
   - `src/lib/anilist/client.ts`: cliente GraphQL `anilistQuery<T>()` con timeout (`AbortSignal.timeout(8000)`), reintentos en `429`/`5xx`/errores de red respetando `Retry-After` y control explícito de errores GraphQL.
   - `src/lib/anilist/transform.ts`: módulo puro (sin `server-only`, testeado en Vitest) con `anilistMediaSchema`, limpieza de descripciones HTML (`cleanAnilistDescription`), mapeo estable de géneros por ID (`CANONICAL_ANIME_GENRES`, `genreNameToId`, `genreIdToName`), normalización de formato/estado/puntuación (`0–100` → `0–10`) y adaptador `mapAnilistToJikanAnime()`.
   - `src/lib/anilist/media.ts`: búsqueda libre `searchAnilistAnime(query)` (`Page(perPage: 15)` ordenado por `POPULARITY_DESC`, `isAdult: false`, cache 5 min) y `fetchAnilistMediaBySourceId()` usando lookup dual `byMal`/`byAl` vía `Page(page: 1, perPage: 1)`.
   - `src/lib/anilist/{banner,next-episode,streaming}.ts`: migrados al cliente `anilistQuery` y lookup dual `byMal`/`byAl`.

2. **Reemplazo de todos los endpoints muertos de `api.jikan.moe` (`src/lib/jikan/` y features)**:
   - Eliminado `src/lib/jikan/client.ts`.
   - `src/lib/jikan/{search,anime,videos,airing,discover,relations}.ts`: ahora consultan AniList GraphQL conservando sus firmas e interfaces (`JikanAnime`, `searchJikan`, `getJikanAnimeById`, `getJikanTrailer`, `getJikanAiring`, `getJikanAiringStatus`, `getTopAnime`, `discoverAnime`, `getAnimeRecommendations`, `getAnimeGenres`, `getJikanAnimeRelations`, `traverseAnimeFranchise`).
   - `src/features/library/actions.ts`, `src/features/library-v2/detail-data.ts`, `src/features/library-v2/preview-data.ts`, `src/features/library-v2/watch-order.ts`: eliminadas las llamadas directas a `api.jikan.moe`; `preview-data.ts` ahora también obtiene `backdropUrl` vía `getAnilistBanner` y `runtimeMinutes` vía `jikanDurationMinutes`.

3. **Fix de sincronización de URL en `SearchInput` + i18n (`src/features/search/components/search-input.tsx`, `src/app/[locale]/(app)/search/page.tsx`, `es.json`, `en.json`)**:
   - `SearchInput` sincroniza su estado interno cuando cambia `defaultValue` desde navegaciones externas (`HeaderSearch`, `CommandPalette`, historial del navegador) sin disparar un `router.replace` obsoleto que borraba `?q=...`.
   - Placeholder dedicado (`search.placeholderAnime`) en la pestaña de anime y mensajes de UI actualizados de MyAnimeList/Jikan a AniList en `es.json` y `en.json`.

## Por qué

- La API pública de Jikan (`api.jikan.moe/v4`) fue discontinuada el 1 de octubre de 2026 y todas las peticiones expiraban por timeout tras 3 reintentos, provocando que la búsqueda de anime (y el autocompletado, Descubrir, vista previa, tráilers, emisión, relaciones y cron de episodios) devolviera vacío o error.
- AniList GraphQL v2 ya formaba parte del stack confirmado en `AGENTS.md`, no requiere API key para consultas públicas, soporta búsqueda por `idMal` (preservando el 100% de compatibilidad con `media_items`, franquicias curadas y logros existentes) y hace fallback a su propio `id` cuando un título no tiene `idMal`.

## Verificación

- `rg "jikan\\.moe" src/` → 0 coincidencias en `src/`.
- `pnpm test` → todas las suites de Vitest (incluyendo `tests/unit/anilist.test.ts` e `i18n-parity.test.ts`) en verde.
- `pnpm typecheck` → sin errores.
- `pnpm lint` → sin errores ni nuevos warnings.
- `pnpm build` → compilación de producción Next.js exitosa.
