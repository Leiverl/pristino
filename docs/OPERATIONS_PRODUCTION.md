# Operacion de produccion de Pristino

Este documento convierte el despliegue actual en una operacion repetible. No sustituye configuracion real de Railway, Supabase, Cloudinary, Vercel o un proveedor de monitoreo. El APK se compila actualmente desde el proyecto Expo `@leiverlz1/pristino`.

## 1. Separacion de entornos

- Mantener tres ambientes: `local`, `staging` y `production`.
- Usar proyectos o servicios distintos para staging y produccion. Nunca compartir `DATABASE_URL`, bucket, JWT, claves de anclaje ni secretos de laboratorio.
- Configurar en staging un dominio propio y su `CORS_ORIGINS`, `PUBLIC_REPORT_BASE_URL` y `NEXT_PUBLIC_API_URL` correspondientes.
- Ejecutar migraciones primero en staging; solo promover una version que haya superado las verificaciones de este documento.
- Mantener datos DEMO identificados. No cargar datos de clientes reales en staging sin autorizacion y politica de retencion.

## 2. Salud y monitoreo

El API expone estas rutas publicas de solo lectura:

- `GET /health/live`: proceso iniciado y disponible, sin consultar la base.
- `GET /health/ready`: disponibilidad real del API y PostgreSQL.
- `GET /health`: alias compatible de readiness.
- Worker: `GET /health` verifica su ciclo de mantenimiento y la base.

El workflow `.github/workflows/operational-readiness.yml` puede ejecutar el chequeo cada seis horas. Configura estas variables de repositorio de GitHub, sin secretos:

```text
PRISTINO_API_URL=https://tu-api.example
PRISTINO_WORKER_URL=https://tu-worker.example
PRISTINO_DASHBOARD_URL=https://tu-dashboard.example
```

Una ejecucion fallida queda registrada en Actions y debe notificar a los responsables de repositorio. Si se usa un proveedor externo de alertas, configurarlo sobre las mismas rutas, con alerta si hay dos fallos consecutivos o si `p95` supera 800 ms durante 15 minutos.

Prueba local o desde un entorno seguro:

```bash
OPS_API_URL=https://tu-api.example \
OPS_WORKER_URL=https://tu-worker.example \
OPS_DASHBOARD_URL=https://tu-dashboard.example \
npm run ops:readiness
```

## 3. Respaldos y restauracion

1. Activar respaldos administrados de PostgreSQL/Supabase y conservar al menos 30 dias conforme al contrato del cliente.
2. Guardar por separado los objetos de evidencia de Cloudinary o Supabase Storage, junto con una lista de claves de objeto y hashes de reportes.
3. Cada mes, restaurar un respaldo en un proyecto aislado de staging; verificar recuento de lotes, reportes, `MarketRuleReview`, `AuthSession` y acceso a objetos.
4. Registrar fecha, responsable, origen del respaldo, resultado y tiempo de restauracion. El objetivo inicial recomendado es RPO de 24 h y RTO de 4 h; ajustarlo por contrato.
5. Nunca restaurar un respaldo sobre produccion sin aprobacion de incidente, ventana de mantenimiento y respaldo previo.

## 4. Auditoria operativa

Los siguientes eventos ya conservan trazabilidad de datos: sesiones, inspecciones con `clientRequestId`, evidencia de laboratorio, reportes/supersesiones, anclajes y revisiones regulatorias inmutables.

En cada revision semanal, un ADMIN debe revisar: usuarios desactivados, reglas proximas a caducar, intentos fallidos de webhook, reportes supersedidos y cola mobile que no se haya sincronizado. Cualquier exportacion de datos, cambio de rol o incidente debe registrarse en el ticket de soporte asociado.

## 5. Pruebas antes de promover

```bash
npm run prisma:generate
npm run prisma:validate
npm run lint
npm run typecheck
npm test
npm run build
```

Ejecutar el escenario de carga solo contra staging y nunca contra produccion durante una operacion:

```bash
k6 run \
  -e OPS_API_URL=https://staging-api.example \
  -e OPS_WORKER_URL=https://staging-worker.example \
  -e OPS_DASHBOARD_URL=https://staging-dashboard.example \
  load-tests/pristino-readiness.js
```

El escenario es de lectura y valida salud de API, worker y dashboard. No reemplaza una prueba de negocio con base aislada.

## 6. Respuesta a incidentes

1. Clasificar: disponibilidad, seguridad, integridad de evidencia, laboratorio, regulacion o experiencia mobile.
2. Preservar logs, hora, usuario, lote, reporte y hash afectados. No editar snapshots para corregir un incidente.
3. Contener: revocar sesiones, desactivar una regla o detener webhook cuando corresponda.
4. Restaurar servicio desde un despliegue o respaldo aprobado.
5. Comunicar impacto, responsable, accion correctiva y fecha de cierre.

Consulta tambien `PRIVACY_AND_SUPPORT.md` y `MOBILE_FIELD_PILOT.md`.
