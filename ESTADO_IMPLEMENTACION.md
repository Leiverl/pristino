# Estado De Implementacion

Actualizado: julio de 2026.

## Completado

- Monorepo npm + Turborepo.
- API NestJS con validacion global, Helmet, CORS y rate limiting.
- JWT de acceso, refresh rotativo, principal canonico contra base de datos y roles.
- Empresas, usuarios, lotes, fotos, inspecciones y reglas de mercado.
- Semaforo conservador con precedencia de laboratorio y procedencia de evidencia.
- Reglas sin fuente/version regulatoria verificada quedan en amarillo.
- Confirmacion de laboratorio y webhook HMAC con timestamp, nonce e idempotencia.
- Procedencia firmada de laboratorio separada de entradas manuales no verificadas.
- PDF, QR, snapshot inmutable, hash del PDF y visor publico.
- Disclaimer cientifico versionado en snapshot, PDF y visor ES/EN/JA/ZH.
- Trazabilidad sanitaria privada y resumen publico anonimizado.
- PoESig Ed25519 verificable con clave publica y anclaje Polygon configurable.
- Supabase PostgreSQL con esquema y reglas iniciales.
- Supabase Storage privado con URLs firmadas y verificacion de configuracion.
- Dashboard administrativo.
- Mobile Expo con camara, subida multipart y cola SQLite offline.
- Worker de mantenimiento desplegado con readiness y limpieza observable.
- Pipeline reproducible para WSSV y metabisulfito.
- CI en GitHub Actions.
- Configuracion Railway.

## Requiere Insumo Externo

### Modelos ML

No se puede declarar deteccion real sin datasets validados.

- WSSV: fotos anotadas con bounding boxes y diagnostico de referencia.
- Metabisulfito: fotos con ppm confirmados por laboratorio.
- Validacion independiente antes de habilitar inferencia automatica.

La app mantiene entrada manual y marca los modelos como no validados.

### Supabase Storage

Debe verificarse en Railway:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_STORAGE_BUCKET`

El bucket `pristino-files` fue creado con `public: false`, limite de 10 MiB y
MIME restringidos. El API rechaza operaciones si Supabase informa que el
bucket es publico.

### Migracion De Integridad

La migracion esta versionada en
`backend/libs/prisma/migrations/20260717000000_integrity_hardening/migration.sql`.
Fue aplicada a Supabase y registrada en `_prisma_migrations` el 17 de julio de
2026. Prisma confirma que el esquema remoto no tiene diferencias pendientes.

La configuracion privada del bucket se versiona en
`backend/libs/prisma/migrations/20260717001000_private_storage_bucket/migration.sql`
y tambien fue aplicada a Supabase.

La migracion baseline `20260716000000_baseline` permite reconstruir el esquema
desde cero. `npm run prisma:verify:fresh` fue ejecutado correctamente contra un
esquema temporal aislado y confirmo cero diferencias con Prisma.

Los reportes anteriores sin `snapshot` y `pdfHash` quedan marcados como legado
no verificable; no se reconstruyen con datos vivos.

### Railway

El API esta publicado en `https://pristino-production.up.railway.app`, el
dashboard en `https://pristino-dashboard.vercel.app` y el worker en
`https://pristino-worker-production.up.railway.app`.

El smoke E2E de produccion valida Storage privado, procedencia, idempotencia,
webhook firmado, ausencia de verde con reglas no verificadas, snapshots,
hashes PDF, PoESig y visor publico. La limpieza posterior deja cero entidades
de prueba.

### Polygon

Para activarlo:

- `BLOCKCHAIN_METHOD=POLYGON`
- `POLYGON_RPC_URL`
- `POLYGON_PRIVATE_KEY`
- saldo POL en la wallet

Por defecto se usa `POESIG`, sin gas.

PoESig requiere un par Ed25519 codificado en base64:

- `POESIG_PRIVATE_KEY_BASE64`
- `POESIG_PUBLIC_KEY_BASE64`

## Criterio De Honestidad

Pristino no presenta el cribado visual de metabisulfito como medicion quimica. El reporte debe mantener esta declaracion en demos, pilotos y produccion.
