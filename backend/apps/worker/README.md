# @pristino/worker

Proceso de mantenimiento NestJS independiente para Pristino. No es un hilo en segundo plano del API, sino un servicio separado que elimina sesiones vencidas al iniciar y cada hora.

## Requisitos

- Node 24, npm 11
- PostgreSQL 15+
- Misma base que `@pristino/api`

## Variables de entorno

Requiere las mismas variables de base de datos que el API: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, etc.

## Desarrollo

```bash
# Desde la raíz del monorepo
npm run dev:worker
```

## Comportamiento

1. Al iniciar, elimina todas las sesiones cuya fecha de expiración ya pasó.
2. Programa una tarea recurrente cada hora para seguir limpiando sesiones vencidas.
3. Sirve un endpoint `/health` que consulta `AuthSession`.

## Producción

Desplegado en Railway vía `/railway-worker.json` (config path explícito para evitar que Railway use la configuración del API).

El worker NO ejecuta migraciones. Las tablas deben existir antes de su arranque.
