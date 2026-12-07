# 042 — Resiliencia en autenticación y protección de pósters en biblioteca

**Fecha:** 2026-12-06

## Qué se hizo

1. **Clasificación de errores de despliegue desactualizado (`src/features/auth/utils.ts`)**:
   - Se agregó `isStaleDeploymentError(error)` para detectar errores de *deployment skew* de Next.js (`Server Action ... was not found on the server`, `Failed to find Server Action`, `ChunkLoadError`) cuando una pestaña abierta o PWA instalada llama a una versión anterior tras un deploy en Vercel.

2. **Manejo explícito de errores en Server Actions y formularios de auth (`src/features/auth/`)**:
   - `src/features/auth/actions.ts`: `signIn`, `signUp` y `signInWithGoogle` ahora envuelven la comunicación con Supabase / `headers()` en `try/catch` devolviendo resultados `Result`-style (`networkError` / `unexpectedError` / `googleConnect`) en lugar de propagar excepciones crudas. `signOut` conserva su `redirect("/login")` sin captura.
   - `src/features/auth/components/{login-form,register-form,google-button}.tsx`: las transiciones (`startTransition`) ahora capturan fallos de red o de *Server Action* obsoleta: ante *deployment skew* muestran un aviso y recargan la página para tomar el bundle vigente; ante fallos de red muestran un toast claro sin tumbar la pantalla al error boundary.
   - `src/app/[locale]/(auth)/error.tsx`: si llega un error de *deployment skew* al boundary, el botón de reintentar fuerza `window.location.reload()` en lugar de re-renderizar en memoria el bundle viejo.
   - `src/i18n/messages/{es,en}.json`: añadidas las llaves `auth.errors.networkError`, `auth.errors.unexpectedError` y `auth.errors.appUpdatedReloading` con paridad exacta.

3. **Renovación de caché PWA (`public/sw.js`)**:
   - Subida de `VERSION` de `"v5"` a `"v6"` para invalidar cachés antiguos al activarse el nuevo despliegue.

4. **Protección de imágenes de póster (`next.config.ts`, `src/lib/image-domains.ts`, `poster-card.tsx`, `library-card.tsx`)**:
   - Permitido `img.anili.st` en `next.config.ts`.
   - `normalizePosterSrc` e `isNextImageOptimizable` validan las URLs guardadas en `media_items.poster_url` y usan `unoptimized` cuando un host externo no está en `remotePatterns`, evitando errores SSR al abrir `/library`.

## Por qué

- Si un usuario tenía abierta una pestaña antigua (o el panel local detenido tras migrar a despliegues en Vercel), cualquier intento de inicio de sesión lanzaba una excepción sin capturar dentro de `startTransition` (`Failed to find Server Action` o `TypeError: Failed to fetch`), disparando `(auth)/error.tsx` («Algo salió mal / Ocurrió un error inesperado. Vuelve a intentarlo.») sin recuperarse al pulsar Reintentar.
- Además, proteger las URLs externas de pósters evita posibles caídas SSR inmediatamente después de iniciar sesión al renderizar `/library`.

## Verificación

- `pnpm test` (incluyendo `tests/unit/auth-resilience.test.ts` e `i18n-parity.test.ts`).
- `pnpm typecheck`, `pnpm lint` y `pnpm build`.
- Despliegue en producción en Vercel (`origin/main`) y comprobación en navegador sobre `https://my-list-henna.vercel.app/es/login`.
