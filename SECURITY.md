# Seguridad — FINANZAS

Estado revisado por KAL SECURITY PRO (auditoría 2026-12-03).

## Hallazgos y cambios

- ⚠️ Repo **público**: cámbialo a privado (Settings → General → Danger Zone → Change visibility).
- Se añadieron cabeceras de seguridad en `vercel.json`.
- Pendiente: verificar en Supabase que todas las tablas tengan RLS (las migraciones del repo no incluyen las políticas base).

## Reglas KAL SECURITY (todas las apps)

- Ningún secreto (API keys, `service_role`, tokens) se sube a Git. Solo `.env.example` sin valores.
- Las claves de pago (Anthropic, API-Football, OpenAI…) solo se usan en el servidor, nunca con prefijo `NEXT_PUBLIC_` / `VITE_`.
- Toda ruta de servidor que gaste dinero o datos exige autenticación verificada en el servidor.
- Supabase: RLS activo en todas las tablas; la `anon key` es pública por diseño.
- Cabeceras HTTP de seguridad activas (HSTS, nosniff, frame-ancestors, Referrer-Policy).
- Si una clave se filtra: **rotarla primero** (borrarla del historial no basta).
- Integración futura: SDK de **KAL SECURITY PRO** (licencias firmadas Ed25519 validadas en servidor).

## Reportar una vulnerabilidad

Avisar en privado al propietario (KAL). No abrir issues públicos con detalles.
