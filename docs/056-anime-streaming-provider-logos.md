# 056 — Logos oficiales de plataformas de streaming en anime (Crunchyroll y proveedores de AniList)

**Fecha:** 2026-12-07

## Diagnóstico

En las páginas de detalle y vista previa de anime (como `library/title/anilist/anime/63293`, *Hotaru no Yomeiri*), la sección **«Disponible en»** mostraba el nombre de la plataforma (por ejemplo, Crunchyroll) pero el espacio del logotipo aparecía como un recuadro en blanco sin icono visible:

1. **Silueta blanca sobre fondo blanco**: Los PNG de `externalLinks.icon` que entrega AniList (`s4.anilist.co/file/anilistcdn/link/icon/*.png`) son imágenes en escala de grises con canal alfa (`64×64`) donde el 100 % de los píxeles opacos son blanco puro (`#FFFFFF`), pensadas para mostrarse sobre el color de marca `externalLinks.color` (`#F88B24` para Crunchyroll, `#E50914` para Netflix, `#1CE783` para Hulu, etc.). Sin embargo, [`src/lib/anilist/streaming.ts`](file:///home/antigravity/CamiloxX/MyList/src/lib/anilist/streaming.ts) no consultaba `color` y [`AnimeProvidersRow`](file:///home/antigravity/CamiloxX/MyList/src/features/discover/components/anime-providers-row.tsx) aplicaba `bg-white` al `<img>`, dejando blanco sobre blanco invisible.
2. **Timeouts intermitentes y falta de respaldo para plataformas conocidas / sin `icon`**: El proxy [`/api/img/[enc]`](file:///home/antigravity/CamiloxX/MyList/src/app/api/img/[enc]/route.ts) no tenía timeout ni reintento ante fallos transitorios de conexión, y [`PlatformIcon`](file:///home/antigravity/CamiloxX/MyList/src/features/library/components/platform-icon.tsx) dependía de un import en barril de `@icons-pack/react-simple-icons` y de una URL externa de Wikimedia Commons para Disney+.

## Qué se implementó

- **[`streaming-utils.ts`](file:///home/antigravity/CamiloxX/MyList/src/lib/anilist/streaming-utils.ts) y [`streaming.ts`](file:///home/antigravity/CamiloxX/MyList/src/lib/anilist/streaming.ts)**:
  - Añadido `color` a la consulta GraphQL `externalLinks { site url type icon color }`.
  - Añadidas funciones puras `safeHexColor`, `resolveProviderTileColor` (con comprobación de luminancia WCAG para caer a `#18181B` cuando `color` falta o es demasiado claro) y `parseAnilistStreamingLinks` (desduplicación insensible a mayúsculas preservando `iconUrl`/`color`).
- **[`StreamingBrandIcon`](file:///home/antigravity/CamiloxX/MyList/src/features/discover/components/streaming-brand-icon.tsx) y [`AnimeProvidersRow`](file:///home/antigravity/CamiloxX/MyList/src/features/discover/components/anime-providers-row.tsx)**:
  - Nuevo componente SSR con vectores SVG oficiales inline para Crunchyroll, Netflix, YouTube, Prime Video, Disney+, Star+, Hulu, Bilibili, HIDIVE, Max, HBO Max, Tubi, iQIYI, Apple TV+, Niconico, Twitch, Paramount+ y Adult Swim.
  - Para el resto de plataformas de AniList, usa el icono proxied dentro de un tile tintado con `resolveProviderTileColor(color)` (o una inicial en tile oscuro si AniList no entrega `icon`).
- **[`PlatformIcon`](file:///home/antigravity/CamiloxX/MyList/src/features/library/components/platform-icon.tsx) y [`/api/img/[enc]`](file:///home/antigravity/CamiloxX/MyList/src/app/api/img/[enc]/route.ts)**:
  - Reutilizados los vectores SVG inline en `PlatformIcon`, eliminando la importación de `@icons-pack/react-simple-icons` y la dependencia externa de Wikimedia para Disney+.
  - Añadido `User-Agent`, timeout de `5s` (`AbortSignal.timeout(5000)`) y un reintento ante errores de red o respuestas `>= 500` en `/api/img/[enc]`.
- **Service Worker**: Versión incrementada a `v26` en [`public/sw.js`](file:///home/antigravity/CamiloxX/MyList/public/sw.js).

## Pruebas

- Añadidas pruebas unitarias en [`tests/unit/anilist.test.ts`](file:///home/antigravity/CamiloxX/MyList/tests/unit/anilist.test.ts) cubriendo `safeHexColor`, `resolveProviderTileColor`, `parseAnilistStreamingLinks` (caso real de *Hotaru no Yomeiri* ID `63293`) y `resolveStreamingBrandKey`.
