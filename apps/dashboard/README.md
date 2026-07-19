# @pristino/dashboard

Panel de operaciones de Pristino. Construido con Next.js 16 App Router. Administración de empresas, lotes, usuarios, inspecciones, reglas de mercado, reportes y trazabilidad con anclaje blockchain.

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

Abre `http://localhost:3000`. El API debe estar corriendo (puerto 3001 por defecto).

## Producción

Desplegado en Vercel. `NEXT_PUBLIC_API_URL` debe apuntar al API Railway. Si no se define, el dashboard usa el API de producción como fallback.

Secciones disponibles: Resumen, Lotes, Evidencia, Mercados, Administración (solo ADMIN).

## Visor público

`/public/report/[hash]` renderiza reportes inmutables con soporte multiidioma (es, en, ja, zh). Los datos se obtienen del API mediante `GET /public/reports/:hash`.

## Estructura

- `src/app/page.tsx` — página principal
- `src/app/login/page.tsx` — página de login
- `src/app/public/report/[hash]/page.tsx` — visor público de reportes
- `src/components/dashboard-shell.tsx` — componente principal: login, CRUD, trazabilidad, reportes, mercado
- `src/lib/api-config.ts` — resuelve `NEXT_PUBLIC_API_URL`
