# Guia Para Agentes De Pristino

Revision de contexto: 25 de julio de 2026. Si el codigo cambia despues de esta fecha, vuelve a contrastar las afirmaciones operativas antes de reutilizarlas.

## Fuentes De Verdad

- Este es un repositorio npm workspaces/Turborepo. Node 24, npm 11. Instala desde la raiz con `npm ci` y conserva `package-lock.json`.
- Workspaces: `apps/*`, `backend/apps/*`, `backend/libs/*`. `scripts/` y `ml/` no son paquetes del workspace y no tienen `package.json` propio.
- Prioriza configuracion ejecutable y codigo actual sobre la prosa. Los README son guias operativas, pero confirma siempre sus afirmaciones contra los scripts, controladores y configuracion versionados.
- `.env.example` enumera las variables compatibles. Nunca confirmes credenciales reales de base de datos, Cloudinary, Supabase, JWT, webhooks, PoESig o Polygon.

## Arquitectura

- `backend/apps/api/src/main.ts`: API REST NestJS 11. Autenticacion global; solo la omiten handlers con `@Public()`.
- `backend/apps/worker/src/main.ts`: proceso NestJS heredado; ya no se despliega. La limpieza de sesiones vencidas/revocadas se ejecuta dentro del API (`backend/apps/api/src/maintenance/maintenance.service.ts`) al arrancar y cada hora mientras el proceso siga vivo, porque Amplify Gen 3 no tiene cron.
- `backend/libs/prisma/schema.prisma`: solo esquema y herramientas PostgreSQL. API y worker importan `@prisma/client` directamente. Hay 10 migraciones hasta `20260724020000_laboratory_timestamp_precision`.
- `apps/dashboard/src/app`: Next.js 16 App Router. `src/app/public/report/[hash]/page.tsx` es el visor publico multiidioma (ES/EN/JA/ZH). No tiene suite de pruebas automatizada.
- `apps/mobile/index.ts` registra `App.tsx` monolitico (~5000+ lineas): tipos, temas, navegacion, vistas, API y componentes. Navegacion por estado (`AuthenticatedMode`), no Expo Router. 5 tabs: Resumen, Inspeccion, Sanidad, Expediente, Perfil.
- `apps/mobile/src/offline-queue.ts`: SQLite. `src/offline-queue.web.ts`: variante web. El `clientRequestId` es estable; no regenerar durante reintentos.
- `apps/mobile/src/ml/inference.ts`: consume `model-manifest.json`. `getInferenceAvailability()` retorna `available: false` hasta que ambos modelos esten `validated: true`.
- `ml/`: infraestructura no validada de entrenamiento/exportacion. Ningun modelo esta aprobado para inferencia en produccion.

## Preparacion Y Entorno

- Instalacion: `npm ci && npm run prisma:generate`. Nunca edites archivos Prisma generados dentro de `node_modules`.
- Los comandos Prisma requieren `DATABASE_URL` y `DIRECT_URL`. En PostgreSQL simple (sin Supabase), la migracion `20260717001000_private_storage_bucket` falla porque usa tablas de `storage.buckets`. Marcala como resuelta con `npx prisma migrate resolve --applied 20260717001000_private_storage_bucket --schema backend/libs/prisma/schema.prisma` y continua.
- API y worker llaman `ConfigModule.forRoot()` sin `envFilePath`. La busqueda depende del directorio de trabajo; los comandos de workspace no cargan `.env` raiz automaticamente. Exporta variables explicitamente o usa un `.env` local ignorado dentro del paquete.
- `npm run prisma:verify:fresh` lee `backend/libs/prisma/.env`, pero las variables ya exportadas tienen prioridad. Puede modificar `storage.buckets.pristino-files` global.
- Dashboard y mobile usan `https://pristino-api.amplify.app` (API en Amplify Gen 3) como endpoint productivo.
- Para ejecucion 100% local con PostgreSQL/pgAdmin: `GUIA_EJECUCION_LOCAL_PRISTINO.md`.
- `SWAGGER_ENABLED` solo se desactiva con la cadena exacta `false`. Cualquier otro valor (incluyendo vacio) lo activa.

## Comandos

- `npm run dev` no levanta todo el sistema. Usa terminales separadas: `npm run dev:api`, `npm run dev:worker`, `npm run dev:dashboard`, `npm run dev:mobile`.
- Replica CI: `npm ci && npm run prisma:generate && npm run prisma:validate && npm run lint && npm run typecheck && npm test && npm run build`.
- `npm run lint` desde la raiz usa `--fix`. Para revision sin cambios, invoca ESLint directamente.
- Ejecuta un script en un solo paquete: `npm run <script> --workspace @pristino/api`, `@pristino/worker`, `@pristino/dashboard`, `@pristino/mobile`.
- Prueba unitaria Nest especifica: `npm test --workspace @pristino/api -- --runTestsByPath src/semaphore/semaphore.service.spec.ts`. Equivalente para worker con `src/maintenance.service.spec.ts`.
- Las pruebas unitarias Nest usan mocks y no necesitan servicios reales. Las E2E requieren base migrada; CI no las ejecuta. La suite E2E del worker esta obsoleta.
- `npm run demo:seed`: ejecuta `scripts/seed-demo.mjs` contra `DEMO_API_BASE_URL`. Idempotente; solo necesita `DEMO_BOOTSTRAP_SECRET` cuando la base esta vacia.
- `npm run demo:reset`: llama `/demo/reset` (ADMIN), elimina registros operativos de empresa DEMO y reconstruye tres lotes. Operacion destructiva acotada; confirma el API destino.
- `npm run smoke:production`: crea datos y objetos reales. Exige `SMOKE_API_BASE_URL` explicita y confirmacion exacta del script. Ejecutar solo con autorizacion explicita.
- `npm run ml:test`: ejecuta pruebas Python del validador. `npm run ml:wssv:validate`: valida dataset WSSV.
- `npm run ops:readiness`: verifica health de API, worker y dashboard. Requiere `OPS_API_URL`, `OPS_WORKER_URL`, `OPS_DASHBOARD_URL`.
- `npm run field:verify -- <ruta>`: valida JSON de piloto de campo.
- Generar llaves PoESig locales: `node -e "const{generateKeyPairSync}=require('crypto');const{privateKey,publicKey}=generateKeyPairSync('ed25519');console.log('POESIG_PRIVATE_KEY_BASE64='+Buffer.from(privateKey.export({type:'pkcs8',format:'pem'})).toString('base64'));console.log('POESIG_PUBLIC_KEY_BASE64='+Buffer.from(publicKey.export({type:'spki',format:'pem'})).toString('base64'));"`
- Para development build nativa: `cd apps/mobile && npx expo run:android`. EAS build: `npx eas build --profile preview --platform android` desde `apps/mobile/`.

## Base De Datos Y Storage

- Las migraciones son autoritativas. No uses `prisma db push`: no reproduce triggers SQL de inmutabilidad de reportes ni anclajes.
- No edites migraciones ya aplicadas. Crea nueva con `npm run migrate:dev --workspace @pristino/prisma`, inspecciona su SQL, verifica.
- Docker Compose no equivale a produccion: no ejecuta migraciones, PostgreSQL simple no incluye Supabase Storage, y sus contextos de build no reproducen el build del workspace raiz.
- Storage: en Amplify el primario es Amazon S3 via integracion `pristino_storage` (`BUCKET_NAME`, `BUCKET_REGION`, URLs firmadas). Cloudinary y Supabase Storage siguen como fallbacks si faltan esas vars. Local `.uploads/` solo en `NODE_ENV=development`.
- Cloudinary errores comunes: HTTP 401/403 = credenciales incorrectas; el servicio redacta secretos en logs. Usa `cloudinary.utils.private_download_url(publicId, format, { resource_type: 'image', type: 'authenticated', expires_at })` para URLs firmadas.
- Storage guarda claves de objeto, nunca URLs firmadas. Los buckets productivos permanecen privados.
- `LAB_WEBHOOK_SECRET` y `LAB_ALLOWED_ACCREDITATIONS` no son obligatorios para arrancar el API. Sin ellos, el sandbox funciona pero el webhook real queda desactivado.

## Limites De Confianza E Integridad

- El guard JWT recarga usuario y `AuthSession` desde PostgreSQL en cada solicitud. No confies solo en claims JWT.
- Aislamiento multiempresa en servicios, no en RLS. `ADMIN` cruza empresas; los demas roles estan limitados a su `companyId`.
- Los clientes pueden enviar `MANUAL` o `MODEL_UNVALIDATED`, nunca autodeclarar `MODEL_VALIDATED`.
- Solo `SIGNED_WEBHOOK` reemplaza el cribado como evidencia de laboratorio confiable. `UNVERIFIED_MANUAL`, `MODEL_UNVALIDATED` y `SANDBOX` nunca habilitan GREEN.
- GREEN exige evidencia confiable y regla `APPROVED`, vigente y coherente con su snapshot.
- La verificacion HMAC del laboratorio firma `<timestamp>.<nonce>.<raw-json-body>`. Headers: `x-webhook-timestamp`, `x-webhook-nonce`, `x-webhook-signature: sha256=<hmac-hex>`. Conserva `NestFactory.create(AppModule, { rawBody: true })`; volver a serializar JSON rompe la verificacion.
- Los reportes son snapshots inmutables. `snapshotHash = sha256(JSON.stringify(snapshot))`, `pdfHash = sha256(pdf)`, `contentHash = sha256(snapshotHash + ":" + pdfHash)` para anclaje.
- QR contiene version, hash, fecha y URL publica. Anclaje via PoESig (sin gas, par Ed25519) o Polygon (requiere RPC, wallet, saldo POL).
- Las reglas de mercado predeterminadas son `UNAPPROVED`. No inventes `regulatoryVersion`, `sourceUrl` ni `effectiveAt`. La aprobacion caduca a 365 dias. Las fuentes permitidas estan limitadas por mercado (nhc.gov.cn, eur-lex.europa.eu, fda.gov, ecfr.gov, mhlw.go.jp, woah.org).
- Los reintentos mobile dependen de `clientRequestId` estable; despues de cargar la foto, conserva `photoId` antes de crear la inspeccion. No regeneres ninguno durante reintentos.
- La app bloquea en Expo los permisos `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `READ_PHONE_STATE` y `SYSTEM_ALERT_WINDOW`. No los reintroduzcas.

## Operaciones Peligrosas

- `npm run smoke:production` crea filas y objetos en el storage configurado. Ejecutalo solo con autorizacion explicita y destino verificado; una limpieza fallida puede dejar residuos.
- El arranque del worker modifica datos y falla si la limpieza inicial de sesiones falla. Manten una replica en produccion.
- `/health` del API y worker consulta `AuthSession`; permanecera degradado hasta que las migraciones creen esa tabla.
- El registro del primer admin requiere `x-bootstrap-secret`; las interfaces de dashboard y mobile no envian ese header. Elimina `BOOTSTRAP_SECRET` despues del bootstrap.
- `npm run prisma:verify:fresh` puede modificar `storage.buckets.pristino-files`. Ejecutalo solo contra una base Supabase aprobada.
- La migracion `20260717001000_private_storage_bucket` no funciona contra PostgreSQL simple. En local, aplicar `prisma migrate resolve --applied`.

## Despliegue

- Todo se despliega en AWS Amplify Gen 3 (region `us-east-2`), sin Railway ni Vercel.
- Dashboard: app `pristino-dashboard`, config `apps/dashboard/amplify.jsonc`; deploy desde la raiz con `aws amplifygen3 deploy --app pristino-dashboard --filter apps/dashboard` (agregar `-e production` con confirmacion). `NEXT_PUBLIC_API_URL` se define con `aws amplifygen3 var set` por entorno.
- API: app `pristino-api`, config `backend/apps/api/amplify.jsonc`; adapter Node (`scripts/amplify-build.mjs` + copia del wasm de Prisma). Deploy con `aws amplifygen3 deploy --app pristino-api --filter backend/apps/api`. Usa Supabase PostgreSQL, S3 (`pristino_storage`) y Bedrock (`pristino_ai`).
- No existe backend administrado de Amplify para `pristino-api` por limite de backends de la cuenta; las migraciones productivas se aplican desde `backend/apps/api/migrations` contra Supabase. No ejecutes `prisma migrate deploy` contra Supabase.
- Si cambia el dominio del dashboard, actualiza `CORS_ORIGINS` y `PUBLIC_REPORT_BASE_URL` en la app `pristino-api` y redeploya.
- El APK movil usa `EXPO_PUBLIC_API_URL=https://pristino-api.amplify.app` en `apps/mobile/eas.json` y `defaultMobileApiUrl`; requiere rebuild EAS para tomar cambios de URL/fuentes.
- EAS: proyecto `@leiverlz1/pristino`. Build 16 finalizado: `55e27fd9-2d86-400b-9022-7c84f2651164`. `eas.json` usa `autoIncrement: true` en preview. `apps/mobile/android/` esta excluido del repo; EAS regenera Android en Linux.
- Para APK por QR: Play Protect puede analizarlo. No documentes ni implementes bypasses.
- Las URLs no deben contener `localhost`, valores separados por coma ni rutas concatenadas. `PUBLIC_REPORT_BASE_URL` acepta una sola URL.
