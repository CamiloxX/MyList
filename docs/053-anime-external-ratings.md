# 053 — Calificaciones externas para anime (MyAnimeList, AniList y Kitsu)

**Fecha:** 2026-12-07

## Qué se implementó

1. **Tres fuentes específicas de anime en [`getAggregatedRatings`](file:///home/antigravity/CamiloxX/MyList/src/lib/ratings/aggregator.ts)**:
   - **MyAnimeList (`myAnimeList` / `myAnimeListUrl`)**: nota comunitaria en escala `1–10` con dos decimales (`9.24`), extraída mediante [`parseMyAnimeListHtml`](file:///home/antigravity/CamiloxX/MyList/src/lib/ratings/parsers.ts) a partir de microdatos `Schema.org` (`itemprop="ratingValue"`), fallback `JSON-LD` y `.score-label`.
   - **AniList (`anilist` / `anilistUrl`)**: porcentaje comunitario `0–100%` (`90%`) estilo Rotten Tomatoes, consultado en paralelo contra `ANILIST_API_URL` (`averageScore` con fallback a `meanScore`) y usando búsqueda dual `idMal` + `id` para cubrir tanto anime registrado por ID de MAL como por ID nativo de AniList, además de puente directo para películas y series de anime en TMDB que dispongan de `P4086` / `P8729` en Wikidata.
   - **Kitsu (`kitsu` / `kitsuUrl`)**: segunda nota porcentual comunitaria (`averageRating`) resuelta mediante la API pública JSON:API de Kitsu (`/api/edge/mappings?filter[externalSite]=...&include=item`) en [`parseKitsuMappingPayload`](file:///home/antigravity/CamiloxX/MyList/src/lib/ratings/parsers.ts).
   - **Sin impacto en cine ni series occidentales**: si una entrada TMDB no aporta `P4086` ni `P8729` desde Wikidata, no se lanza ninguna petición adicional hacia AniList, MyAnimeList ni Kitsu.

2. **Logos vectoriales oficiales e interfaz (`RatingsBadge`)**:
   - Añadidos [`MyAnimeListBadge`](file:///home/antigravity/CamiloxX/MyList/src/features/discover/components/score-icons.tsx), [`AniListBadge`](file:///home/antigravity/CamiloxX/MyList/src/features/discover/components/score-icons.tsx) y [`KitsuIcon`](file:///home/antigravity/CamiloxX/MyList/src/features/discover/components/score-icons.tsx) en SVG inline ligero (sin importar barrels completos de `@icons-pack/react-simple-icons` para mantener el build de Vercel rápido).
   - [`RatingsBadge`](file:///home/antigravity/CamiloxX/MyList/src/features/discover/components/ratings-badge.tsx) muestra las píldoras clicables con tooltips i18n (`es.json` y `en.json`) y conserva IMDb, Rotten Tomatoes y Metacritic cuando existen para el mismo anime.
   - Service Worker incrementado a `v23` en `public/sw.js`.

## Pruebas añadidas

- [`tests/unit/ratings-aggregator.test.ts`](file:///home/antigravity/CamiloxX/MyList/tests/unit/ratings-aggregator.test.ts): pruebas de parseo para MyAnimeList HTML, respuesta dual de AniList, mapeo JSON:API de Kitsu, propiedades Wikidata `P4086`/`P8729`, agregación simultánea de las 6 plataformas, resolución de anime de temporada sin entrada en Wikidata y retorno limpio `null` para IDs inexistentes.
