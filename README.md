# Pristino

Plataforma de control preexportación y trazabilidad sanitaria para lotes de camarón. Integra captura móvil offline-first, cribado visual WSSV en el dispositivo, evidencia de laboratorio, reglas de mercado gobernadas, reportes inmutables, QR público y anclaje de integridad.

> **Revisión documental:** 23 de diciembre de 2026. Esta guía se contrastó con el código, las 10 migraciones, los perfiles Railway/Vercel/EAS, la app de Amplify Gen 3 y el APK Android build 17.
>
> **Estado:** demostración empresarial integral. El flujo técnico está implementado y los servicios web están desplegados, pero Pristino no constituye por sí solo un diagnóstico, certificado de laboratorio, aprobación regulatoria ni autorización de exportación.

## Entornos publicados

| Servicio | URL | Comprobación |
| --- | --- | --- |
| Dashboard — Amplify Gen 3 (producción) | [pristino-dashboard.amplify.app](https://pristino-dashboard.amplify.app) | Login, administración y visor de operaciones |
| Dashboard — Amplify Gen 3 (preview) | [preview-ujoh--pristino-dashboard.amplify.app](https://preview-ujoh--pristino-dashboard.amplify.app) | Última subida de trabajo |
| Dashboard — Vercel (anterior) | [pristino-dashboard.vercel.app](https://pristino-dashboard.vercel.app) | Login, administración y visor de operaciones |
| API | [pristino-production.up.railway.app](https://pristino-production.up.railway.app) | `GET /health` |
| Worker | [pristino-worker-production.up.railway.app](https://pristino-worker-production.up.railway.app) | `GET /health` |
| Reporte público | `/public/report/[hash]` en el dashboard | Documento de solo lectura en ES/EN/JA/ZH |
| APK Android | [Build 17 en Expo EAS](https://expo.dev/accounts/leiverlz1/projects/pristino/builds/b77f4e2c-9d70-4ad0-8491-d4cde29ea67c) | APK interno firmado, Expo SDK 57 |

> El APK build 17 incluye el modelo Teachable Machine, detección en vivo, galería y Copiloto con IA. El rediseño visual posterior (IBM Plex y nueva copia) requiere generar un build nuevo con EAS.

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
- Copiloto Pristino con IA vía backend: chat, dictado, respuestas habladas, selector de voz femenina o masculina y preferencias persistentes. Usa Groq (Llama 3.3) como proveedor principal, Gemini como respaldo y el motor de reglas local como último recurso.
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

### API y worker

- NestJS con guard JWT global, refresh rotativo, roles, Helmet, CORS, validación y rate limiting.
- Empresas, usuarios, lotes, fotos, inspecciones, sanidad, reglas, reportes y anclajes.
- AssistantModule: `POST /assistant/chat` autenticado que consulta Groq (principal) o Gemini (respaldo) y devuelve texto y acciones estructuradas.
- Storage autenticado en Cloudinary o bucket privado de Supabase.
- Webhook de laboratorio real opcional con HMAC sobre el cuerpo JSON exacto.
- Sandbox de laboratorio interno sin secretos ni servicios externos.
- Worker independiente que elimina sesiones expiradas o revocadas antiguas al iniciar y cada hora.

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
| `backend/apps/api` | NestJS 11, Prisma Client, PostgreSQL | API REST, auth, evidencia, reportes, storage y Copiloto |
| `backend/apps/worker` | NestJS 11 | Mantenimiento de sesiones y health operativo |
| `backend/libs/prisma` | Prisma 6 | Esquema, migraciones y seed inicial |
| `ml` | Python, TensorFlow Lite, Ultralytics | Preparación, validación y exportación de modelos |
| `marketing/higgsfield` | Higgsfield + render local | Material audiovisual de presentación |

El monorepo usa npm workspaces y Turborepo. Los límites de workspace son `apps/*`, `backend/apps/*` y `backend/libs/*`.

## Requisitos

- Node.js 24.x.
- npm 11.12.1.
- PostgreSQL compatible con el esquema de Prisma.
- Cloudinary (primario) o un proyecto Supabase con Storage (respaldo) para fotos y PDFs.
- Para la cadena completa de migraciones, un proyecto Supabase con Storage.
- Android Studio o dispositivo Android para desarrollo nativo.
- Cuenta Expo para generar APK con EAS.
- AWS CLI v2 con `amplifygen3` para desplegar el dashboard en Amplify.

## Instalación

```bash
npm ci
npm run prisma:generate
npm run prisma:validate
```

`DATABASE_URL` y `DIRECT_URL` son necesarias para los comandos Prisma. Los servicios Nest cargan `.env` desde el directorio de trabajo del paquete, no desde la raíz de forma garantizada; exporta variables o usa archivos locales ignorados dentro del workspace que ejecutes.

## Desarrollo

```bash
npm run dev             # actualmente ejecuta la tarea dev disponible del dashboard
npm run dev:api         # http://localhost:3001
npm run dev:worker      # http://localhost:3002
npm run dev:dashboard   # http://localhost:3000
npm run dev:mobile      # Expo / Metro
```

Para levantar el sistema completo en local, ejecuta API, worker, dashboard y Metro en terminales separadas con los comandos específicos anteriores.

Los clientes deben apuntar al API correcto:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001
EXPO_PUBLIC_API_URL=http://localhost:3001
```

Para un emulador Android, `localhost` representa al emulador. Usa `http://10.0.2.2:3001` si el API corre en el equipo anfitrión, o conserva el API Railway para pruebas integradas.

## Base de datos

```bash
npm run prisma:generate
npm run prisma:validate
npm run prisma:migrate:deploy
npm run prisma:seed
```

Las migraciones son la fuente de verdad. No uses `prisma db push` para desplegar cambios: no reproduce los triggers de inmutabilidad ni la configuración privada de Storage.

La migración `20260717001000_private_storage_bucket` usa tablas de Supabase Storage y no funciona contra PostgreSQL simple. `docker-compose.yml` es una ayuda local limitada, no una réplica de producción.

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

El perfil `preview` genera un APK interno, incrementa `versionCode` e inyecta el API Railway. TFLite y el reconocimiento de voz requieren una compilación nativa; **Expo Go no sirve para validar el análisis WSSV ni el dictado del Copiloto**. La síntesis de voz y el chat escrito conservan degradación controlada cuando un dispositivo no ofrece reconocimiento. EAS regenera el proyecto Android en Linux y no utiliza la carpeta `apps/mobile/android` generada localmente.

El APK build 17 (24 de julio de 2026) incluye el modelo Teachable Machine de 4 clases, detección en vivo, galería y Copiloto con IA. Las instalaciones por QR siguen siendo instalaciones externas a Google Play y Play Protect puede solicitar un análisis; no se debe pedir a usuarios o jurados que desactiven esa protección. Para distribución formal usa Google Play Internal Testing o producción.

## Despliegue

### Dashboard en AWS Amplify Gen 3

Configuración versionada en [`apps/dashboard/amplify.jsonc`](apps/dashboard/amplify.jsonc):

- App: `pristino-dashboard` (región `us-east-2`).
- Directorio raíz: `apps/dashboard`.
- Build: `npx @aws-amplifygen3/adapter-nextjs`, salida `.amplify`.
- Instalación: `npm ci` en la raíz del workspace.

La variable pública se administra con el CLI, no en el archivo:

```bash
aws amplifygen3 var set NEXT_PUBLIC_API_URL https://pristino-production.up.railway.app -e preview -e production --app pristino-dashboard
```

Despliegue desde la raíz del monorepo, indicando el subdirectorio del workspace:

```bash
aws amplifygen3 deploy --app pristino-dashboard --filter apps/dashboard
aws amplifygen3 deploy --app pristino-dashboard --filter apps/dashboard -e production
```

El archivo [`.amplifyignore`](.amplifyignore) excluye directorios pesados que el dashboard no necesita (`ml/`, `apps/mobile/android/`, `entregables/`, etc.) para que la subida no falle. Si el dominio del dashboard cambia, actualiza `CORS_ORIGINS` en el API y `PUBLIC_REPORT_BASE_URL`. El API debe permitir estos orígenes para que el login funcione en el navegador:

```env
CORS_ORIGINS=https://pristino-dashboard.amplify.app,https://preview-ujoh--pristino-dashboard.amplify.app,https://pristino-dashboard.vercel.app
```

URLs actuales: producción `https://pristino-dashboard.amplify.app` y preview `https://preview-ujoh--pristino-dashboard.amplify.app`.

### Otros servicios

- API Railway: `/railway.json`; aplica migraciones en `preDeployCommand`.
- Worker Railway: usar explícitamente `/railway-worker.json`; no aplica migraciones.
- Dashboard Vercel (anterior): Root Directory `apps/dashboard` y `NEXT_PUBLIC_API_URL` obligatoria.
- Mobile: EAS `preview` para APK interno; `production` queda reservado para distribución formal.

Consulta los README de [API](backend/apps/api/README.md), [worker](backend/apps/worker/README.md), [dashboard](apps/dashboard/README.md) y [mobile](apps/mobile/README.md) antes de cambiar variables o dominios.

## Documentación

- [Índice técnico](docs/README.md)
- [Sistema de diseño](DESIGN.md)
- [Producto](PRODUCT.md)
- [Gobernanza regulatoria](docs/REGULATORY_GOVERNANCE.md)
- [Laboratorio sandbox](docs/LABORATORY_SANDBOX.md)
- [ML y modelo integrado](ml/README.md)
- [Kit audiovisual](marketing/higgsfield/README.md)
