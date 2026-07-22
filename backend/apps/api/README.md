# API de Pristino

API REST de NestJS 11 para autenticación, operación multiempresa, lotes, inspecciones, evidencia, reglas de mercado, reportes inmutables y anclajes verificables.

## Responsabilidades

- Autenticar usuarios y validar la sesión persistida en cada solicitud.
- Aplicar roles y aislamiento por empresa en los servicios.
- Recibir fotografías y documentos en storage privado.
- Registrar cribado sanitario, confirmaciones manuales y resultados firmados de laboratorio.
- Calcular el semáforo conservador por mercado.
- Crear reportes PDF con snapshot, hashes, QR y supersesión.
- Anclar la relación `sha256(snapshotHash + ":" + pdfHash)` mediante PoESig o Polygon.

Todos los controladores requieren JWT salvo los handlers marcados con `@Public()`.

## Requisitos

- Node.js 24 y npm 11.
- PostgreSQL compatible con las migraciones de `@pristino/prisma`.
- Cloudinary o Supabase Storage para archivos privados.

Instala y genera Prisma desde la raíz:

```bash
npm ci
npm run prisma:generate
```

## Configuración

La referencia completa está en [`.env.example`](../../../.env.example). En producción son obligatorias:

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` | Conexión PostgreSQL de ejecución. |
| `JWT_SECRET` | Firma de access tokens; mínimo 32 caracteres. |
| `JWT_REFRESH_SECRET` | Firma de refresh tokens; mínimo 32 caracteres. |
| `CORS_ORIGINS` | Orígenes web permitidos, separados por comas. |
| `PUBLIC_REPORT_BASE_URL` | Base única del visor, sin hash final. |

También debe configurarse un proveedor completo de storage:

- Cloudinary: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` y `CLOUDINARY_API_SECRET`.
- Supabase: `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`; `SUPABASE_STORAGE_BUCKET` es opcional y usa `pristino-files` por defecto.

Y un método de anclaje:

- `BLOCKCHAIN_METHOD=POESIG`: requiere `POESIG_PRIVATE_KEY_BASE64` y `POESIG_PUBLIC_KEY_BASE64`.
- `BLOCKCHAIN_METHOD=POLYGON`: requiere `POLYGON_RPC_URL` y `POLYGON_PRIVATE_KEY`; `POLYGON_EXPLORER_URL` es opcional.

Variables adicionales:

| Variable | Comportamiento |
| --- | --- |
| `API_PORT` o `PORT` | Puerto; valor local predeterminado `3001`. |
| `DIRECT_URL` | Conexión directa usada por migraciones, no por el proceso normal. |
| `BOOTSTRAP_SECRET` | Autoriza únicamente la creación del primer administrador. |
| `LAB_WEBHOOK_SECRET` | Activa el webhook HMAC real; si existe debe tener 32 caracteres o más. |
| `LAB_ALLOWED_ACCREDITATIONS` | Lista `organismo:número` permitida para laboratorios reales. |
| `SWAGGER_ENABLED` | Swagger solo se desactiva con la cadena exacta `false`. |

El sandbox de laboratorio no necesita claves ni variables de laboratorio. Si `LAB_ALLOWED_ACCREDITATIONS` no está definida en producción, ningún laboratorio real queda autorizado.

`ConfigModule` carga `.env` según el directorio desde el que inicia el proceso. Para evitar configuraciones ambiguas, exporta las variables o coloca un `.env` ignorado dentro de este paquete al ejecutarlo directamente.

## Desarrollo

Desde la raíz:

```bash
npm run dev:api
```

El API queda en `http://localhost:3001` y Swagger, cuando está habilitado, en `/docs`.

## Rutas principales

| Método | Ruta | Acceso |
| --- | --- | --- |
| `POST` | `/auth/register` | Público; el primer admin requiere `x-bootstrap-secret`. |
| `POST` | `/auth/login`, `/auth/refresh`, `/auth/logout` | Público con límites de frecuencia donde corresponde. |
| `GET` | `/auth/me` | Autenticado. |
| `GET/POST/PATCH` | `/companies`, `/users`, `/lots` | Según rol y empresa. |
| `GET/POST` | `/inspections` | Según rol; usa `clientRequestId` idempotente. |
| `POST` | `/lots/:lotId/photos/upload` | Carga privada autenticada. |
| `GET` | `/lots/:lotId/trace` | Trazabilidad del lote. |
| `GET` | `/lots/:lotId/market-status` | Semáforo por mercado. |
| `GET/PATCH/POST` | `/market-rules/...` | Consulta, revisión, aprobación y revocación. |
| `POST` | `/lots/:lotId/report` | Genera un snapshot inmutable. |
| `GET` | `/reports/:id` | Reporte autenticado y URL firmada temporal. |
| `GET` | `/public/reports/:hash` | Verificación pública por hash. |
| `POST` | `/reports/:reportId/anchor` | Anclaje de hashes. |
| `POST` | `/webhooks/lab-result` | Resultado real firmado sobre los bytes originales. |
| `POST` | `/webhooks/lab-result/sandbox/:inspectionId/simulate` | Simulación interna autenticada. |
| `GET` | `/health` | Salud de API y base. |

## Confianza de evidencia

- El cliente puede enviar evidencia `MANUAL` o `MODEL_UNVALIDATED`, nunca autodeclarar `MODEL_VALIDATED`.
- Una confirmación `UNVERIFIED_MANUAL` no sustituye el cribado como evidencia analítica confiable.
- Solo un resultado `SIGNED_WEBHOOK`, con firma, acreditación y alcance válidos, se considera evidencia de laboratorio confiable.
- El color verde requiere evidencia suficiente y una regla regulatoria aprobada, verificada y vigente.
- Un reporte emitido no se edita: la evidencia nueva genera un reporte que supersede al anterior.

Consulta [gobernanza regulatoria](../../../docs/REGULATORY_GOVERNANCE.md) y [laboratorio sandbox](../../../docs/LABORATORY_SANDBOX.md).

## Verificación

```bash
npm run typecheck --workspace @pristino/api
npm test --workspace @pristino/api
npm run build --workspace @pristino/api
```

Las pruebas unitarias usan dobles y no requieren servicios reales. Las E2E sí necesitan una base migrada. El smoke productivo crea datos y objetos reales; ejecútalo únicamente bajo el procedimiento de [despliegue](../../../DEPLOY_RAILWAY_SUPABASE.md).

## Railway

El servicio API usa [`railway.json`](../../../railway.json). El predeploy aplica las migraciones antes del arranque; por eso Railway también necesita `DIRECT_URL`. No reutilices esta configuración para el worker.
