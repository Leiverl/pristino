# Deploy Pristino En Railway + Supabase

## 1. Supabase

Crear un proyecto Postgres en Supabase y copiar dos cadenas:

- `DATABASE_URL`: usar la conexion pooled.
- `DIRECT_URL`: usar la conexion directa.

Ejemplo:

```env
DATABASE_URL=postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1&sslmode=require
DIRECT_URL=postgresql://postgres.[ref]:[password]@db.[ref].supabase.co:5432/postgres?sslmode=require
```

## 2. Railway

Este repo ya incluye `railway.json` en la raiz para desplegar el API desde el monorepo.

Build command:

```bash
npm run prisma:generate && npm run build --workspace @pristino/api
```

Start command:

```bash
NODE_ENV=production npm run start:prod --workspace @pristino/api
```

Healthcheck:

```text
/health
```

## 3. Variables De Entorno En Railway

Configurar al menos:

```env
DATABASE_URL=
DIRECT_URL=
NODE_ENV=production
NIXPACKS_NODE_VERSION=24
JWT_SECRET=
JWT_REFRESH_SECRET=
BOOTSTRAP_SECRET=
CORS_ORIGINS=https://pristino-dashboard.vercel.app,http://localhost:3000
PUBLIC_REPORT_BASE_URL=https://pristino-dashboard.vercel.app/public/report
LAB_WEBHOOK_SECRET=
BLOCKCHAIN_METHOD=POESIG
POESIG_PRIVATE_KEY_BASE64=
POESIG_PUBLIC_KEY_BASE64=
SUPABASE_URL=https://tu-proyecto.supabase.co
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_STORAGE_BUCKET=pristino-files
SWAGGER_ENABLED=false
PORT=3001
API_PORT=3001
```

Crear `SUPABASE_STORAGE_BUCKET` previamente en Supabase con acceso privado
(`public: false`), limite de 10 MiB y MIME `image/jpeg`, `image/png` y
`application/pdf`. El API verifica esta configuracion y no crea ni vuelve
publico el bucket en tiempo de ejecucion.

## 4. Aplicar Esquema En Supabase

Antes de abrir produccion:

```bash
npm ci
npm run prisma:generate
npm run prisma:migrate:deploy
```

## 5. Flujo Recomendado

1. Crear proyecto Supabase.
2. Cargar `DATABASE_URL` y `DIRECT_URL` en Railway.
3. Desplegar API con Railway.
4. Railway ejecuta `npm run prisma:migrate:deploy` como pre-deploy.
5. Probar `GET /health`.
6. Crear el primer admin con `POST /auth/bootstrap` y el header
   `x-bootstrap-secret: <BOOTSTRAP_SECRET>`.
7. Eliminar `BOOTSTRAP_SECRET` de Railway despues de crear el primer admin.

## 6. Webhook De Laboratorio

El webhook requiere estos headers:

```text
x-webhook-timestamp: <epoch-seconds>
x-webhook-nonce: <uuid>
x-webhook-signature: sha256=<hmac-hex>
```

La firma se calcula con `LAB_WEBHOOK_SECRET` sobre los bytes exactos de:

```text
<timestamp>.<nonce>.<raw-json-body>
```

Solicitudes con mas de cinco minutos, firmas invalidas o nonces reutilizados
con otro payload son rechazadas.

## 7. Estado Actual Del Proyecto

Piloto desplegado con datos DEMO aislados en esquema `pristino_staging`.
Ya preparado para:

- auth JWT con refresh rotativo
- companies, users, lots
- photos, inspections, market rules
- semáforo conservador por mercado
- reports + QR + PDF firmado
- public report page multi-idioma (ES/EN/JA/ZH)
- health records
- lab webhook con HMAC
- PoESig Ed25519 verificable
- Polygon configurable
- expediente analítico estructurado e inmutable
- trazabilidad sanitaria privada y resumen público anonimizado
- cola offline SQLite en mobile
- worker de mantenimiento con limpieza de sesiones

## 8. Servicios Adicionales

El dashboard se despliega en Vercel siguiendo `DEPLOY_VERCEL.md`.

Para desplegar el worker en Railway, configurar el config path:

```text
/railway-worker.json
```

El worker productivo usa una sola replica y requiere `DATABASE_URL`,
`DIRECT_URL` y `NIXPACKS_NODE_VERSION=24`. Su readiness comprueba la tabla
`AuthSession` y expone el estado de la ultima limpieza.

La raiz fija Node 24 mediante `engines.node` y npm 11.12.1 mediante
`packageManager`; Nixpacks usa esas declaraciones durante la instalacion.
