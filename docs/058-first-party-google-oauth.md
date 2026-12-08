# 058 — Login directo con Google en dominio propio (`signInWithIdToken`)

**Fecha:** 2026-12-08

## Problema

Al usar `supabase.auth.signInWithOAuth({ provider: "google" })`, Supabase redirige el flujo OAuth a `https://<project-ref>.supabase.co/auth/v1/callback`, por lo que Google muestra el subdominio técnico de Supabase en la pantalla de consentimiento en lugar del dominio de MyList.

## Qué se implementó

- **Variables de entorno opcionales ([`src/lib/env/server.ts`](file:///home/antigravity/CamiloxX/MyList/src/lib/env/server.ts) y [`.env.local.example`](file:///home/antigravity/CamiloxX/MyList/.env.local.example))**:
  - Añadidas `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` (recortadas con `.trim()`) al esquema Zod del servidor.
  - Si alguna falta, [`signInWithGoogle`](file:///home/antigravity/CamiloxX/MyList/src/features/auth/actions.ts) mantiene automáticamente el respaldo actual mediante `supabase.auth.signInWithOAuth` para no interrumpir producción.
- **Módulo OAuth 2.0 / OIDC propio ([`google-oauth.ts`](file:///home/antigravity/CamiloxX/MyList/src/features/auth/google-oauth.ts))**:
  - Generación de PKCE `S256`, `state` anti-CSRF y `nonce` (enviando el digest SHA-256 hexadecimal a Google y guardando el `rawNonce` + `codeVerifier` en cookie `HttpOnly` de un solo uso para que Supabase GoTrue valide el `nonce` del `id_token`).
  - Intercambio de código en `https://oauth2.googleapis.com/token` devolviendo tanto `id_token` como `access_token` (necesario para verificar el claim `at_hash`).
  - Validación estricta de rutas internas mediante [`sanitizeInternalNextPath`](file:///home/antigravity/CamiloxX/MyList/src/features/auth/google-oauth.ts#L59), compartida también con [`src/app/auth/callback/route.ts`](file:///home/antigravity/CamiloxX/MyList/src/app/auth/callback/route.ts).
- **Endpoint de callback en dominio propio ([`api/auth/google/callback/route.ts`](file:///home/antigravity/CamiloxX/MyList/src/app/api/auth/google/callback/route.ts))**:
  - Valida `state` en tiempo constante, intercambia el código con Google, autentica la sesión en Supabase mediante `supabase.auth.signInWithIdToken`, limpia la cookie temporal y redirige al usuario a `/library`.
- **Feedback en pantalla de login y caché PWA**:
  - [`LoginForm`](file:///home/antigravity/CamiloxX/MyList/src/features/auth/components/login-form.tsx) muestra un aviso (`auth.errors.googleConnect`) si el callback redirige con `?error=oauth-failed` o `missing-code` y limpia el parámetro de la URL.
  - Versión del Service Worker actualizada a `v28` en [`public/sw.js`](file:///home/antigravity/CamiloxX/MyList/public/sw.js).

## Configuración requerida fuera del repositorio

1. En **Google Cloud Console → APIs y servicios → Credenciales**, abrir el mismo cliente OAuth web usado en Supabase y añadir `https://my-list-henna.vercel.app/api/auth/google/callback` (y el dominio personalizado cuando se conecte) en **URIs de redireccionamiento autorizados**.
2. En **Google Auth Platform → Branding**, configurar el nombre `MyList` y logo.
3. En **Vercel → Settings → Environment Variables**, agregar `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` con ese mismo par y redesplegar.
