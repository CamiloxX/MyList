# 045 — Nueva identidad visual del zorro sonriente y paleta de marca

**Fecha:** 2026-12-06

## Qué se hizo

1. **Nuevos activos gráficos oficiales**:
   - `public/logo-mylist-full.png`: versión transparente (sin fondo negro, recorte ajustado y borde crema `#FEF7E4` preservado) del logo completo ilustrado del zorro sonriente con el rótulo `MyList`.
   - `public/iconomylist.png` (`512×512`), `public/icon-192.png` (`192×192`) y `src/app/icon.png` (`512×512`): íconos cuadrados con esquinas redondeadas suavizadas (`4×` supersampling) derivados de `logoappmylist.png`, con el zorro asomándose apoyado **al ras del borde inferior** sobre `#6A0DB6` uniforme para que sus patas nunca queden flotando.
   - `src/app/apple-icon.png`: versión cuadrada opaca (`512×512`) para iOS / Apple Touch Icon con las patas apoyadas exactamente en el borde inferior (`y = 512`) y fondo `#6A0DB6` uniforme.
   - `scripts/generate-maskable-icons.mjs` + `public/icon-maskable-{192,512}.png`: regenerados sobre `#6A0DB6` al `88 %` de escala anclados al `91,4 %` inferior (`BOTTOM_ANCHOR = 0.914`) para que en máscaras adaptativas de Android las patas queden justo sobre el borde inferior visible sin flotar.

2. **Componentes de marca (`src/components/brand/brand-mark.tsx`)**:
   - Añadido `<BrandLogo />` para renderizar `logo-mylist-full.png`.
   - `<Wordmark />` actualizado con `"my"` en crema `#FEF7E4` (o `text-foreground`) y `"list"` en coral `#FD5765`.
   - Aplicado `<BrandLogo />` en la barra lateral de escritorio (`sidebar.tsx`), centrado horizontalmente en la cabecera móvil de la app (`(app)/layout.tsx` a `height={58}` mediante grilla simétrica de 3 columnas con sombra suave), en el panel de marca de autenticación (`auth-brand-panel.tsx`) y centrado en las cabeceras móviles de `/login` y `/register` (`height={112}`); `<BrandMark />` integrado también dentro de la tarjeta protagonista de `LoadingScreen`.

3. **Paleta de colores del nuevo logo en toda la app**:
   - Morado real (`#6A0DB6`), coral zorro (`#FD5765`), amarillo mantequilla (`#FDE395`), crema (`#FEF7E4` / `#FDFBF7`) y ciruela oscuro (`#350343` / `#14061B`).
   - Actualizados los tokens claros y oscuros en `src/app/globals.css`, formularios/páginas de auth, `manifest.ts` (con tamaños explícitos `192×192` y `512×512` `purpose: "any"` + `maskable`), `layout.tsx` (`themeColor`), `public/offline.html`, `public/sw.js` (`v8`) y `wrapped/share/[id]/opengraph-image.tsx`.

## Por qué

- Unificar toda la experiencia de **MyList** (pantalla de login, barra lateral, tarjetas de carga, favicon, PWA y modo claro/oscuro) alrededor del nuevo logo oficial del zorro sonriente y su paleta exacta de colores.
- Alinear el recorte inferior de las patas del zorro al borde real del ícono (`100 %` en íconos estándar / Apple Touch y `91,4 %` en adaptativos `maskable` de Android) para evitar una franja morada vacía que haga parecer que las patas flotan.

## Verificación

- Revisión visual directa de `public/logo-mylist-full.png`, `public/iconomylist.png`, `src/app/apple-icon.png`, `public/icon-maskable-512.png` y simulación de máscaras adaptativas Android (`82 %` squircle y `80 %` círculo).
- `pnpm biome check`, `pnpm test`, `pnpm typecheck`, `pnpm lint` y `pnpm build` en verde.
- Despliegue en Vercel (`origin/main`) y verificación en navegador sobre `/es/login` y `/es/library`.
