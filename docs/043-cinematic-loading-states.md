# 043 — Rediseño de estados de carga y skeletons con brillo cinematográfico

**Fecha:** 2026-12-06

## Qué se hizo

1. **Tokens y animaciones GPU en `src/app/globals.css` y `src/components/ui/skeleton.tsx`**:
   - Se añadieron variables adaptativas a tema claro y oscuro (`--skeleton-base`, `--skeleton-shine`) en `:root`, `:root.dark` y `@media (prefers-color-scheme: dark)`.
   - `Skeleton` reemplaza el parpadeo plano (`animate-pulse`) por `.mylist-skeleton`, una ola diagonal fluida (`mylist-skeleton-wave`) solo por `transform` (GPU), con soporte completo para `prefers-reduced-motion: reduce`.

2. **Nuevo `LoadingScreen` en `src/components/loading-screen.tsx`**:
   - Reemplaza el spinner de Lottie de `176px` y el halo borroso por una composición ligera **100 % SSR**: un abanico animado de 3 pósters (`2:3`) con el card central en shimmer y botón *play* violeta, acompañado de `<Wordmark size={24} />` y una barra de progreso indeterminada (`.mylist-loader-bar`).
   - Reduce el JavaScript inicial en rutas protegidas al eliminar la dependencia de `lottie-web` en los *loading boundaries*.

3. **Skeletons contextuales sin saltos en `library/loading.tsx` y `discover/loading.tsx`**:
   - `src/app/[locale]/(app)/library/loading.tsx`: replica en móvil la lista de tarjetas horizontales y en escritorio el layout completo de `DesktopLibrary` (`Topbar` + cuadrícula `2:3` de hasta 8 columnas + chips de géneros).
   - `src/app/[locale]/(app)/discover/loading.tsx`: reemplaza el spinner genérico por la estructura real de cabecera, pestañas y filas de pósters de Descubrir.

## Por qué

- La pantalla anterior dependía de un Lottie pesado (`176px`) con puntos girando y skeletons estáticos con `animate-pulse` que no coincidían con el nuevo layout de `DesktopLibrary`, provocando sensación genérica y saltos visuales al cargar.

## Verificación

- `pnpm biome check .`, `pnpm test`, `pnpm typecheck`, `pnpm lint` y `pnpm build` en verde.
- Desplegado en producción en Vercel (`origin/main`).
