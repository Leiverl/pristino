# Pristino

Plataforma de control preexportación y trazabilidad sanitaria para lotes de camarón. Integra captura móvil offline-first, cribado visual WSSV en el dispositivo, evidencia de laboratorio, reglas de mercado gobernadas, reportes inmutables, QR público y anclaje de integridad.

> **Revisión documental:** 24 de diciembre de 2026. Esta guía se contrastó con el código, las migraciones, los despliegues en AWS Amplify Gen 3 (dashboard y API), Supabase PostgreSQL, Amazon S3, Amazon Bedrock y el APK Android build 17.
>
> **Estado:** demostración empresarial integral. El flujo técnico está implementado y los servicios corren en AWS Amplify, pero Pristino no constituye por sí solo un diagnóstico, certificado de laboratorio, aprobación regulatoria ni autorización de exportación.

## Entornos publicados

| Servicio | URL | Comprobación |
| --- | --- | --- |
| Dashboard (Amplify, producción) | [pristino-dashboard.amplify.app](https://pristino-dashboard.amplify.app) | Login, administración y visor de operaciones |
| Dashboard (Amplify, preview) | [preview-ujoh--pristino-dashboard.amplify.app](https://preview-ujoh--pristino-dashboard.amplify.app) | Última subida de trabajo |
| API (Amplify, producción) | [pristino-api.amplify.app](https://pristino-api.amplify.app) | `GET /health` |
| API (Amplify, preview) | [preview-ptbk--pristino-api.amplify.app](https://preview-ptbk--pristino-api.amplify.app) | `GET /health` |
| Reporte público | [pristino-dashboard.amplify.app/public/report/[hash]](https://pristino-dashboard.amplify.app/public/report) | Documento de solo lectura en ES/EN/JA/ZH |
| Base de datos | Supabase PostgreSQL (Session pooler) | Migrada desde `backend/apps/api/migrations` |
| Almacenamiento | Amazon S3 `pristino-files-268439585551` | Integración Amplify `pristino_storage` |
| Copiloto (IA) | Amazon Bedrock + Groq | Integración Amplify `pristino_ai` |
| APK Android | [Build 17 en Expo EAS](https://expo.dev/accounts/leiverlz1/projects/pristino/builds/b77f4e2c-9d70-4ad0-8491-d4cde29ea67c) | APK interno firmado, Expo SDK 57 |

> El APK build 17 todavía apunta al API anterior. El código móvil ya usa `https://pristino-api.amplify.app`; genera un build nuevo con EAS para que el teléfono use la API en Amplify.

## Credenciales de demostración

| Rol | Correo | Contraseña |
| --- | --- | --- |
| Administrador | `administrador@gmail.com` | `Admin123!` |
| Supervisor | `supervisor@gmail.com` | `Supervisor123!` |
| Importador | `importador@gmail.com` | `Importador123!` |

Estas cuentas pertenecen exclusivamente al entorno DEMO. Deben eliminarse o rotarse antes de cualquier piloto con datos reales.

## Qué incluye

### Mobile

- Cinco secciones: Resumen, Inspección, Sanidad, Expediente y Perfil.
- Reglas de mercado consultables desde Perfil para no sobrecargar el expediente.
- Captura con cámara, persistencia local y sincronización con identificadores idempotentes.
- Cola SQLite aislada por usuario, empresa y origen del API.
- Cámara Expo a pantalla completa, revisión antes de confirmar la evidencia y análisis WSSV local de la foto confirmada.
- Modelo **Teachable Machine** TFLite (float32, `224x224`, 4 clases: `sano`, `Branquias Negras`, `WSSV`, `WSSV y Branquias Negras`) con probabilidades locales.
- Detección en vivo sobre la vista de cámara (predicción aproximada cada 800 ms) y selección de fotos desde la galería con `expo-image-picker`.
- Resultado editable y fallback manual cuando el runtime o la predicción no están disponibles.
- Procedencia `MODEL_UNVALIDATED`; nunca se registra como modelo científicamente validado.
- Copiloto Pristino con IA vía backend: chat, dictado, respuestas habladas, selector de voz femenina o masculina y preferencias persistentes. Usa Bedrock (Amazon Nova Lite) como proveedor principal, Groq como respaldo y el motor de reglas local como último recurso.
- Consultas sobre lote activo, semáforos, laboratorio, sanidad, reportes y cola offline, con navegación por instrucciones.
- Consulta contextual con cambio seguro de lote y preparación por texto o voz de borradores de inspección y sanidad; el usuario siempre revisa y confirma antes de guardar.
- Identidad visual "registro de campo": IBM Plex Sans/Mono, paleta papel-tinta y tema claro/oscuro.
- Accesos DEMO visibles en login para Administrador, Supervisor e Importador.
- Permisos Android reducidos a las capacidades necesarias; almacenamiento legado, lectura del teléfono y superposición de pantalla se bloquean en la configuración Expo.
- Notificaciones temporales, estados de carga y diseño responsivo para Android y web de desarrollo.

### Dashboard

- Resumen operativo, lotes, inspecciones, evidencia, mercados y administración.
- Accesos DEMO en el login, toasts operativos y diseño responsivo de la evidencia.
- Gestión multiempresa con acceso transversal solo para `ADMIN`.
- Aprobación y revocación trazable de versiones regulatorias.
- Simulación de laboratorio ficticio para metabisulfito y WSSV.
- Generación, consulta, supersesión y anclaje de reportes.
- Visor público multiidioma ES/EN/JA/ZH que se renderiza siempre como documento en papel claro.
- Tipografía IBM Plex Sans/Mono/Serif cargada con `next/font`.

### API

- NestJS con guard JWT global, refresh rotativo, roles, Helmet, CORS, validación y rate limiting.
- Empresas, usuarios, lotes, fotos, inspecciones, sanidad, reglas, reportes y anclajes.
- AssistantModule: `POST /assistant/chat` autenticado que consulta Bedrock (principal), Groq o Gemini (respaldos) y devuelve texto y acciones estructuradas.
- Prisma 6 con `engineType = "client"` y `@prisma/adapter-pg`; en Amplify la conexión viene de `DATABASE_URL` (Supabase Session pooler).
- Storage autenticado en Amazon S3 con URLs firmadas; Cloudinary y Supabase Storage siguen como respaldos si se configuran.
- Webhook de laboratorio real opcional con HMAC sobre el cuerpo JSON exacto.
- Sandbox de laboratorio interno sin secretos ni servicios externos.
- Limpieza de sesiones expiradas o revocadas integrada en el API (al arrancar y cada hora mientras el proceso sigue vivo). Ya no se despliega el worker independiente.

## Diseño y documentación de producto

- [`DESIGN.md`](DESIGN.md): sistema visual "registro de campo", tokens de color, tipografía, superficies y reglas de movimiento.
- [`PRODUCT.md`](PRODUCT.md): usuarios, propósito, contexto operativo, límites de confianza y principios de producto.

## Límites de confianza

- Una foto puede apoyar un **cribado**, pero no confirma WSSV ni mide metabisulfito.
- El modelo incluido en el APK no tiene validación científica externa ni licencia comercial resuelta.
- Solo `SIGNED_WEBHOOK` con expediente estructurado y laboratorio permitido se considera evidencia analítica productiva.
- `UNVERIFIED_MANUAL`, `MODEL_UNVALIDATED` y `SANDBOX` nunca habilitan confianza analítica.
- GREEN requiere evidencia confiable y una regla de mercado `APPROVED`, vigente y coherente con su revisión.
- La aprobación dentro de Pristino documenta una revisión interna; no sustituye asesoría jurídica ni decisiones de la autoridad.
- Cada reporte es un snapshot inmutable. Los cambios posteriores generan una nueva versión y superseden la anterior.

## Arquitectura

| Ruta | Tecnología | Responsabilidad |
| --- | --- | --- |
| `apps/mobile` | Expo 57, React Native 0.86, React 19 | Captura, TFLite, SQLite y operación móvil |
| `apps/dashboard` | Next.js 16, React 19, Tailwind CSS 4 | Operaciones web, visor público y hosting Amplify |
| `backend/apps/api` | NestJS 11, Prisma Client, PostgreSQL | API REST, auth, evidencia, reportes, storage y Copiloto; hosting Amplify Node adapter |
| `backend/apps/worker` | NestJS 11 | Código heredado del worker; no se despliega |
| `backend/libs/prisma` | Prisma 6 | Esquema, migraciones locales y seed |
| `ml` | Python, TensorFlow Lite, Ultralytics | Preparación, validación y exportación de modelos |
| `marketing/higgsfield` | Higgsfield + render local | Material audiovisual de presentación |

El monorepo usa npm workspaces y Turborepo. Los límites de workspace son `apps/*`, `backend/apps/*` y `backend/libs/*`.

## Requisitos

- Node.js 24.x.
- npm 11.12.1.
- Proyecto Supabase con PostgreSQL 17 (Session pooler para la API en Amplify).
- Cuenta AWS con permisos para Amplify Gen 3, IAM, S3 y Bedrock.
- AWS CLI v2 con `amplifygen3` para desplegar dashboard y API.
- Android Studio o dispositivo Android para desarrollo nativo.
- Cuenta Expo para generar APK con EAS.

## Instalación

```bash
npm ci
npm run prisma:generate
npm run prisma:validate
```

`DATABASE_URL` y `DIRECT_URL` son necesarias para los comandos Prisma locales. Los servicios Nest cargan `.env` desde el directorio de trabajo del paquete, no desde la raíz de forma garantizada; exporta variables o usa archivos locales ignorados dentro del workspace que ejecutes.

## Desarrollo

```bash
npm run dev:api         # http://localhost:3001
npm run dev:dashboard   # http://localhost:3000
npm run dev:mobile      # Expo / Metro
```

El worker (`npm run dev:worker`) existe solo como referencia histórica; la limpieza de sesiones ya corre dentro del API.

Los clientes deben apuntar al API local:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001
EXPO_PUBLIC_API_URL=http://localhost:3001
```

Para un emulador Android, `localhost` representa al emulador. Usa `http://10.0.2.2:3001` si el API corre en el equipo anfitrión.

## Base de datos y migraciones

Desarrollo local con Prisma:

```bash
npm run prisma:generate
npm run prisma:validate
npm run prisma:migrate:deploy
npm run prisma:seed
```

Producción usa Supabase PostgreSQL. El esquema se aplicó desde los archivos SQL de [`backend/apps/api/migrations`](backend/apps/api/migrations), que incluyen triggers de inmutabilidad y una migración final que habilita RLS sin exponer tablas al Data API. La tabla `_prisma_migrations` de Supabase quedó de un respaldo anterior; para cambios en Supabase agrega un archivo nuevo en `backend/apps/api/migrations` y aplícalo directamente, no ejecutes `prisma migrate deploy` contra esa base.

La migración `20260717001000_private_storage_bucket` usa tablas de Supabase Storage y no se incluyó en el conjunto de Amplify/Supabase porque el almacenamiento productivo es S3. `docker-compose.yml` es una ayuda local limitada, no una réplica de producción.

## Calidad

Replica CI desde la raíz:

```bash
npm run prisma:generate
npm run prisma:validate
npm run lint
npm run typecheck
npm test
npm run ml:test
npm run build
```

Las pruebas unitarias de API y worker usan mocks. Las E2E, la verificación de migraciones desde cero y el smoke productivo requieren infraestructura real y no forman parte de la ejecución normal de CI.

## Datos DEMO y smoke

```bash
npm run demo:seed
npm run demo:reset
```

Ambos comandos exigen `DEMO_API_BASE_URL`. `demo:seed` es idempotente; `demo:reset` elimina primero los registros operativos de la empresa DEMO y reconstruye los tres escenarios. Revisa el destino antes de ejecutarlos.

`npm run smoke:production` crea datos y objetos reales. Exige `SMOKE_API_BASE_URL` y la frase exacta de confirmación solicitada por el script; debe ejecutarse primero en staging y solo con autorización expresa.

## APK Android

```bash
cd apps/mobile
npx eas build --profile preview --platform android
```

El perfil `preview` genera un APK interno, incrementa `versionCode` e inyecta `https://pristino-api.amplify.app` (configurado en `apps/mobile/eas.json`). TFLite y el reconocimiento de voz requieren una compilación nativa; **Expo Go no sirve para validar el análisis WSSV ni el dictado del Copiloto**. La síntesis de voz y el chat escrito conservan degradación controlada cuando un dispositivo no ofrece reconocimiento. EAS regenera el proyecto Android en Linux y no utiliza la carpeta `apps/mobile/android` generada localmente.

El APK build 17 incluye el modelo Teachable Machine de 4 clases, detección en vivo, galería y Copiloto con IA, pero apunta al API anterior. Hay que generar un build nuevo para usar la API en Amplify y el rediseño visual con IBM Plex. Las instalaciones por QR siguen siendo instalaciones externas a Google Play y Play Protect puede solicitar un análisis; no se debe pedir a usuarios o jurados que desactiven esa protección. Para distribución formal usa Google Play Internal Testing o producción.

## Despliegue en AWS Amplify Gen 3

Todo corre en la cuenta AWS actual (región `us-east-2`). No se usa Railway ni Vercel para los servicios productivos.

### Dashboard (`pristino-dashboard`)

Configuración en [`apps/dashboard/amplify.jsonc`](apps/dashboard/amplify.jsonc):

- App: `pristino-dashboard`.
- Directorio raíz: `apps/dashboard`.
- Build: `npx @aws-amplifygen3/adapter-nextjs`, salida `.amplify`.
- Instalación: `npm ci` en la raíz del workspace.

```bash
aws amplifygen3 var set NEXT_PUBLIC_API_URL https://pristino-api.amplify.app --app pristino-dashboard -e production
aws amplifygen3 var set NEXT_PUBLIC_API_URL https://preview-ptbk--pristino-api.amplify.app --app pristino-dashboard -e preview
aws amplifygen3 deploy --app pristino-dashboard --filter apps/dashboard
aws amplifygen3 deploy --app pristino-dashboard --filter apps/dashboard -e production
```

URLs: producción `https://pristino-dashboard.amplify.app` y preview `https://preview-ujoh--pristino-dashboard.amplify.app`.

### API (`pristino-api`)

Configuración en [`backend/apps/api/amplify.jsonc`](backend/apps/api/amplify.jsonc):

- App: `pristino-api`.
- Directorio raíz: `backend/apps/api`.
- Instalación: `npm ci --include=dev --workspaces=false` (dependencias locales del paquete; `backend/apps/api/package-lock.json` es el lockfile propio).
- Build: `node scripts/amplify-build.mjs` (compila con Prisma `engineType=client`, empaqueta con `@aws-amplifygen3/adapter-nodejs` y copia el runtime wasm de Prisma al bundle).
- Integraciones: `pristino_storage` (S3) y `pristino_ai` (Bedrock, `us.amazon.nova-lite-v1:0`).

Variables en Amplify (las secretas se cargan con `--secret` por stdin):

```text
NODE_ENV=production
DATABASE_URL=<Supabase Session pooler URI con uselibpqcompat=true&sslmode=require>
JWT_SECRET, JWT_REFRESH_SECRET, BOOTSTRAP_SECRET, LAB_WEBHOOK_SECRET
POESIG_PRIVATE_KEY_BASE64, POESIG_PUBLIC_KEY_BASE64
PUBLIC_REPORT_BASE_URL=https://pristino-dashboard.amplify.app/public/report
CORS_ORIGINS=https://pristino-dashboard.amplify.app,https://preview-ujoh--pristino-dashboard.amplify.app,http://localhost:3000
SWAGGER_ENABLED=false
BLOCKCHAIN_METHOD=POESIG
GROQ_API_KEY=<opcional>
```

`BUCKET_NAME`, `BUCKET_REGION`, `BEDROCK_REGION` y `BEDROCK_MODEL_ID` los inyectan las integraciones. El archivo `.env.supabase.local` es local e ignorado por git; nunca se sube.

```bash
aws amplifygen3 deploy --app pristino-api --filter backend/apps/api
aws amplifygen3 deploy --app pristino-api --filter backend/apps/api -e production
```

URLs: producción `https://pristino-api.amplify.app` y preview `https://preview-ptbk--pristino-api.amplify.app`.

### Notas operativas

- [`.amplifyignore`](.amplifyignore) excluye directorios pesados (`ml/`, `apps/mobile/android/`, `entregables/`, etc.) de la subida. No excluir `backend/apps/api/scripts/`.
- Si el dominio del dashboard cambia, actualiza `CORS_ORIGINS` en el API y `PUBLIC_REPORT_BASE_URL`, y vuelve a desplegar el API.
- La app `pristino-api` no usa backend administrado de Amplify por el límite de backends de la cuenta; la base es Supabase.
- `GROQ_API_KEY` es opcional; sin ella el Copiloto usa Bedrock y, si Bedrock falla o agota cuota, el motor de reglas local.

Consulta los README de [API](backend/apps/api/README.md), [dashboard](apps/dashboard/README.md) y [mobile](apps/mobile/README.md) antes de cambiar variables o dominios.

## Documentación

- [Índice técnico](docs/README.md)
- [Sistema de diseño](DESIGN.md)
- [Producto](PRODUCT.md)
- [Gobernanza regulatoria](docs/REGULATORY_GOVERNANCE.md)
- [Laboratorio sandbox](docs/LABORATORY_SANDBOX.md)
- [ML y modelo integrado](ml/README.md)
- [Kit audiovisual](marketing/higgsfield/README.md)
