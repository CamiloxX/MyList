# 048 — Shell móvil responsivo por debajo de `md` aunque el User-Agent sea de escritorio

**Fecha:** 2026-12-07

## Qué se hizo

1. **Shell responsivo en `src/app/[locale]/(app)/layout.tsx` y `src/features/library-v2/components/sidebar.tsx`**:
   - Añadido prop `className` opcional a `<Sidebar />` y aplicado `className="hidden md:flex"` en el shell de escritorio para ocultar el rail de `320 px` cuando el ancho de ventana es menor a `768 px`.
   - En la rama `!isMobile`, añadida la barra superior móvil centrada (`md:hidden`) con `<BrandLogo height={58} />`, `ThemeToggle` e `InstallPwaButton`, junto con `<BottomNav />` (`md:hidden`) y padding responsivo `px-4 py-6 pb-24 md:px-6 md:pb-6`.

2. **Ajuste de `DesktopLibrary`, `Topbar` y márgenes negativos (`library/page.tsx`, `desktop-library.tsx`, `topbar.tsx`)**:
   - Actualizado el wrapper en `library/page.tsx` a `-mx-4 -my-6 md:-m-6` para coincidir con el padding horizontal de `<main>` sin provocar desborde horizontal.
   - Añadido `pb-24 md:pb-6` en `DesktopLibrary` y `flex-wrap` ordenado en `<Topbar />` para que la barra de búsqueda y el selector de ratings no se corten en anchos de `390 px`.
   - Versión de Service Worker incrementada a `v14`.

## Por qué

- Al probar la vista móvil (`390×844`) desde un navegador integrado o las herramientas de desarrollo en PC, el servidor recibe un `User-Agent` de escritorio (`isMobileUserAgent === false`). Antes eso mostraba el `<Sidebar />` fijo de `320 px` ocupando casi toda la pantalla estrecha y ocultaba el encabezado centrado móvil y la barra inferior.

## Verificación

- `pnpm biome check`, `pnpm test`, `pnpm typecheck`, `pnpm lint` y `pnpm build` en verde.
- Despliegue en Vercel (`origin/main`) y validación visual en vivo a `390×844` en el navegador integrado sobre `/es/library`.
