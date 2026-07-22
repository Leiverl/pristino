# Worker de Pristino

Servicio NestJS 11 independiente que mantiene las sesiones de autenticación. No es un hilo interno del API y debe desplegarse como un servicio Railway separado.

## Comportamiento

- Ejecuta una limpieza al iniciar; si falla, el proceso no queda operativo.
- Repite la limpieza cada hora.
- Elimina sesiones vencidas.
- Elimina sesiones revocadas hace más de 30 días.
- Expone `/health` con estado de base y última ejecución.

## Configuración

Solo requiere conexión a la misma base migrada que usa el API:

```dotenv
DATABASE_URL=postgresql://...
WORKER_PORT=3002
```

Railway define `PORT`; `WORKER_PORT` es el fallback local. El worker no necesita JWT, storage, laboratorio, blockchain ni `DIRECT_URL` durante la ejecución.

## Desarrollo

Después de instalar y generar Prisma desde la raíz:

```bash
npm run dev:worker
```

Advertencia: el arranque modifica datos al limpiar sesiones. Usa una base de desarrollo, no una base compartida accidentalmente.

## Verificación

```bash
npm run typecheck --workspace @pristino/worker
npm test --workspace @pristino/worker
npm run build --workspace @pristino/worker
```

La prueba unitaria de `MaintenanceService` es la verificación rutinaria. La suite E2E heredada no representa correctamente el arranque actual y no debe usarse como señal principal.

## Railway

Configura el servicio con la ruta explícita [`railway-worker.json`](../../../railway-worker.json). Si Railway usa por error `railway.json`, desplegará el API en lugar del worker.

El worker no ejecuta migraciones: el predeploy del API debe terminarlas primero. Mantén una sola réplica mientras no exista coordinación distribuida para la limpieza.
