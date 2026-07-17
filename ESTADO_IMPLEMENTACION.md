# Estado De Implementacion

Actualizado: julio de 2026.

## Completado

- Monorepo npm + Turborepo.
- API NestJS con validacion global, Helmet, CORS y rate limiting.
- JWT de acceso, refresh rotativo, principal canonico contra base de datos y roles.
- Empresas, usuarios, lotes, fotos, inspecciones y reglas de mercado.
- Semaforo conservador con precedencia de laboratorio y procedencia de evidencia.
- Confirmacion de laboratorio y webhook HMAC con timestamp, nonce e idempotencia.
- PDF, QR, snapshot inmutable, hash del PDF y visor publico.
- Trazabilidad sanitaria privada y resumen publico anonimizado.
- PoESig Ed25519 verificable con clave publica y anclaje Polygon configurable.
- Supabase PostgreSQL con esquema y reglas iniciales.
- Supabase Storage privado con URLs firmadas y verificacion de configuracion.
- Dashboard administrativo.
- Mobile Expo con camara, subida multipart y cola SQLite offline.
- Worker de mantenimiento de sesiones.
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

Los reportes anteriores sin `snapshot` y `pdfHash` quedan marcados como legado
no verificable; no se reconstruyen con datos vivos.

### Railway

El API está publicado en `https://pristino-production.up.railway.app`. El dashboard está publicado en `https://pristino-dashboard.vercel.app`. El worker queda pendiente y `railway-worker.json` define su build, start y healthcheck.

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
