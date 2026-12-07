# 044 — Tarjetas clicables en Descubrir y vista previa enriquecida

**Fecha:** 2026-12-06

## Qué se hizo

1. **Tarjetas navegables en Descubrir y Buscar (`media-card.tsx`, `anime-card.tsx`)**:
   - Tanto el póster (con zoom suave al hover), el título y el nuevo botón **«Ver detalle»** (`discover.viewDetail`) de [`MediaCard`](../src/features/search/components/media-card.tsx) y [`AnimeCard`](../src/features/search/components/anime-card.tsx) enlazan ahora a `/library/title/[source]/[kind]/[sourceId]`.
   - Si el usuario ya tiene ese título en su biblioteca, la ruta redirige automáticamente a `/library/[id]` con su seguimiento completo.

2. **Vista previa enriquecida en `DesktopTitlePreview` y `preview-data.ts`**:
   - [`loadTitlePreview`](../src/features/library-v2/preview-data.ts) ahora carga en paralelo: tráiler de YouTube, estado de emisión, notas OMDb (IMDb / Rotten Tomatoes), **plataformas de streaming** (`Disponible en`), **próximo episodio**, duración y el **listado completo de temporadas** para series de TMDB.
   - [`DesktopTitlePreview`](../src/features/library-v2/components/desktop-title-preview.tsx) muestra la cabecera cinematográfica con [`NextEpisodeCard`](../src/features/library/components/next-episode-card.tsx), botón de tráiler [`TrailerButton`](../src/features/library/components/trailer-button.tsx), panel colapsable de temporadas, orden de visionado ([`WatchOrderSection`](../src/features/library-v2/components/watch-order-section.tsx)), detalles completos y plataformas en la barra lateral, y comentarios de la comunidad ([`TitleComments`](../src/features/title-comments/components/title-comments.tsx)).
   - Añadido [`PreviewBackButton`](../src/features/library-v2/components/preview-back-button.tsx) para volver exactamente a la vista anterior (`/discover`, `/search` o `/library`) y soporte `refreshOnAdd` en [`AddToLibraryButton`](../src/features/library/components/add-to-library-button.tsx) para pasar de la vista previa a la ficha completa tras agregar el título.

## Por qué

- En la pestaña **Tendencias** y **Por género** de Descubrir (y en Buscar), las tarjetas solo permitían agregar el título directamente sin entrar a ver su tráiler, temporadas, sinopsis completa, orden de saga o plataformas disponibles.

## Verificación

- `pnpm biome check`, `pnpm test`, `pnpm typecheck`, `pnpm lint` y `pnpm build` en verde.
- Desplegado en producción en Vercel (`origin/main`).
