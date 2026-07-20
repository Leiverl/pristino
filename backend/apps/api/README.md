# @pristino/api

API REST NestJS para Pristino. Procesa autenticación JWT, CRUD de lotes e inspecciones, semáforo de mercados, reportes inmutables, anclaje blockchain y webhook de laboratorio.

## Requisitos

- Node 24, npm 11
- PostgreSQL 15+ (Supabase)
- Cloudinary (storage de fotos y PDFs) o Supabase Storage como fallback

## Variables de entorno

Ver `.env.example` en la raíz del repositorio. Variables principales:

| Variable                    | Descripción                                               |
| --------------------------- | --------------------------------------------------------- |
| `DATABASE_URL`              | PostgreSQL con pooler (PgBouncer)                         |
| `DIRECT_URL`                | PostgreSQL sin pooler (migraciones)                       |
| `JWT_SECRET`                | Firma de access token (>= 32 caracteres)                  |
| `JWT_REFRESH_SECRET`        | Firma de refresh token (>= 32 caracteres)                 |
| `CORS_ORIGINS`              | Orígenes permitidos separados por coma                    |
| `PUBLIC_REPORT_BASE_URL`    | Base URL del visor público de reportes                    |
| `CLOUDINARY_CLOUD_NAME`     | Cloud name de Cloudinary                                  |
| `CLOUDINARY_API_KEY`        | API Key de Cloudinary                                     |
| `CLOUDINARY_API_SECRET`     | API Secret de Cloudinary                                  |
| `SUPABASE_URL`              | URL del proyecto Supabase (fallback si no hay Cloudinary) |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key de Supabase (fallback)                   |
| `SUPABASE_STORAGE_BUCKET`   | Bucket de Storage (fallback)                              |
| `LAB_WEBHOOK_SECRET`        | Secreto HMAC para webhook de laboratorio                  |
| `BOOTSTRAP_SECRET`          | Secreto para registro del primer admin                    |
| `BLOCKCHAIN_METHOD`         | `POESIG` o `POLYGON`                                      |

## Desarrollo

```bash
# Desde la raíz del monorepo
npm run dev:api

# O directamente
npm run start:dev
```

El servidor arranca en `http://localhost:3001`.

## Pruebas

```bash
# Unitarias
npm test --workspace @pristino/api

# Prueba específica
npm test --workspace @pristino/api -- --runTestsByPath src/semaphore/semaphore.service.spec.ts
```

Las pruebas unitarias simulan dependencias. Las E2E requieren base migrada.

## Endpoints principales

| Método   | Ruta                    | Acceso                         |
| -------- | ----------------------- | ------------------------------ |
| POST     | `/auth/login`           | Público                        |
| POST     | `/auth/refresh`         | Público                        |
| POST     | `/auth/logout`          | Autenticado                    |
| GET      | `/auth/me`              | Autenticado                    |
| POST     | `/auth/bootstrap`       | `x-bootstrap-secret`           |
| GET/POST | `/lots`                 | Autenticado                    |
| GET      | `/lots/:id/trace`       | Autenticado                    |
| POST     | `/inspections`          | Autenticado (ADMIN/SUPERVISOR) |
| POST     | `/lots/:id/report`      | Autenticado (ADMIN/SUPERVISOR) |
| GET      | `/reports/:id`          | Autenticado                    |
| POST     | `/reports/:id/anchor`   | Autenticado (ADMIN/SUPERVISOR) |
| GET      | `/public/reports/:hash` | Público                        |
| POST     | `/lab/webhook`          | Webhook firmado                |
| GET      | `/health`               | Público                        |

## Producción

Desplegado en Railway vía `/railway.json`. El predeploy ejecuta migraciones automáticamente.

Swagger desactivado por defecto en producción (variable `SWAGGER_ENABLED=false`).

`PUBLIC_REPORT_BASE_URL` acepta una sola URL y debe quedar exactamente como
`https://pristino-dashboard.vercel.app/public/report`. Solo `CORS_ORIGINS`
acepta varias URLs separadas por comas.

### Cloudinary en Railway

La carga se firma en el API con el SDK de Cloudinary; no usa ni necesita un
`upload preset`. Las tres variables deben pertenecer al mismo Product
Environment de Cloudinary y no deben incluir comillas:

```dotenv
CLOUDINARY_CLOUD_NAME=nombre-del-entorno
CLOUDINARY_API_KEY=clave-numerica
CLOUDINARY_API_SECRET=secreto-del-api
```

Tras cambiar una variable hay que volver a desplegar el servicio API. Si una
carga falla, la respuesta distingue credenciales rechazadas, archivo invalido
y limite temporal. Railway recibe el detalle tecnico bajo el contexto
`StorageService`, con API key y secret redactados.
