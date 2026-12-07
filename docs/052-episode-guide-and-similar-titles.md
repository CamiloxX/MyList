# 052 — Guía interactiva de episodios (#1) + Carrusel «Si te gustó esto» (#2)

**Fecha:** 2026-12-07

## Qué se implementó

1. **Guía interactiva de episodios por temporada y anime (`#1`)**:
   - **Carga bajo demanda para series TMDB**: añadido [`getTmdbSeasonEpisodes`](file:///home/antigravity/CamiloxX/MyList/src/lib/tmdb/tv.ts) y la Server Action [`loadSeasonEpisodesAction`](file:///home/antigravity/CamiloxX/MyList/src/features/library/actions.ts) para cargar miniaturas `w300`, títulos, fechas, duración, valoración y sinopsis por temporada solo al pulsar **«Ver episodios»**.
   - **Progreso granular sin migraciones SQL**: [`setTvSeasonEpisodeProgress`](file:///home/antigravity/CamiloxX/MyList/src/features/library/actions.ts) y [`episode-progress.ts`](file:///home/antigravity/CamiloxX/MyList/src/features/library/episode-progress.ts) guardan el avance por temporada en `media_items.raw_metadata.season_progress`, sincronizan `watch_entries.season_number` al completar o desmarcar temporadas enteras, actualizan `episodes_watched` y cambian el estado global a `watching` / `watched` automáticamente.
   - **Anti-spoilers y guía en anime**: [`EpisodeGuideList`](file:///home/antigravity/CamiloxX/MyList/src/features/library/components/episode-guide-list.tsx) oculta las sinopsis de episodios aún no vistos bajo un botón **«Mostrar sinopsis»**; para anime, [`getAnilistEpisodes`](file:///home/antigravity/CamiloxX/MyList/src/lib/anilist/episodes.ts) y [`AnimeEpisodesClient`](file:///home/antigravity/CamiloxX/MyList/src/features/library/components/anime-episodes-client.tsx) unifican el contador `-1`/`+1`/`Marcar completo` con la guía visual de capítulos.
   - **Vista previa y detalle**: integrado en [`DesktopSeriesDetail`](file:///home/antigravity/CamiloxX/MyList/src/features/library-v2/components/desktop-series-detail.tsx), [`DesktopTitlePreview`](file:///home/antigravity/CamiloxX/MyList/src/features/library-v2/components/desktop-title-preview.tsx) (modo lectura) y [`library/[id]/page.tsx`](file:///home/antigravity/CamiloxX/MyList/src/app/[locale]/(app)/library/[id]/page.tsx).

2. **Carrusel «Si te gustó esto / Títulos similares» (`src/features/similar/`, `#2`)**:
   - [`getSimilarTitles`](file:///home/antigravity/CamiloxX/MyList/src/features/similar/queries.ts) consulta recomendaciones de TMDB (con fallback a `/similar`) y AniList (`getAnimeRecommendations`) en paralelo contra Supabase `media_items` para resaltar títulos ya guardados o vistos.
   - [`SimilarTitlesSection`](file:///home/antigravity/CamiloxX/MyList/src/features/similar/components/similar-titles-section.tsx) y [`SimilarTitlesSkeleton`](file:///home/antigravity/CamiloxX/MyList/src/features/similar/components/similar-titles-skeleton.tsx) montados bajo `<Suspense>` en detalle desktop, preview y detalle móvil.
   - Service Worker incrementado a `v21` en `public/sw.js`.

## Pruebas añadidas

- [`tests/unit/episode-guide.test.ts`](file:///home/antigravity/CamiloxX/MyList/tests/unit/episode-guide.test.ts): pruebas de `season_progress`, cálculo total de episodios/temporadas completas y parseo/normalización de `streamingEpisodes`.
- [`tests/unit/similar.test.ts`](file:///home/antigravity/CamiloxX/MyList/tests/unit/similar.test.ts): pruebas de normalización para cine/TV/anime y cruce con biblioteca de Supabase.
