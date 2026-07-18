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
npm ci
npm run prisma:generate
npm run dev
```

Dashboard y mobile exigen una URL explicita mediante `NEXT_PUBLIC_API_URL` y
`EXPO_PUBLIC_API_URL`; no usan produccion como fallback.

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

Swagger queda desactivado por defecto en produccion.

El dashboard está preparado para Vercel. Ver `DEPLOY_VERCEL.md`.

Dashboard desplegado: `https://pristino-dashboard.vercel.app`

El avance y los insumos externos pendientes estan documentados en `ESTADO_IMPLEMENTACION.md`.

La aplicacion esta preparada para un piloto controlado de trazabilidad. La
puesta en uso de esta revision requiere versionar el release, aplicar su nueva
migracion, desplegar los tres servicios y ejecutar el smoke autorizado primero
en staging. Hasta aprobar reglas regulatorias y laboratorios, el sistema no
emite GREEN confiable.

## Limitacion Cientifica

El cribado visual de metabisulfito no sustituye analisis quimico. ML queda
aplazado y desactivado; los scripts incluidos son experimentales y requieren
datasets etiquetados y validacion independiente antes de habilitar inferencia.
