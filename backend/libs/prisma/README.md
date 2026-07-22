# Datos y migraciones de Pristino

Workspace Prisma 6 que define el esquema PostgreSQL compartido por el API y el worker. Las migraciones son la fuente de verdad de la base.

## Preparación

Desde la raíz del repositorio:

```bash
npm ci
npm run prisma:generate
npm run prisma:validate
```

`DATABASE_URL` es la conexión usada por los clientes en ejecución. `DIRECT_URL` es la conexión directa usada por migraciones y operaciones de esquema.

## Migraciones existentes

| Migración | Propósito |
| --- | --- |
| `20260716000000_baseline` | Modelo operativo inicial. |
| `20260717000000_integrity_hardening` | Restricciones y triggers de integridad. |
| `20260717001000_private_storage_bucket` | Bucket privado de Supabase Storage. |
| `20260717002000_evidence_trust_boundaries` | Procedencia y límites de confianza. |
| `20260718000000_structured_laboratory_evidence` | Evidencia analítica estructurada. |
| `20260719000000_regulatory_governance_and_lab_sandbox` | Gobernanza regulatoria y sandbox de laboratorio. |

## Cambios de esquema

No uses `prisma db push` para evolucionar una base compartida o productiva. `db push` no reproduce los triggers SQL de inmutabilidad de reportes y anclajes.

Para crear una migración nueva:

```bash
npm run migrate:dev --workspace @pristino/prisma
```

Después inspecciona el SQL generado y ejecuta:

```bash
npm run prisma:validate
npm run prisma:generate
npm run typecheck
npm test
```

No edites una migración que ya haya sido aplicada.

## Despliegue

```bash
npm run prisma:migrate:deploy
```

Railway ejecuta este comando en el predeploy del API. El worker no aplica migraciones.

La migración `20260717001000_private_storage_bucket` usa `storage.buckets` de Supabase. Por esa razón, la cadena completa no es compatible con el PostgreSQL simple de `docker-compose.yml`.

## Verificación desde cero

```bash
npm run prisma:verify:fresh
```

Este script lee explícitamente `backend/libs/prisma/.env`, aunque las variables ya exportadas tienen prioridad. Crea y elimina un esquema temporal de aplicación, pero la migración de Storage puede modificar la fila global `storage.buckets.pristino-files`; úsalo solo contra un proyecto Supabase aprobado para esa prueba.

## Datos demo

El seed Prisma y el seed vía API cumplen propósitos distintos:

```bash
npm run prisma:seed
npm run demo:seed
```

`prisma:seed` opera directamente sobre la base. `demo:seed` llama al API configurado, es idempotente y prepara la presentación sin necesitar el secreto de bootstrap cuando ya existe el administrador demo.

Nunca confirmes archivos `.env`, URLs con credenciales, service role keys ni secretos reales.
