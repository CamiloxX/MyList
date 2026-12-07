# 045 — Nueva identidad visual del zorro sonriente y paleta de marca

**Fecha:** 2026-12-06

## Qué se hizo

1. **Nuevos activos gráficos oficiales**:
   - `public/logo-mylist-full.png`: versión transparente (sin fondo negro, recorte ajustado y borde crema `#FEF7E4` preservado) del logo completo ilustrado del zorro sonriente con el rótulo `MyList`.
   - `public/iconomylist.png` y `src/app/icon.png`: ícono cuadrado (`512×512`) con esquinas redondeadas suavizadas (`4×` supersampling) derivado de `logoappmylist.png`.
   - `src/app/apple-icon.png`: versión cuadrada opaca (`512×512`) para iOS / Apple Touch Icon.
   - `scripts/generate-maskable-icons.mjs` + `public/icon-maskable-{192,512}.png`: regenerados sobre `#6B0FB3` con zona segura del `88 %`.

2. **Componentes de marca (`src/components/brand/brand-mark.tsx`)**:
   - Añadido `<BrandLogo />` para renderizar `logo-mylist-full.png`.
   - `<Wordmark />` actualizado con `"my"` en crema `#FEF7E4` (o `text-foreground`) y `"list"` en coral `#FD5765`.
   - Aplicado `<BrandLogo />` en la barra lateral de escritorio (`sidebar.tsx`), el panel de marca de autenticación (`auth-brand-panel.tsx`) y las cabeceras móviles de `/login` y `/register`; `<BrandMark />` integrado también dentro de la tarjeta protagonista de `LoadingScreen`.

3. **Paleta de colores del nuevo logo en toda la app**:
   - Morado real (`#6A0DB6`), coral zorro (`#FD5765`), amarillo mantequilla (`#FDE395`), crema (`#FEF7E4` / `#FDFBF7`) y ciruela oscuro (`#350343` / `#14061B`).
   - Actualizados los tokens claros y oscuros en `src/app/globals.css`, formularios/páginas de auth, `manifest.ts`, `layout.tsx` (`themeColor`), `public/offline.html`, `public/sw.js` (`v7`) y `wrapped/share/[id]/opengraph-image.tsx`.

## Por qué

- Unificar toda la experiencia de **MyList** (pantalla de login, barra lateral, tarjetas de carga, favicon, PWA y modo claro/oscuro) alrededor del nuevo logo oficial del zorro sonriente y su paleta exacta de colores.

## Verificación

- Revisión visual directa de `public/logo-mylist-full.png`, `public/iconomylist.png` y `public/icon-maskable-512.png`.
- `pnpm biome check`, `pnpm test`, `pnpm typecheck`, `pnpm lint` y `pnpm build` en verde.
- Despliegue en Vercel (`origin/main`) y verificación en navegador sobre `/es/login` y `/es/library`.
