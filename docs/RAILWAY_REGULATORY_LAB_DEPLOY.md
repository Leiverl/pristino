# Despliegue regulatorio y laboratorio en Railway

## Servicio API

El servicio debe usar `/railway.json`. Su predeploy ejecuta las migraciones
antes de iniciar el API. `DATABASE_URL` y `DIRECT_URL` deben pertenecer al mismo
proyecto Supabase y estar disponibles durante el predeploy.

No se requiere ninguna variable nueva para desplegar esta funcionalidad. Por
defecto, el laboratorio real y el sandbox permanecen inactivos.

Cuando exista un laboratorio real, configura:

```env
LAB_WEBHOOK_SECRET=<secreto-aleatorio-productivo-de-32-o-mas-caracteres>
LAB_ALLOWED_ACCREDITATIONS=SAE:SAE-LEN-0000
```

Mientras no exista un laboratorio real, omite `LAB_ALLOWED_ACCREDITATIONS`. El
API arrancara normalmente y rechazara webhooks productivos de laboratorio. Las
identidades futuras usan el formato `ORGANISMO:NUMERO`, separadas por comas:

```env
LAB_ALLOWED_ACCREDITATIONS=SAE:SAE-LEN-0000,ISO-BODY:LAB-0001
```

El API tambien exige en produccion `JWT_SECRET`, `JWT_REFRESH_SECRET`,
`CORS_ORIGINS`, `PUBLIC_REPORT_BASE_URL` y un proveedor de almacenamiento. Los
secretos JWT y de laboratorio deben tener al menos 32 caracteres. Conserva las
variables PoESig o Polygon ya usadas por el proyecto.

## Sandbox remoto temporal

Para probar datos ficticios en el API desplegado, configura temporalmente:

```env
LAB_SANDBOX_ENABLED=true
LAB_SANDBOX_WEBHOOK_SECRET=<secreto-diferente-de-32-o-mas-caracteres>
LAB_SANDBOX_PRODUCTION_CONFIRMATION=I_ACCEPT_FICTITIOUS_SANDBOX_DATA
```

Railway reiniciara el servicio al guardar variables. La evidencia creada queda
marcada como `SANDBOX`, no puede producir GREEN y no se promociona a produccion.
Usa una inspeccion descartable.

Desde una terminal local ejecuta:

```powershell
$env:LAB_SANDBOX_API_BASE_URL='https://pristino-production.up.railway.app'
$env:LAB_SANDBOX_WEBHOOK_SECRET='<mismo-secreto-sandbox-de-Railway>'
$env:LAB_SANDBOX_INSPECTION_ID='<id-de-inspeccion-descartable>'
$env:LAB_SANDBOX_REMOTE_CONFIRMATION='I_UNDERSTAND_SANDBOX_DATA_WILL_BE_CREATED'
npm.cmd run lab:sandbox:send
```

Al terminar la prueba, establece `LAB_SANDBOX_ENABLED=false` y elimina
`LAB_SANDBOX_WEBHOOK_SECRET` y `LAB_SANDBOX_PRODUCTION_CONFIRMATION` de Railway.

## Worker y clientes

El worker debe usar `/railway-worker.json`, mantener una sola replica y recibir
su `DATABASE_URL`. No necesita variables nuevas de laboratorio; despliegalo
despues de que la migracion del API termine correctamente.

El dashboard conserva `NEXT_PUBLIC_API_URL` en Vercel y mobile conserva
`EXPO_PUBLIC_API_URL`. Si cambia el dominio del dashboard, actualiza tambien
`CORS_ORIGINS` y `PUBLIC_REPORT_BASE_URL` en el API.

## Activacion regulatoria

Las reglas oficiales se cargan como pendientes de revision. Despues del
despliegue, un usuario `ADMIN` debe revisar fuente, version, vigencia y umbral,
y aprobar cada mercado desde el dashboard. La aprobacion no se inventa ni se
realiza automaticamente; cualquier cambio posterior invalida la aprobacion y
obliga a una nueva revision.
