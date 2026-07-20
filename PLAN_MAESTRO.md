# 🦐 Pristino — Plan Maestro

> **⚠️ Documento aspiracional.** La arquitectura y herramientas descritas aquí
> pueden diferir del código actual. Consultá `AGENTS.md` y el código fuente como
> fuentes de verdad. El repositorio actual usa Railway + Vercel (no Docker
> Compose productivo), single-file App.tsx sin expo-router, estado con useState
> (no zustand), WSSV YOLO11n TFLite habilitado como cribado no validado para demo
> y cola SQLite offline-first. La validación científica y el modelo de metabisulfito
> continúan como trabajo futuro.

La plataforma que revisa tu camarón antes de que China lo rechace, y prueba que llegó impecable hasta Tokio.

---

## Índice

1. [Visión General](#1-visión-general)
2. [Stack Tecnológico](#2-stack-tecnológico)
3. [Arquitectura del Sistema](#3-arquitectura-del-sistema)
4. [Estructura del Monorepo](#4-estructura-del-monorepo)
5. [Modelo de Datos (Prisma)](#5-modelo-de-datos-prisma)
6. [Mobile App — Pristino Check](#6-mobile-app--pristino-check)
7. [API — NestJS](#7-api--nestjs)
8. [ML Pipeline](#8-ml-pipeline)
9. [Dashboard Web — Next.js](#9-dashboard-web--nextjs)
10. [Blockchain y Trazabilidad](#10-blockchain-y-trazabilidad)
11. [QR y Visor Público](#11-qr-y-visor-público)
12. [Infraestructura y Deployment](#12-infraestructura-y-deployment)
13. [Plan de Ejecución (11 Semanas)](#13-plan-de-ejecución-11-semanas)
14. [Mejoras Incorporadas](#14-mejoras-incorporadas)
15. [Lo que NO está incluido (y está bien)](#15-lo-que-no-está-incluido-y-está-bien)

---

## 1. Visión General

### El Problema

China cambió las reglas el **30 de junio 2026**: ahora mide metabisulfito en cabeza y caparazón, no solo en la parte comestible. Resultado:

- **132 lotes rechazados**
- **2.904 toneladas** perdidas
- **7 plantas suspendidas**
- **51% de los ingresos** camaroneros dependen de ese mercado

Las empresas exportan a ciegas. No existe una herramienta técnica inmediata.

### La Solución

Dos módulos integrados en una plataforma:

| Módulo | Propósito | Usuario principal |
|---|---|---|
| **Pristino Check** | Control pre-exportación: foto del lote → cribado de metabisulfito + detección WSSV + semáforo por mercado | Supervisor en planta |
| **Pristino Trace** | Trazabilidad sanitaria: salud de trabajadores + blockchain + QR que el importador escanea | Exportador e importador |

### El Flujo Completo

```
📸 Foto en planta
  → 🤖 Visión on-device (metabisulfito + WSSV)
    → 🚦 Semáforo por mercado (China, UE, EEUU, Japón)
      → 📄 Reporte pre-exportación + QR
        → 🔗 Trazabilidad blockchain (PoESig / Polygon)
          → 🇯🇵 Importador escanea y verifica
```

---

## 2. Stack Tecnológico

| Capa | Tecnología | Versión / Notas |
|---|---|---|
| Mobile | React Native (Expo) | SDK 52+, TypeScript |
| Dashboard Web | Next.js | 14+ con App Router |
| Backend API | NestJS | v10+, Express adapter |
| ORM | Prisma | v7, PostgreSQL |
| Base de datos | PostgreSQL | 16+ |
| ML detección | YOLOv8 | Fine-tune para WSSV |
| ML regresión | CNN + histograma de color | Metabisulfito screening |
| On-device ML | TensorFlow Lite | Convertido desde YOLOv8 |
| Blockchain | PoESig (default) + Polygon (opcional) | Configurable |
| Infraestructura | Docker Compose | VPS o cloud |
| Monorepo | Turborepo | Build orchestration |
| CI/CD | GitHub Actions | Tests + lint + build |

---

## 3. Arquitectura del Sistema

```
┌─────────────────────────────────────────────────────────┐
│                     Cliente Mobile                        │
│                   (Expo — React Native)                   │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────────┐  │
│  │ Cámara   │  │ TFLite   │  │ SQLite local          │  │
│  │ (expo-   │→│ Inferencia│→│ (offline-first)        │  │
│  │ camera)  │  │ on-device│  │                        │  │
│  └──────────┘  └──────────┘  └──────────────────────┘  │
│                       │                                   │
│                  HTTP/REST                               │
│                       ▼                                   │
├─────────────────────────────────────────────────────────┤
│                   Backend (NestJS)                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────────┐  │
│  │ API      │  │ Worker   │  │ ML Inference Service │  │
│  │ Gateway  │  │ (Bull)   │  │ (proxy, fallback)    │  │
│  └──────────┘  └──────────┘  └──────────────────────┘  │
│       │              │                                    │
│       ▼              ▼                                    │
│  ┌──────────────────────────────────────┐                │
│  │         PostgreSQL (via Prisma)      │                │
│  └──────────────────────────────────────┘                │
│                       │                                   │
├─────────────────────────────────────────────────────────┤
│               Dashboard Web (Next.js)                     │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────────┐  │
│  │ Gestión  │  │ Reglas   │  │ Visor de lotes       │  │
│  │ usuarios │  │ mercado  │  │ + analytics          │  │
│  └──────────┘  └──────────┘  └──────────────────────┘  │
│                       │                                   │
├─────────────────────────────────────────────────────────┤
│                  Blockchain Layer                         │
│  ┌───────────────────┐  ┌──────────────────────────┐    │
│  │ PoESig (default)   │  │ Polygon (configurable)   │    │
│  │ — Hash firmado     │  │ — Smart contract anchor  │    │
│  │ — Sin gas fees     │  │ — ~$0.001-0.01/tx       │    │
│  └───────────────────┘  └──────────────────────────┘    │
└─────────────────────────────────────────────────────────┘
```

### Principios de Arquitectura

- **Offline-first**: La app mobile funciona sin conexión. Las inspecciones se guardan en SQLite local y sincronizan cuando hay red.
- **ML on-device**: La inferencia corre en el celular. Cero latencia, funciona sin internet, escala sin costo de servidor.
- **Feedback loop**: Resultados de laboratorio (vía webhook) se comparan con predicciones ML para mejorar modelos continuamente.
- **Configurable**: Reglas de mercado editables desde dashboard, no hardcodeadas.

---

## 4. Estructura del Monorepo

```
pristino/
├── apps/
│   ├── mobile/                    # React Native (Expo) — Pristino Check
│   │   ├── app/                   # Pantallas (Expo Router)
│   │   ├── components/            # Componentes reutilizables
│   │   ├── hooks/                 # Custom hooks
│   │   ├── services/             # API client + sync engine
│   │   ├── ml/                   # TFLite models + inference
│   │   ├── stores/               # Zustand stores
│   │   └── app.json
│   │
│   └── dashboard/                 # Next.js — Admin web
│       ├── app/                   # App Router pages
│       ├── components/            # UI components
│       └── lib/                   # API client, utils
│
├── backend/
│   ├── apps/
│   │   ├── api/                   # NestJS — REST API principal
│   │   │   ├── src/
│   │   │   │   ├── modules/
│   │   │   │   │   ├── auth/          # Registro, login, JWT, roles
│   │   │   │   │   ├── users/         # CRUD usuarios
│   │   │   │   │   ├── companies/     # Empresas exportadoras
│   │   │   │   │   ├── lots/          # Gestión de lotes
│   │   │   │   │   ├── inspections/   # Inspecciones + resultados ML
│   │   │   │   │   ├── semaphore/     # Reglas de mercado + semáforo
│   │   │   │   │   ├── reports/       # Generación PDF + QR
│   │   │   │   │   ├── traceability/  # Trazabilidad sanitaria
│   │   │   │   │   ├── blockchain/    # Anclaje PoESig/Polygon
│   │   │   │   │   └── webhooks/      # Feedback loop laboratorio
│   │   │   │   ├── common/           # Guards, decorators, filters
│   │   │   │   ├── config/           # Env configuration
│   │   │   │   └── main.ts
│   │   │   └── test/
│   │   │
│   │   └── worker/                  # NestJS — Background jobs
│   │       ├── src/
│   │       │   ├── jobs/
│   │       │   │   ├── report-generation.job.ts
│   │       │   │   └── blockchain-anchor.job.ts
│   │       │   └── main.ts
│   │       └── test/
│   │
│   └── libs/
│       ├── core/                   # Shared: auth, guards, DTOs
│       ├── prisma/                 # Prisma schema + client
│       └── ml-inference/           # ML inference proxy
│
├── ml/                             # Training & experimentation
│   ├── wssv/
│   │   ├── train.ipynb
│   │   ├── export_to_tflite.py
│   │   └── dataset/               # Imágenes etiquetadas
│   ├── metabisulfite/
│   │   ├── train.ipynb
│   │   ├── export_to_tflite.py
│   │   └── dataset/
│   └── shared/
│       └── augmentations.py
│
├── docker-compose.yml
├── docker-compose.prod.yml
├── turbo.json
├── package.json
├── tsconfig.base.json
└── .github/
    └── workflows/
        ├── ci.yml
        └── deploy.yml
```

---

## 5. Modelo de Datos (Prisma)

```prisma
// backend/libs/prisma/schema.prisma

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ─── Empresas exportadoras ───
model Company {
  id        String   @id @default(cuid())
  name      String
  taxId     String   @unique // RUC
  country   String   @default("EC")
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  users       User[]
  lots        Lot[]
}

// ─── Usuarios ───
enum Role {
  ADMIN
  SUPERVISOR
  IMPORTER
}

model User {
  id             String   @id @default(cuid())
  email          String   @unique
  passwordHash   String
  name           String
  role           Role     @default(SUPERVISOR)
  companyId      String?
  phone          String?
  isActive       Boolean  @default(true)
  lastLoginAt    DateTime?
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  company                 Company?         @relation(fields: [companyId], references: [id])
  lots                    Lot[]
  workerHealthRecords     WorkerHealthRecord[]
}

// ─── Especies de camarón ───
enum ShrimpSpecies {
  VANNAMEI  // Litopenaeus vannamei
  MONODON   // Penaeus monodon
  OTHER
}

// ─── Estados de lote ───
enum LotStatus {
  PENDING        // Ingresado, sin inspeccionar
  INSPECTED      // Inspeccionado con resultados
  REPORTED       // Reporte generado
  EXPORTED       // Marcado como exportado
  REJECTED       // Rechazado internamente
}

// ─── Lotes ───
model Lot {
  id              String        @id @default(cuid())
  batchCode       String        @unique // Código interno del lote
  companyId       String
  species         ShrimpSpecies @default(VANNAMEI)
  weightKg        Float         // Peso total del lote
  originFarm      String?       // Finca de origen
  harvestDate     DateTime?
  containerId     String?       // Contenedor de exportación
  destinationPort String?       // Puerto de destino
  status          LotStatus     @default(PENDING)
  notes           String?
  createdAt       DateTime      @default(now())
  updatedAt       DateTime      @updatedAt

  company                   Company             @relation(fields: [companyId], references: [id])
  photos                    Photo[]
  inspections               Inspection[]
  lotMarketStatuses         LotMarketStatus[]
  reports                   Report[]
  workerHealthRecords       WorkerHealthRecord[]
}

// ─── Fotos del lote ───
model Photo {
  id          String   @id @default(cuid())
  lotId       String
  filePath    String   // Ruta al archivo (S3 / disco local)
  thumbnailPath String? // Miniatura
  metadata    Json?    // EXIF: GPS, timestamp, device
  takenAt     DateTime @default(now())
  createdAt   DateTime @default(now())

  lot          Lot         @relation(fields: [lotId], references: [id])
  inspections  Inspection[]
}

// ─── Inspecciones (resultados ML) ───
enum InspectionStatus {
  COMPLETED
  FAILED
  PENDING_LAB_CONFIRMATION
}

model Inspection {
  id              String           @id @default(cuid())
  lotId           String
  photoId         String
  conductedById   String           // User ID (supervisor)
  status          InspectionStatus @default(COMPLETED)

  // WSSV Detection
  wssvDetected    Boolean?
  wssvConfidence  Float?           // 0.0 - 1.0
  wssvLesionCount Int?             // Número de lesiones detectadas
  wssvModelVersion String?

  // Metabisulfito screening
  metabisulfiteEstimated Float?    // ppm estimado
  metabisulfiteMin       Float?    // rango inferior (ppm)
  metabisulfiteMax       Float?    // rango superior (ppm)
  metabisulfiteModelVersion String?

  // Lab confirmation (feedback loop)
  labConfirmed       Boolean?      @default(false)
  labMetabisulfite   Float?        // valor real del lab (ppm)
  labWssvResult      Boolean?
  labReportRef       String?       // Referencia al informe del lab
  labConfirmedAt     DateTime?

  conductedAt      DateTime         @default(now())
  createdAt        DateTime         @default(now())
  updatedAt        DateTime         @updatedAt

  lot              Lot              @relation(fields: [lotId], references: [id])
  photo            Photo            @relation(fields: [photoId], references: [id])
  conductedBy      User             @relation(fields: [conductedById], references: [id])
}

// ─── Reglas de mercado (configurables) ───
enum Market {
  CHINA
  EU
  USA
  JAPAN
}

model MarketRule {
  id             String   @id @default(cuid())
  market         Market   @unique
  name           String   // "China (GACC)", "UE", "FDA", "Japón"
  maxMetabisulfitePpm Float? // Límite máximo de metabisulfito (ppm)
  wssvRequired   Boolean  @default(true) // ¿WSSV es obligatorio?
  wssvTolerance  String?  // "ZERO_TOLERANCE" o "LOW_RISK"
  notes          String?
  isActive       Boolean  @default(true)
  updatedBy      String?
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt
}

// ─── Estados de lote por mercado (semáforo) ───
enum TrafficLight {
  RED    // Riesgo alto — No exportar a este mercado
  YELLOW // Riesgo medio — Requiere verificación adicional
  GREEN  // Seguro — Cumple con el mercado
}

model LotMarketStatus {
  id             String        @id @default(cuid())
  lotId          String
  market         Market
  trafficLight   TrafficLight
  reason         String?       // Por qué este resultado
  inspectionId   String?
  createdAt      DateTime      @default(now())
  updatedAt      DateTime      @updatedAt

  lot            Lot           @relation(fields: [lotId], references: [id])
  inspection     Inspection?   @relation(fields: [inspectionId], references: [id])
}

// ─── Reportes pre-exportación ───
model Report {
  id             String   @id @default(cuid())
  lotId          String
  reportUrl      String?  // URL del PDF generado
  qrData         String   // JSON codificado en el QR
  qrImageUrl     String?  // URL del PNG del QR
  hash           String   // Hash SHA-256 del contenido
  blockchainAnchorId String?
  generatedById  String
  generatedAt    DateTime @default(now())
  createdAt      DateTime @default(now())

  lot            Lot      @relation(fields: [lotId], references: [id])
  blockchainAnchor BlockchainAnchor? @relation(fields: [blockchainAnchorId], references: [id])
}

// ─── Trazabilidad sanitaria ───
model WorkerHealthRecord {
  id             String   @id @default(cuid())
  lotId          String
  workerId       String   // User ID del trabajador
  temperature    Float?   // Temperatura corporal
  hasSymptoms    Boolean  // ¿Tiene síntomas?
  symptoms       String?  // Descripción de síntomas
  hasHandWounds  Boolean  // ¿Heridas en manos?
  handWoundsDesc String?
  isFitForWork   Boolean  // ¿Apto para procesar alimentos?
  recordedById   String   // Supervisor que registró
  recordedAt     DateTime @default(now())
  createdAt      DateTime @default(now())

  lot            Lot      @relation(fields: [lotId], references: [id])
  worker         User     @relation(fields: [workerId], references: [id])
  recordedBy     User     @relation(fields: [recordedById], references: [id])
}

// ─── Anclaje blockchain ───
model BlockchainAnchor {
  id             String   @id @default(cuid())
  contentHash    String   @unique // SHA-256 del contenido anclado
  method         String   // "POESIG" | "POLYGON"
  txHash         String?  // Hash de transacción (Polygon)
  txUrl          String?  // URL del explorador de bloques
  signature      String?  // Firma digital (PoESig)
  signedData     String?  // Datos firmados (PoESig)
  anchoredAt     DateTime @default(now())
  confirmedAt    DateTime?
  createdAt      DateTime @default(now())

  reports        Report[]
}
```

---

## 6. Mobile App — Pristino Check

### 6.1 Stack del Mobile

| Librería | Propósito |
|---|---|
| `expo` + `expo-router` | Framework + routing |
| `zustand` | Estado global liviano |
| `@tensorflow/tfjs-react-native` + `@tensorflow/tfjs-tflite` | Inferencia ML on-device |
| `expo-camera` | Captura de fotos |
| `expo-sqlite` | Almacenamiento offline |
| `react-native-qrcode-svg` | Generación de QR |
| `react-native-pdf` | Visualización de reportes |
| `react-hook-form` + `zod` | Formularios + validación |

### 6.2 Pantallas

| Pantalla | Ruta | Descripción |
|---|---|---|
| Login | `/login` | Auth con JWT |
| Dashboard | `/` | Resumen de lotes recientes, semáforo rápido |
| Nueva Inspección | `/inspect/new` | Tomar foto → ML → resultados |
| Detalle de Lote | `/lot/[id]` | Semáforo por mercado, datos del lote |
| Historial | `/history` | Inspecciones anteriores, filtros |
| Trazabilidad | `/trace/[lotId]` | Formulario de salud de trabajadores |
| Reporte | `/report/[id]` | Visualización del reporte + QR |
| Perfil | `/profile` | Datos del usuario, configuración |

### 6.3 Flujo de Inspección

```
1. Supervisor abre app → Dashboard
2. Toca "Nueva Inspección"
3. Selecciona lote existente o crea uno nuevo
4. Toma foto del caparazón (guía visual en pantalla)
5. App corre inferencia on-device (TFLite):
   a. WSSV Detector → lesiones circulares 0.5-2mm
   b. Metabisulfito Screener → rango ppm por color
6. Muestra resultados preliminares
7. Calcula semáforo para cada mercado (con reglas locales cacheadas)
8. Supervisor confirma o rechaza
9. Si hay conexión → sincroniza con backend
10. Opción: generar reporte + QR inmediatamente
```

### 6.4 Estrategia Offline-first

```
App inicia
  ├── ¿Hay conexión?
  │   ├── Sí → Sincronizar cola pendiente → Cachear reglas de mercado → Mostrar dashboard
  │   └── No → Usar datos cacheados (SQLite) → Operar normalmente
  │
  Cuando se realiza una inspección sin conexión:
  ├── Guardar en SQLite local (pendiente de sync)
  ├── Generar reporte local con hash provisional
  └── Encolar para sincronización
      └── Cuando vuelva la red → POST a API → Recibir hash definitivo
```

---

## 7. API — NestJS

### 7.1 Módulos y Endpoints

| Módulo | Método | Ruta | Descripción |
|---|---|---|---|
| **Auth** | POST | `/auth/register` | Registro de usuario |
| | POST | `/auth/login` | Login → JWT + refresh |
| | POST | `/auth/refresh` | Refresh token |
| | POST | `/auth/logout` | Invalidar token |
| **Users** | GET | `/users` | Listar usuarios (admin) |
| | GET | `/users/:id` | Detalle de usuario |
| | PATCH | `/users/:id` | Actualizar usuario |
| | DELETE | `/users/:id` | Desactivar usuario |
| **Companies** | GET | `/companies` | Listar empresas |
| | POST | `/companies` | Crear empresa |
| | GET | `/companies/:id` | Detalle de empresa |
| | PATCH | `/companies/:id` | Actualizar empresa |
| **Lots** | GET | `/lots` | Listar lotes (filtros: status, company, date range) |
| | POST | `/lots` | Crear lote |
| | GET | `/lots/:id` | Detalle del lote con inspecciones |
| | PATCH | `/lots/:id` | Actualizar lote |
| **Photos** | POST | `/lots/:lotId/photos` | Subir foto |
| | GET | `/photos/:id` | Obtener foto |
| **Inspections** | POST | `/inspections` | Crear inspección (resultado ML) |
| | GET | `/inspections/:id` | Detalle de inspección |
| | PATCH | `/inspections/:id/lab-confirmation` | Confirmación de laboratorio |
| | GET | `/lots/:lotId/inspections` | Inspecciones de un lote |
| **Semaphore** | GET | `/lots/:lotId/market-status` | Semáforo por mercado del lote |
| | GET | `/market-rules` | Listar reglas de mercado |
| | PATCH | `/market-rules/:id` | Actualizar regla (admin) |
| **Reports** | POST | `/lots/:lotId/report` | Generar reporte |
| | GET | `/reports/:id` | Obtener reporte |
| | GET | `/reports/:id/qr` | Obtener QR del reporte |
| | GET | `/public/reports/:hash` | Visor público (sin auth) |
| **Traceability** | POST | `/lots/:lotId/health-records` | Crear registro de salud |
| | GET | `/lots/:lotId/trace` | Trazabilidad completa del lote |
| **Blockchain** | POST | `/reports/:reportId/anchor` | Anclar hash a blockchain |
| | GET | `/anchors/:id` | Verificar anclaje |
| **Webhooks** | POST | `/webhooks/lab-result` | Recibir resultado de laboratorio |
| **Health** | GET | `/health` | Health check |

### 7.2 Seguridad

| Mecanismo | Implementación |
|---|---|
| Auth | JWT + Refresh tokens (7d / 30d) |
| Roles | ADMIN, SUPERVISOR, IMPORTER |
| Guards | `@Auth()` y `@Roles(Role.ADMIN)` |
| Rate limiting | `@nestjs/throttler` — 100 req/min general, 5 req/min auth |
| CORS | Whitelist de orígenes conocidos |
| Helmet | Headers de seguridad |
| Validación | `class-validator` + `ValidationPipe` global |
| Hash de contraseñas | bcrypt (12 rounds) |

### 7.3 Background Jobs (Worker)

| Job | Disparador | Acción |
|---|---|---|
| `generate-report` | On-demand (API) | Genera PDF, sube a S3, guarda en DB |
| `anchor-blockchain` | On-demand (API) | Ancla hash a PoESig o Polygon |
| `sync-pending` | Cron (cada 5 min) | Procesa inspecciones pendientes de sincronización |
| `cleanup-expired` | Cron (diario) | Limpia tokens expirados, logs viejos |

---

## 8. ML Pipeline

### 8.1 WSSV Detector (YOLOv8 Fine-tune)

| Aspecto | Detalle |
|---|---|
| Modelo base | YOLOv8n (nano) — liviano para mobile |
| Tarea | Object Detection (lesiones circulares 0.5–2mm) |
| Dataset mínimo | 500–1000 fotos etiquetadas de caparazones |
| Aumentación | Rotación, brillo, contraste, ruido gaussiano |
| Métrica target | mAP@0.5 > 0.85 |
| Exportación | YOLOv8 → ONNX → TensorFlow Lite |
| Tamaño target | < 10MB para correr en mobile |

**Flujo de entrenamiento:**
```
1. Colectar fotos de caparazones (con/sin WSSV)
2. Etiquetar lesiones con bounding boxes (LabelImg / CVAT)
3. Fine-tune YOLOv8n preentrenado
4. Validar en set de test
5. Exportar a TFLite (INT8 quantization)
6. Copiar modelo a `apps/mobile/ml/`
7. Actualizar versión en app
```

### 8.2 Metabisulfito Screener (CNN + Color)

| Aspecto | Detalle |
|---|---|
| Enfoque | Regresión: ppm estimado + rango de confianza |
| Features | Histograma de color (RGB/HSV), textura |
| Dataset mínimo | 300 muestras con valor de laboratorio conocido |
| Arquitectura | CNN pequeña + fully connected regression head |
| Métrica target | MAE < 200ppm, rango de confianza ±300ppm |
| Exportación | Keras → TensorFlow Lite |

### 8.3 Feedback Loop (Webhook → Re-entrenamiento)

```
App envía predicción → Backend guarda
  → Lote sospechoso va al laboratorio
    → Lab envía resultado real vía POST /webhooks/lab-result
      → Backend actualiza Inspection.lab*
        → Trimestral: re-exportar dataset con nuevos datos etiquetados
          → Re-entrenar modelo → Publicar nueva versión
```

---

## 9. Dashboard Web — Next.js

### 9.1 Stack

| Librería | Propósito |
|---|---|
| Next.js 14+ (App Router) | Framework |
| shadcn/ui + Tailwind CSS v4 | UI components |
| recharts | Gráficos y analytics |
| React Hook Form + Zod | Formularios |
| next-auth | Auth (sesión web) |
| react-qr-code | Visualización de QR |

### 9.2 Pantallas

| Ruta | Pantalla | Descripción |
|---|---|---|
| `/login` | Login | Auth de dashboard |
| `/` | Dashboard | Resumen: lotes hoy, alertas, semáforo general |
| `/lots` | Lotes | Tabla con filtros (fecha, empresa, estado, mercado) |
| `/lots/[id]` | Detalle lote | Inspecciones, fotos, semáforo, reportes |
| `/lots/new` | Nuevo lote | Crear lote manualmente |
| `/market-rules` | Reglas de mercado | CRUD de límites por mercado |
| `/companies` | Empresas | Gestionar empresas exportadoras |
| `/users` | Usuarios | Gestionar usuarios (admin) |
| `/inspections` | Inspecciones | Historial con feedback loop lab vs ML |
| `/settings` | Configuración | Perfil, API keys, webhooks |

---

## 10. Blockchain y Trazabilidad

### 10.1 Estrategia Dual

| Método | Costo | Credibilidad | Implementación |
|---|---|---|---|
| **PoESig** (default) | $0 | Alta | Hash + timestamp + firma con clave privada del backend. Almacenado en BD y servido en el visor público. |
| **Polygon** (opcional) | ~$0.001-0.01/tx | Máxima | Smart contract simple que almacena hashes. Backend firma y envía tx usando una wallet de servicio. |

### 10.2 Flujo de Anclaje

```
1. Se genera reporte → SHA-256 del contenido completo
2. Backend firma el hash con clave privada (ECDSA)
3. Opción PoESig:
   a. Guarda { hash, signature, timestamp, publicKey } en BD
   b. El visor público verifica la firma
4. Opción Polygon (si está configurado):
   a. Envía tx al smart contract: storeHash(hash)
   b. Guarda txHash + blockNumber en BD
   c. El visor muestra link al explorador (Polygonscan)
5. El QR del reporte incluye: lotId + hash + url del visor
```

---

## 11. QR y Visor Público

### 11.1 Contenido del QR

```json
{
  "v": 1,
  "lotId": "abc123",
  "hash": "e3b0c44298fc1c149afbf4c8996fb924...",
  "url": "https://pristino.app/public/report/e3b0c442",
  "company": "Exportadora del Pacífico",
  "species": "VANNAMEI",
  "weight": 25000,
  "date": "2026-07-15"
}
```

### 11.2 Visor Público (sin autenticación)

El QR se escanea con cualquier cámara estándar y abre una página web pública que muestra:

- Datos del lote (especie, peso, origen, fecha)
- Resultados de inspección (WSSV, metabisulfito)
- Semáforo por mercado
- Registros de salud de trabajadores
- Verificación blockchain (hash firmado / tx en Polygon)
- Sello de verificación: ✅ "Documento verificado digitalmente"

**Multi-idioma**: El visor detecta el idioma del navegador y muestra en ES, EN, JA o ZH (según headers `Accept-Language`).

---

## 12. Infraestructura y Deployment

### 12.1 Docker Compose (Desarrollo)

```yaml
# docker-compose.yml
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: pristino
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
    ports:
      - "5432:5432"

  api:
    build: ./backend/apps/api
    environment:
      DATABASE_URL: postgresql://postgres:${DB_PASSWORD}@postgres:5432/pristino
      JWT_SECRET: ${JWT_SECRET}
    ports:
      - "3001:3001"
    depends_on:
      - postgres

  worker:
    build: ./backend/apps/worker
    environment:
      DATABASE_URL: postgresql://postgres:${DB_PASSWORD}@postgres:5432/pristino
    depends_on:
      - postgres

  dashboard:
    build: ./apps/dashboard
    environment:
      NEXT_PUBLIC_API_URL: http://localhost:3001
    ports:
      - "3000:3000"
    depends_on:
      - api

  # Opcional para desarrollo ML
  ml-trainer:
    build: ./ml
    volumes:
      - ./ml/datasets:/app/datasets
    profiles:
      - ml

volumes:
  pgdata:
```

### 12.2 CI/CD (GitHub Actions)

```yaml
# .github/workflows/ci.yml
jobs:
  lint:
    - bun lint
  typecheck:
    - bun typecheck
  test:
    - bun test
  build:
    - bun build
```

```yaml
# .github/workflows/deploy.yml
jobs:
  deploy:
    - Build Docker images
    - Push to registry
    - SSH into VPS → docker compose pull && docker compose up -d
```

### 12.3 Variables de Entorno

```env
# Backend
DATABASE_URL=postgresql://postgres:password@localhost:5432/pristino
JWT_SECRET=openssl_rand_base64_32
JWT_REFRESH_SECRET=openssl_rand_base64_32
PORT=3001
NODE_ENV=development

# Blockchain
BLOCKCHAIN_METHOD=POESIG  # o POLYGON
POESIG_PRIVATE_KEY_BASE64=...
POESIG_PUBLIC_KEY_BASE64=...
POLYGON_RPC_URL=...
POLYGON_CONTRACT_ADDRESS=...

# Storage
STORAGE_DRIVER=local  # o s3
S3_BUCKET=...
S3_REGION=...
S3_ACCESS_KEY=...
S3_SECRET_KEY=...

# ML
ML_MODEL_VERSION_WSSV=1.0.0
ML_MODEL_VERSION_META=1.0.0
```

---

## 13. Plan de Ejecución (11 Semanas)

### Fase 0 — Setup (Semana 1)

| Día | Qué hacer |
|---|---|
| 1-2 | Inicializar monorepo con Turborepo (bun init, turbo.json, tsconfig base) |
| 2-3 | Scaffold Expo app (`npx create-expo-app@latest apps/mobile --template blank-typescript`) |
| 3-4 | Scaffold NestJS API (`bun x @nestjs/cli new backend/apps/api`) |
| 4-5 | Definir Prisma schema completo (compañías, usuarios, lotes, fotos, inspecciones, reglas, reportes, trazabilidad, blockchain) |
| 5-6 | Docker Compose con PostgreSQL + pgAdmin |
| 6-7 | Configurar lint + typecheck + CI básico |

**Checkpoint**: `bun docker:up` levanta PostgreSQL, API responde `GET /health`.

### Fase 1 — Check MVP (Semanas 2-5)

| Semana | Módulo | Entregable |
|---|---|---|
| 2 | **Auth** | Login/register con JWT, guards por rol, seed de usuarios |
| 2 | **Companies + Users** | CRUD de empresas y usuarios, relación entre ellos |
| 3 | **Lots + Photos** | CRUD de lotes, subida de fotos con Sharp (thumbnail), almacenamiento local/S3 |
| 3 | **WSSV Model** | Fine-tune YOLOv8n → exportar a TFLite → integrar en app mobile |
| 4 | **Inspections + Semaphore** | Endpoint de inspección, cálculo de semáforo con reglas de mercado |
| 4 | **Mobile Inspection Flow** | Pantalla de nueva inspección: cámara → ML on-device → resultados → semáforo |
| 5 | **Reports + QR** | Generar PDF (PDFKit o similar), QR con datos del lote, endpoint público del reporte |
| 5 | **Dashboard MVP** | Login web, listado de lotes, detalle de lote, reglas de mercado configurables |

**Checkpoint**: App mobile puede tomar foto, detectar WSSV, mostrar semáforo y generar reporte con QR.

### Fase 2 — Metabisulfito (Semanas 6-7)

| Semana | Módulo | Entregable |
|---|---|---|
| 6 | **Metabisulfite Model** | Entrenar CNN regresión con dataset inicial, exportar a TFLite |
| 6 | **Integración app** | Añadir metabisulfito screening al flujo de inspección |
| 7 | **Webhooks** | Endpoint para recibir resultados de laboratorio |
| 7 | **Feedback Loop UI** | En dashboard: comparar predicción ML vs lab, tabla de accuracy |

**Checkpoint**: App muestra rango estimado de metabisulfito. Webhook recibe datos del lab y los guarda.

### Fase 3 — Trace + Blockchain (Semanas 8-9)

| Semana | Módulo | Entregable |
|---|---|---|
| 8 | **Worker Health** | Formulario en app mobile, endpoints en API, tabla en BD |
| 8 | **Trace endpoint** | GET `/lots/:id/trace` devuelve toda la cadena (inspecciones + salud + blockchain) |
| 9 | **Blockchain PoESig** | Implementar firma de hash, endpoint de anclaje, verificación |
| 9 | **Blockchain Polygon** | Contrato simple en Polygon Mumbai (test), integración opcional |
| 9 | **Visor público multi-idioma** | Página web del QR con ES/EN/JA/ZH |

**Checkpoint**: QR del reporte muestra trazabilidad completa + verificación blockchain.

### Fase 4 — Producción (Semanas 10-11)

| Semana | Módulo | Entregable |
|---|---|---|
| 10 | **Testing** | Unit tests (Jest) + E2E (Playwright / Supertest) |
| 10 | **Optimización ML** | Cuantización de modelos, benchmark en dispositivo real |
| 11 | **Deployment** | Docker Compose producción, CI/CD completo, NGINX reverse proxy, SSL |
| 11 | **Documentación** | README, seed data para demo, postman collection |
| 11 | **Manual de usuario** | Guía para supervisores en planta + guía para importadores |

**Checkpoint**: Sistema desplegado, funcionalidad completa, documentación lista.

---

## 14. Mejoras Incorporadas

| # | Mejora | Beneficio |
|---|---|---|
| 1 | **Offline-first** | App funciona sin internet en planta. Sincroniza cuando hay red. |
| 2 | **ML on-device (TFLite)** | Inferencia en el celular: 0 latencia, funciona sin servidor, escala sin costo. |
| 3 | **QR universal** | El importador escanea con cualquier cámara — no necesita app. |
| 4 | **Feedback loop** | Resultados de laboratorio realimentan y mejoran los modelos ML. |
| 5 | **Reglas de mercado vivas** | Configurables desde dashboard, no hardcodeadas en código. |
| 6 | **Blockchain dual** | Arranca con PoESig (sin costo), Polygon disponible como upgrade. |
| 7 | **Dashboard desde Fase 1** | Configuración, gestión y analytics desde el día uno. |
| 8 | **Multi-idioma en visor público** | ES/EN/JA/ZH según el navegador del importador. |
| 9 | **Docker Compose** | Todo el stack en un comando. Reproducible, portable. |
| 10 | **Historial de versiones de modelos** | Cada predicción registra qué versión del modelo la generó. |

---

## 15. Lo que NO está incluido (y está bien)

| Funcionalidad | Razón |
|---|---|
| Notificaciones push | Se añade post-MVP si el mercado lo pide |
| App nativa para importadores | El QR web es suficiente y universal |
| Analytics avanzado / BI | Dashboard simple en Fase 1, se profundiza después |
| Multi-idioma en app mobile | Solo español en Fase 1; EN en el visor público sí |
| Live video streaming | No necesario para el flujo actual |
| Integración con ERPs contables | Se puede hacer vía API después |
| App iOS + Android simultánea | Expo build para ambos desde el mismo código base |

---

> **Documento generado:** Julio 2026
> **Versión:** 1.0
> **Próxima revisión:** Al completar Fase 1
