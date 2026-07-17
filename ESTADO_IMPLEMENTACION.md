# Estado De Implementacion

Actualizado: julio de 2026.

## Completado

- Monorepo npm + Turborepo.
- API NestJS con validacion global, Helmet, CORS y rate limiting.
- JWT de acceso, refresh rotativo, sesiones revocables y roles.
- Empresas, usuarios, lotes, fotos, inspecciones y reglas de mercado.
- Semaforo configurable para China, UE, EEUU y Japon.
- Confirmacion de laboratorio y webhook protegido.
- PDF, QR y visor publico.
- Trazabilidad sanitaria privada y resumen publico anonimizado.
- PoESig y anclaje Polygon configurable.
- Supabase PostgreSQL con esquema y reglas iniciales.
- Supabase Storage integrado cuando se cargue la service role key.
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

Falta cargar en Railway:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_STORAGE_BUCKET`

### Railway

El API está publicado en `https://pristino-production.up.railway.app`. El dashboard está publicado en `https://pristino-dashboard.vercel.app`. El worker queda pendiente y `railway-worker.json` define su build, start y healthcheck.

### Polygon

Para activarlo:

- `BLOCKCHAIN_METHOD=POLYGON`
- `POLYGON_RPC_URL`
- `POLYGON_PRIVATE_KEY`
- saldo POL en la wallet

Por defecto se usa `POESIG`, sin gas.

## Criterio De Honestidad

Pristino no presenta el cribado visual de metabisulfito como medicion quimica. El reporte debe mantener esta declaracion en demos, pilotos y produccion.
