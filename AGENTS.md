# Guia Para Agentes De Pristino

## Fuentes De Verdad

- Prioriza la configuracion ejecutable y el codigo actual sobre la prosa. `PLAN_MAESTRO.md` es aspiracional y contiene herramientas y arquitectura obsoletas; los README de los paquetes API, worker y dashboard son plantillas de sus frameworks.
- Este es un repositorio npm workspaces/Turborepo. Usa Node 24 y npm 11 (la raiz declara `npm@11.12.1`), instala desde la raiz y conserva el `package-lock.json` raiz.
- Los limites de los workspaces son `apps/*`, `backend/apps/*` y `backend/libs/*`. `scripts/` y `ml/` de la raiz no son paquetes del workspace.

## Arquitectura

- `backend/apps/api/src/main.ts`: API REST NestJS. La autenticacion es global; solo la omiten los handlers marcados con `@Public()`.
- `backend/apps/worker/src/main.ts`: proceso de mantenimiento NestJS independiente, no un hilo en segundo plano del API. Elimina sesiones vencidas al iniciar y cada hora.
- `backend/libs/prisma/schema.prisma`: solo esquema y herramientas PostgreSQL compartidas. API y worker importan directamente el `@prisma/client` generado.
- `apps/dashboard/src/app`: dashboard con Next.js App Router. `src/app/public/report/[hash]/page.tsx` es el visor publico de reportes.
- `apps/mobile/index.ts` registra `App.tsx` monolítico (~4300 líneas): tipos, temas, navegación, vistas, API, cola y componentes en un solo archivo. La sincronización offline está en `src/offline-queue.ts`.
- La app mobile tiene 5 tabs en la barra inferior: Resumen, Inspección, Sanidad, Expediente y Perfil. El Perfil concentra datos de sesión, sincronización y cierre. La navegación es por estado (`AuthenticatedMode`), no por router.
- `ml/` contiene infraestructura no validada de entrenamiento y exportacion. Ningun modelo de este repositorio esta aprobado para inferencia en produccion.

## Preparacion Y Entorno

- Instalacion limpia: `npm ci` y despues `npm run prisma:generate`. Nunca edites archivos Prisma generados dentro de `node_modules`.
- Los comandos Prisma requieren `DATABASE_URL` y `DIRECT_URL`; los clientes en ejecucion usan `DATABASE_URL`, mientras que las migraciones y operaciones de esquema tambien necesitan la URL directa.
- API y worker llaman `ConfigModule.forRoot()` sin `envFilePath`. La busqueda de archivos de entorno depende del directorio de trabajo del proceso; los comandos normales de los workspaces no cargan automaticamente un `.env` raiz. Exporta las variables explicitamente o usa un `.env` local ignorado dentro del paquete que se ejecutara.
- `npm run prisma:verify:fresh` lee explicitamente `backend/libs/prisma/.env`, pero las variables ya exportadas tienen prioridad. `npm run smoke:production` no lee ningun archivo `.env`.
- `.env.example` enumera las variables compatibles. Nunca confirmes credenciales reales de base de datos, Supabase, JWT, webhooks, PoESig o Polygon.
- El dashboard usa el API Railway de produccion si falta `NEXT_PUBLIC_API_URL`; mobile inicializa su URL editable con el mismo endpoint productivo. Apunta ambos al API deseado antes de hacer pruebas locales de escritura.

## Comandos

- Ejecuta todos los procesos de desarrollo con `npm run dev`. Procesos individuales: `npm run dev:api`, `npm run dev:worker`, `npm run dev:dashboard` y `npm run dev:mobile`.
- Replica CI desde la raiz: `npm ci`, `npm run prisma:generate`, `npm run prisma:validate`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- `npm run lint` desde la raiz puede modificar archivos del API y worker porque sus scripts usan `eslint --fix`; para una revision sin cambios, invoca ESLint directamente sin `--fix`.
- Ejecuta un script en un solo paquete con `npm run <script> --workspace @pristino/api`, `@pristino/worker`, `@pristino/dashboard` o `@pristino/mobile`.
- Ejecuta una prueba unitaria Nest especifica, por ejemplo: `npm test --workspace @pristino/api -- --runTestsByPath src/semaphore/semaphore.service.spec.ts`.
- Equivalente para el worker: `npm test --workspace @pristino/worker -- --runTestsByPath src/maintenance.service.spec.ts`.
- El dashboard tiene scripts de lint, typecheck y build, pero no de pruebas. Mobile solo tiene typecheck; las pruebas raiz no verifican ninguna de esas aplicaciones.
- Las pruebas unitarias Nest simulan dependencias y no necesitan servicios reales. Las suites E2E inicializan Prisma real y requieren una base migrada; CI no ejecuta E2E, la verificacion de migraciones desde cero ni el smoke productivo.
- No uses la suite E2E del worker como verificacion rutinaria: esta obsoleta y el arranque del worker elimina sesiones inmediatamente.
- `npm run demo:seed` ejecuta `scripts/seed-demo.mjs` que siembra datos DEMO contra la API desplegada. Es idempotente; no necesita Bootstrap.

## Base De Datos Y Storage

- Las migraciones son autoritativas. No uses `npm run prisma:push` para modificar el esquema: las migraciones SQL instalan triggers de inmutabilidad de reportes y anclajes que `db push` no puede reproducir.
- No edites migraciones ya aplicadas. Crea una nueva con `npm run migrate:dev --workspace @pristino/prisma`, inspecciona su SQL y despues verifica esquema, cliente y pruebas relevantes.
- `20260717001000_private_storage_bucket` es especifica de Supabase: modifica `storage.buckets` y fija `pristino-files`. La cadena completa de migraciones no funciona contra el PostgreSQL simple de `docker-compose.yml`.
- `npm run prisma:verify:fresh` crea y elimina un esquema temporal de la aplicacion, pero la migracion de Storage aun puede actualizar la fila global `storage.buckets.pristino-files`. Ejecutalo solo contra una base Supabase aprobada explicitamente.
- Storage guarda claves de objetos, nunca URLs firmadas. Los buckets productivos permanecen privados y las lecturas usan URLs firmadas de corta duracion. Conserva las validaciones contra path traversal y los limites MIME/tamano de las cargas.
- Docker Compose no equivale a produccion: no ejecuta migraciones, PostgreSQL simple no incluye Supabase Storage y sus contextos de build por paquete no pueden reproducir de forma fiable el build del workspace raiz.

## Limites De Confianza E Integridad

- El guard JWT recarga el usuario y `AuthSession` desde PostgreSQL en cada solicitud. Conserva las comprobaciones de rol, empresa, estado activo y revocacion al cerrar sesion respaldadas por la base; no confies solo en claims JWT obsoletos.
- El aislamiento multiempresa se aplica en servicios, no mediante RLS de PostgreSQL. Conserva la autorizacion de empresa antes de leer registros hijos o crear URLs firmadas. `ADMIN` puede cruzar empresas; los demas roles estan limitados a su `companyId` actual en la base.
- Los clientes pueden enviar `MANUAL` o resultados de modelos no validados, pero nunca autodeclarar `MODEL_VALIDATED`. Entrenar o exportar correctamente no constituye validacion cientifica.
- El semaforo es deliberadamente conservador: un cribado adverso puede producir RED, pero GREEN exige evidencia confiable y metadatos regulatorios verificados y vigentes. Un resultado de laboratorio `UNVERIFIED_MANUAL` no es evidencia analitica confiable; solo `SIGNED_WEBHOOK` reemplaza el cribado como evidencia de laboratorio.
- Las reglas de mercado predeterminadas son deliberadamente no verificadas. No inventes `regulatoryVersion`, `sourceUrl` ni `effectiveAt`, y no relajes el comportamiento sin GREEN sin fuentes autorizadas y aprobacion explicita.
- La verificacion HMAC del laboratorio firma los bytes exactos de `<timestamp>.<nonce>.<raw-json-body>`. Conserva `NestFactory.create(AppModule, { rawBody: true })`; volver a serializar JSON rompe la verificacion y debilita este limite.
- Los reportes son snapshots inmutables, no vistas en vivo de lotes. El hash del snapshot, hash del PDF, enlace QR, supersesion y triggers de inmutabilidad son intencionales. Los cambios de evidencia subyacente deben superseder un reporte, nunca reescribir su evidencia congelada.
- Los anclajes vinculan `sha256(snapshotHash + ":" + pdfHash)`. Conserva esa relacion tanto en PoESig como en Polygon.
- Los reintentos mobile dependen de un UUID `clientRequestId` estable; despues de cargar la foto, conserva `photoId` antes de crear la inspeccion. No regeneres ninguno durante los reintentos.

## Operaciones Peligrosas

- `npm run smoke:production` exige `SMOKE_API_BASE_URL` explicita y la confirmacion exacta indicada por el script antes de crear filas y objetos Supabase. Ejecutalo solo con autorizacion explicita, un par base/API coincidente y verificado, y todos los secretos requeridos; una limpieza fallida puede dejar residuos productivos.
- El arranque del worker modifica datos y falla si la limpieza inicial de sesiones falla. Manten una replica en produccion salvo que se redisee deliberadamente la concurrencia de limpieza.
- `/health` del API y worker consulta `AuthSession`; permanecera degradado hasta que las migraciones creen esa tabla.
- El registro del primer admin requiere `x-bootstrap-secret`; las interfaces de registro del dashboard y mobile no envian ese header. Elimina `BOOTSTRAP_SECRET` despues del bootstrap, como esta documentado.

## Despliegue

- El API Railway usa `/railway.json` en la raiz; su comando predeploy aplica migraciones.
- El worker Railway debe usar explicitamente el config path `/railway-worker.json`. Si se omite, Railway usa la configuracion raiz del API y despliega el API dentro del servicio worker. La configuracion del worker no ejecuta migraciones.
- Vercel debe usar `apps/dashboard` como Root Directory y definir `NEXT_PUBLIC_API_URL`; despues de cambiar su dominio, actualiza `CORS_ORIGINS` y `PUBLIC_REPORT_BASE_URL` en el API.
- En produccion deben existir los secretos del API validados en `main.ts`; los secretos JWT y del webhook de laboratorio requieren al menos 32 caracteres. Swagger solo se desactiva si `SWAGGER_ENABLED` es exactamente la cadena `false`.
- APK mobile con EAS: `npx eas build --profile preview --platform android` desde `apps/mobile/`. El perfil `preview` usa `autoIncrement: true`, genera APK interno, e inyecta `EXPO_PUBLIC_API_URL`. Requiere `eas-cli` instalado globalmente y sesión iniciada.
