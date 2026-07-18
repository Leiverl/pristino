# @pristino/dashboard

Panel de operaciones de Pristino. Construido con Next.js App Router.

## Requisitos

- Node 24, npm 11
- API de Pristino desplegada y accesible

## Variables de entorno

| Variable | Descripción |
|---|---|
| `NEXT_PUBLIC_API_URL` | URL base del API (ej. `https://pristino-production.up.railway.app`) |

## Desarrollo

```bash
npm run dev:dashboard
```

Abre `http://localhost:3000`.

## Producción

Desplegado en Vercel. El API se conecta a Railway mediante `NEXT_PUBLIC_API_URL`.

## Estructura

- `src/app/page.tsx` — página principal embebe `DashboardShell`
- `src/app/login/page.tsx` — página de login embebe `DashboardShell`
- `src/app/public/report/[hash]/page.tsx` — visor público de reportes
- `src/components/dashboard-shell.tsx` — componente monolítico: login, CRUD, trazabilidad, reportes
- `src/lib/api-config.ts` — resuelve `NEXT_PUBLIC_API_URL`
