# Pristino

Control pre-exportacion y trazabilidad sanitaria para lotes de camaron.

## Aplicaciones

- `apps/mobile`: Expo, captura e inspecciones offline-first.
- `apps/dashboard`: Next.js, administracion y visor publico de QR.
- `backend/apps/api`: NestJS REST API.
- `backend/apps/worker`: mantenimiento programado.
- `backend/libs/prisma`: esquema PostgreSQL compartido.
- `ml`: entrenamiento y exportacion de modelos.

## Desarrollo

```bash
npm install
npm run prisma:generate
npm run dev:api
npm run dev:dashboard
npm run dev:mobile
```

## Calidad

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Produccion

La base esta alojada en Supabase y el API esta preparado para Railway. Ver `DEPLOY_RAILWAY_SUPABASE.md`.

API desplegada: `https://pristino-production.up.railway.app`

Swagger: `https://pristino-production.up.railway.app/docs`

El dashboard está preparado para Vercel. Ver `DEPLOY_VERCEL.md`.

Dashboard desplegado: `https://pristino-dashboard.vercel.app`

El avance y los insumos externos pendientes estan documentados en `ESTADO_IMPLEMENTACION.md`.

## Limitacion Cientifica

El cribado visual de metabisulfito no sustituye analisis quimico. Los scripts ML incluidos requieren datasets etiquetados y validacion antes de habilitar inferencia automatica.
