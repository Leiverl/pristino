# Pristino

Control preexportación y trazabilidad sanitaria para lotes de camarón. Inspecciones offline-first, reportes inmutables con anclaje blockchain y visor público de reportes.

## Aplicaciones

| Paquete | Tecnología | Propósito | Despliegue |
|---|---|---|---|
| `apps/mobile` | Expo / React Native 0.86 | Captura offline, inspección, expediente, QR | APK interno vía EAS |
| `apps/dashboard` | Next.js 16 App Router | Admin, CRUD, trazabilidad, reportes | Vercel |
| `backend/apps/api` | NestJS | API REST, JWT, webhooks, Storage, anclajes | Railway |
| `backend/apps/worker` | NestJS | Mantenimiento programado (sesiones vencidas) | Railway |
| `backend/libs/prisma` | Prisma | Esquema PostgreSQL compartido | — |
| `ml/` | Python / YOLO / TensorFlow Lite | WSSV on-device operativo para demo; validación futura | APK |

## URLs productivas

- **API**: `https://pristino-production.up.railway.app`
- **Dashboard**: `https://pristino-dashboard.vercel.app`
- **Worker**: `https://pristino-worker-production.up.railway.app`

## Credenciales DEMO

| Rol | Email | Contraseña |
|---|---|---|
| Administrador | `administrador@gmail.com` | `Admin123!` |
| Supervisor | `supervisor@gmail.com` | `Supervisor123!` |
| Importador | `importador@gmail.com` | `Importador123!` |

## Desarrollo

```bash
npm ci
npm run prisma:generate
npm run dev            # todos los servicios
npm run dev:dashboard  # solo dashboard
npm run dev:mobile     # solo mobile (expo)

# Sembrar datos demo
npm run demo:seed
```

El backend requiere `DATABASE_URL` y `DIRECT_URL`. Dashboard y mobile usan el API Railway de demostración
por defecto; `NEXT_PUBLIC_API_URL` y `EXPO_PUBLIC_API_URL` solo son necesarias para reemplazar ese destino.

## Calidad

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Mobile APK

```bash
cd apps/mobile
npx eas build --profile preview --platform android
```

Perfil `preview`: APK interno, `EXPO_PUBLIC_API_URL=https://pristino-production.up.railway.app`, autoIncrement.
La inferencia WSSV usa un módulo nativo y debe probarse en el APK, no en Expo Go.

## Arquitectura

- **Auth**: JWT + refresh token. Guard global; rutas públicas marcadas con `@Public()`.
- **Multiempresa**: Aislamiento por `companyId` en servicios (no RLS). Rol `ADMIN` cruza empresas.
- **Offline**: SQLite local con cola de reintentos. Fotos persistentes en `expo-file-system`.
- **WSSV on-device**: YOLO11n TFLite analiza la captura localmente, aplica NMS y registra versión, confianza y procedencia `MODEL_UNVALIDATED`.
- **Reportes inmutables**: Snapshot del lote al generar. Hash SHA-256 del snapshot + PDF. QR vincula `sha256(snapshot + ":" + pdf)`.
- **Anclajes**: PoESig (firma off-chain) o Polygon (on-chain). Relación hash contenida conservada.
- **Laboratorio**: Webhook firmado con HMAC. Solo `SIGNED_WEBHOOK` reemplaza cribado manual como evidencia.
- **Semáforo**: Conservador. RED ante cualquier indicio adverso. GREEN solo con evidencia confiable y reglas vigentes.

## Alcance De Demostración Y Validación Futura

El flujo WSSV está completo y habilitado para demostraciones operativas: captura,
inferencia local, resultado, edición manual, cola offline, sincronización y trazabilidad
de la versión del modelo. Se registra como cribado no validado y no como diagnóstico.

Para una futura operación científica o comercial quedan pendientes la revisión del
dataset y sus particiones, métricas de sensibilidad/especificidad, cohorte externa,
paridad en teléfonos reales y revisión de la licencia declarada por el artefacto.
El cribado visual de metabisulfito tampoco sustituye un análisis químico.

## Documentos relacionados

- `DEPLOY_RAILWAY_SUPABASE.md` — despliegue del backend
- `DEPLOY_VERCEL.md` — despliegue del dashboard
- `PLAN_MAESTRO.md` — hoja de ruta aspiracional (herramientas y arquitectura pueden estar obsoletas)
- `AGENTS.md` — guía para agentes de IA sobre el repositorio
