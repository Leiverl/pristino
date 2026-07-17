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
npm install && npm run prisma:generate && npm run build --workspace @pristino/api
```

Start command:

```bash
npm run start:prod --workspace @pristino/api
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
JWT_SECRET=
JWT_REFRESH_SECRET=
CORS_ORIGINS=https://tu-dashboard.com,https://tu-app-expo-web.com
PUBLIC_REPORT_BASE_URL=https://tu-dashboard.com/public/report
LAB_WEBHOOK_SECRET=
BLOCKCHAIN_METHOD=POESIG
BLOCKCHAIN_PRIVATE_KEY=
SUPABASE_URL=https://tu-proyecto.supabase.co
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_STORAGE_BUCKET=pristino-files
SWAGGER_ENABLED=true
PORT=3001
API_PORT=3001
```

## 4. Aplicar Esquema En Supabase

Antes de abrir produccion:

```bash
npm install
npm run prisma:generate
npm run prisma:push
```

## 5. Flujo Recomendado

1. Crear proyecto Supabase.
2. Cargar `DATABASE_URL` y `DIRECT_URL` en Railway.
3. Desplegar API con Railway.
4. Railway ejecuta `npm run prisma:push` como pre-deploy.
5. Probar `GET /health`.
6. Crear el primer admin con `POST /auth/register`.

## 6. Estado Actual Del Proyecto

Ya preparado para:

- auth JWT
- companies, users, lots
- photos, inspections, market rules
- reports + QR
- public report page
- health records
- lab webhook
- PoESig base

## 7. Siguiente Paso Natural

Desplegar tambien el dashboard y apuntarlo a la URL publica del API.

Para servicios adicionales del mismo repositorio, configurar en Railway:

- Dashboard config path: `/railway-dashboard.json`
- Worker config path: `/railway-worker.json`
