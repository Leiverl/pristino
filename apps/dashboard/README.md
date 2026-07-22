# Dashboard de Pristino

Aplicación Next.js 16 con App Router para operación multiempresa, trazabilidad, evidencia, mercados y administración.

## Funciones

- Inicio y cierre de sesión con renovación de tokens.
- Resumen operacional y selección de lote activo.
- Creación y consulta de lotes, inspecciones, fotografías y trazabilidad.
- Revisión de evidencia sanitaria y de laboratorio.
- Consulta, edición, aprobación y revocación de reglas de mercado según rol.
- Generación, supersesión, descarga y anclaje de reportes.
- Gestión de empresas y usuarios para administradores.
- Visor público multidioma en `/public/report/[hash]`.

Las secciones autenticadas son `Resumen`, `Lotes`, `Evidencia`, `Mercados` y `Administración`; la última solo aparece para `ADMIN`.

## Configuración

`NEXT_PUBLIC_API_URL` es obligatoria en compilación y debe ser la URL base del API, sin ruta final:

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:3001
```

No existe fallback automático a producción. Una compilación sin esta variable muestra un error de configuración y no permite iniciar sesión.

## Desarrollo

Desde la raíz del repositorio:

```bash
npm run dev:dashboard
```

Abre `http://localhost:3000`. Para escrituras locales, comprueba que el API correspondiente permita ese origen en `CORS_ORIGINS`.

## Verificación

```bash
npm run lint --workspace @pristino/dashboard
npm run typecheck --workspace @pristino/dashboard
npm run build --workspace @pristino/dashboard
```

Este workspace no tiene actualmente una suite automatizada de pruebas. Verifica manualmente login, carga de datos, generación de reporte y visor público después de cada despliegue.

## Visor público

La ruta `/public/report/[hash]` obtiene el snapshot mediante `GET /public/reports/:hash`. La URL pública del QR la construye el API usando `PUBLIC_REPORT_BASE_URL`; por tanto, esta variable debe ser:

```dotenv
PUBLIC_REPORT_BASE_URL=https://pristino-dashboard.vercel.app/public/report
```

Los archivos privados se abren mediante URLs firmadas temporales proporcionadas por el API. Nunca se debe almacenar una URL firmada dentro del reporte.

## Vercel

- Root Directory: `apps/dashboard`.
- Variable: `NEXT_PUBLIC_API_URL=https://pristino-production.up.railway.app`.
- El dominio final debe estar incluido en `CORS_ORIGINS` del API.
- Si cambia el dominio, actualiza también `PUBLIC_REPORT_BASE_URL` y vuelve a desplegar API y dashboard.

La configuración coordinada del API y sus variables se resume en el [README principal](../../README.md).

## Seguridad del cliente

El dashboard conserva tokens en `localStorage`; evita usarlo en dispositivos compartidos y cierra sesión al terminar. La autorización definitiva siempre la vuelve a evaluar el API contra la sesión, usuario, rol y empresa vigentes en PostgreSQL.
