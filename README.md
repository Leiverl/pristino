# Pristino

Plataforma de control preexportacion y trazabilidad sanitaria para lotes de camaron. Integra captura movil offline-first, cribado WSSV local, evidencia de laboratorio, reglas de mercado gobernadas, reportes inmutables, QR publico y anclaje de integridad.

> **Estado:** demostracion empresarial integral. El flujo tecnico esta implementado y los servicios web estan desplegados, pero Pristino no constituye por si solo un diagnostico, certificado de laboratorio, aprobacion regulatoria ni autorizacion de exportacion.

## Entornos publicados

| Servicio | URL | Comprobacion |
| --- | --- | --- |
| Dashboard | [pristino-dashboard.vercel.app](https://pristino-dashboard.vercel.app) | Login, administracion y visor de operaciones |
| API | [pristino-production.up.railway.app](https://pristino-production.up.railway.app) | `GET /health` |
| Worker | [pristino-worker-production.up.railway.app](https://pristino-worker-production.up.railway.app) | `GET /health` |
| Reporte publico | `/public/report/[hash]` en el dashboard | Snapshot de solo lectura |
| APK Android | [Expo EAS](https://expo.dev/accounts/leiverlz1/projects/pristino/builds) | Perfil interno `preview` de la cuenta actual |

## Credenciales de demostracion

| Rol | Correo | Contrasena |
| --- | --- | --- |
| Administrador | `administrador@gmail.com` | `Admin123!` |
| Supervisor | `supervisor@gmail.com` | `Supervisor123!` |
| Importador | `importador@gmail.com` | `Importador123!` |

Estas cuentas pertenecen exclusivamente al entorno DEMO. Deben eliminarse o rotarse antes de cualquier piloto con datos reales.

## Que incluye

### Mobile

- Cinco secciones: Resumen, Inspeccion, Sanidad, Expediente y Perfil.
- Captura con camara, persistencia local y sincronizacion con identificadores idempotentes.
- Cola SQLite aislada por usuario, empresa y origen del API.
- Camara Expo a pantalla completa, revision antes de confirmar la evidencia y analisis WSSV local de la foto confirmada.
- Inferencia WSSV on-device con YOLO11n-cls TFLite, clasificacion binaria `224x224` y probabilidades locales.
- Resultado editable y fallback manual cuando el runtime o la prediccion no estan disponibles.
- Procedencia `MODEL_UNVALIDATED`; nunca se registra como modelo cientificamente validado.
- Copiloto Pristino contextual sin API de pago: chat, dictado, respuestas habladas repetibles, selector de voz femenina o masculina y preferencias persistentes.
- Consultas sobre lote activo, semaforos, laboratorio, sanidad, reportes y cola offline, con navegacion por instrucciones.
- Consulta contextual con cambio seguro de lote y preparacion por texto o voz de borradores de inspeccion y sanidad; el usuario siempre revisa y confirma antes de guardar.
- Identidad visual propia en icono de aplicacion, icono adaptativo y tematico de Android, favicon, encabezado y pantalla de inicio.
- Notificaciones temporales, estados de carga y diseno responsivo para Android y web de desarrollo.

### Dashboard

- Resumen operativo, lotes, inspecciones, evidencia, mercados y administracion.
- Gestion multiempresa con acceso transversal solo para `ADMIN`.
- Aprobacion y revocacion trazable de versiones regulatorias.
- Simulacion de laboratorio ficticio para metabisulfito y WSSV.
- Generacion, consulta, supersesion y anclaje de reportes.
- Visor publico multiidioma ES/EN/JA/ZH.

### API y worker

- NestJS con guard JWT global, refresh rotativo, roles, Helmet, CORS, validacion y rate limiting.
- Empresas, usuarios, lotes, fotos, inspecciones, sanidad, reglas, reportes y anclajes.
- Storage autenticado en Cloudinary o bucket privado de Supabase.
- Webhook de laboratorio real opcional con HMAC sobre el cuerpo JSON exacto.
- Sandbox de laboratorio interno sin secretos ni servicios externos.
- Worker independiente que elimina sesiones expiradas o revocadas antiguas al iniciar y cada hora.

## Limites de confianza

- Una foto puede apoyar un **cribado**, pero no confirma WSSV ni mide metabisulfito.
- El modelo incluido en el APK no tiene validacion cientifica externa ni licencia comercial resuelta.
- Solo `SIGNED_WEBHOOK` con expediente estructurado y laboratorio permitido se considera evidencia analitica productiva.
- `UNVERIFIED_MANUAL`, `MODEL_UNVALIDATED` y `SANDBOX` nunca habilitan confianza analitica.
- GREEN requiere evidencia confiable y una regla de mercado `APPROVED`, vigente y coherente con su revision.
- La aprobacion dentro de Pristino documenta una revision interna; no sustituye asesoria juridica ni decisiones de la autoridad.
- Cada reporte es un snapshot inmutable. Los cambios posteriores generan una nueva version y superseden la anterior.

## Arquitectura

| Ruta | Tecnologia | Responsabilidad |
| --- | --- | --- |
| `apps/mobile` | Expo 57, React Native 0.86, React 19 | Captura, TFLite, SQLite y operacion movil |
| `apps/dashboard` | Next.js 16, React 19, Tailwind CSS 4 | Operaciones web y visor publico |
| `backend/apps/api` | NestJS 11, Prisma Client, PostgreSQL | API REST, auth, evidencia, reportes y storage |
| `backend/apps/worker` | NestJS 11 | Mantenimiento de sesiones y health operativo |
| `backend/libs/prisma` | Prisma 6 | Esquema, migraciones y seed inicial |
| `ml` | Python, Ultralytics, TensorFlow Lite | Preparacion, validacion y exportacion de modelos |
| `marketing/higgsfield` | Higgsfield + render local | Material audiovisual de presentacion |

El monorepo usa npm workspaces y Turborepo. Los limites de workspace son `apps/*`, `backend/apps/*` y `backend/libs/*`.

## Requisitos

- Node.js 24.x.
- npm 11.12.1.
- PostgreSQL compatible con el esquema de Prisma.
- Para la cadena completa de migraciones, un proyecto Supabase con Storage.
- Android Studio o dispositivo Android para desarrollo nativo.
- Cuenta Expo para generar APK con EAS.

## Instalacion

```bash
npm ci
npm run prisma:generate
npm run prisma:validate
```

`DATABASE_URL` y `DIRECT_URL` son necesarias para los comandos Prisma. Los servicios Nest cargan `.env` desde el directorio de trabajo del paquete, no desde la raiz de forma garantizada; exporta variables o usa archivos locales ignorados dentro del workspace que ejecutes.

## Desarrollo

```bash
npm run dev             # actualmente ejecuta la tarea dev disponible del dashboard
npm run dev:api         # http://localhost:3001
npm run dev:worker      # http://localhost:3002
npm run dev:dashboard   # http://localhost:3000
npm run dev:mobile      # Expo / Metro
```

Para levantar el sistema completo en local, ejecuta API, worker, dashboard y Metro en terminales separadas con los comandos especificos anteriores.

Los clientes deben apuntar al API correcto:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001
EXPO_PUBLIC_API_URL=http://localhost:3001
```

Para un emulador Android, `localhost` representa al emulador. Usa `http://10.0.2.2:3001` si el API corre en el equipo anfitrion, o conserva el API Railway para pruebas integradas.

## Base de datos

```bash
npm run prisma:generate
npm run prisma:validate
npm run prisma:migrate:deploy
npm run prisma:seed
```

Las migraciones son la fuente de verdad. No uses `prisma db push` para desplegar cambios: no reproduce los triggers de inmutabilidad ni la configuracion privada de Storage.

La migracion `20260717001000_private_storage_bucket` usa tablas de Supabase Storage y no funciona contra PostgreSQL simple. `docker-compose.yml` es una ayuda local limitada, no una replica de produccion.

## Calidad

Replica CI desde la raiz:

```bash
npm run prisma:generate
npm run prisma:validate
npm run lint
npm run typecheck
npm test
npm run ml:test
npm run build
```

Las pruebas unitarias de API y worker usan mocks. Las E2E, la verificacion de migraciones desde cero y el smoke productivo requieren infraestructura real y no forman parte de la ejecucion normal de CI.

## Datos DEMO y smoke

```bash
npm run demo:seed
```

`demo:seed` es idempotente y opera contra el API configurado. Revisa el destino antes de ejecutarlo.

`npm run smoke:production` crea datos y objetos reales. Exige `SMOKE_API_BASE_URL` y la frase exacta de confirmacion solicitada por el script; debe ejecutarse primero en staging y solo con autorizacion expresa.

## APK Android

```bash
cd apps/mobile
npx eas build --profile preview --platform android
```

El perfil `preview` genera un APK interno, incrementa `versionCode` e inyecta el API Railway. TFLite y el reconocimiento de voz requieren una compilacion nativa; **Expo Go no sirve para validar el analisis WSSV ni el dictado del Copiloto**. La sintesis de voz y el chat escrito conservan degradacion controlada cuando un dispositivo no ofrece reconocimiento. EAS regenera el proyecto Android en Linux y no utiliza la carpeta `apps/mobile/android` generada localmente.

## Despliegue

- API Railway: `/railway.json`; aplica migraciones en `preDeployCommand`.
- Worker Railway: usar explicitamente `/railway-worker.json`; no aplica migraciones.
- Dashboard Vercel: Root Directory `apps/dashboard` y `NEXT_PUBLIC_API_URL` obligatoria.
- Mobile: EAS `preview` para APK interno; `production` queda reservado para distribucion formal.

Consulta los README de [API](backend/apps/api/README.md), [worker](backend/apps/worker/README.md), [dashboard](apps/dashboard/README.md) y [mobile](apps/mobile/README.md) antes de cambiar variables o dominios.

## Documentacion

- [Indice tecnico](docs/README.md)
- [Gobernanza regulatoria](docs/REGULATORY_GOVERNANCE.md)
- [Laboratorio sandbox](docs/LABORATORY_SANDBOX.md)
- [ML y modelo integrado](ml/README.md)
- [Kit audiovisual](marketing/higgsfield/README.md)
