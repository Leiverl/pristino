# Despliegue regulatorio y laboratorio en Railway

## Servicio API

El servicio usa `/railway.json`. Su predeploy ejecuta las migraciones antes de
iniciar el API. `DATABASE_URL` y `DIRECT_URL` deben pertenecer al mismo proyecto
Supabase y estar disponibles durante el predeploy.

La regulacion y el laboratorio sandbox no requieren variables nuevas. El API
arranca con la configuracion existente y la simulacion funciona desde la
pestana **Evidencia** del dashboard para usuarios `ADMIN` y `SUPERVISOR`.

## Laboratorio real futuro

Solo cuando exista un proveedor real se configuraran:

```env
LAB_WEBHOOK_SECRET=<secreto-aleatorio-de-32-o-mas-caracteres>
LAB_ALLOWED_ACCREDITATIONS=SAE:SAE-LEN-0000
```

Las identidades adicionales se separan por comas en formato
`ORGANISMO:NUMERO`. Si estas variables se omiten, el canal productivo rechaza
webhooks y el sandbox interno sigue funcionando.

## Worker y clientes

El worker usa `/railway-worker.json`, mantiene una sola replica y recibe su
`DATABASE_URL`. No necesita variables de laboratorio. El dashboard conserva
`NEXT_PUBLIC_API_URL` en Vercel y mobile conserva `EXPO_PUBLIC_API_URL`.

## Activacion regulatoria

Las reglas oficiales se cargan pendientes de revision. Un usuario `ADMIN` debe
revisar fuente, version, vigencia y umbral, y aprobar cada mercado desde el
dashboard. Cualquier cambio posterior invalida la aprobacion y obliga a una
nueva revision.
