# Deploy Del Dashboard En Vercel

## Importar

1. Abrir `https://vercel.com/new`.
2. Importar `Leiverl/pristino`.
3. Configurar **Root Directory** como `apps/dashboard`.
4. Mantener **Framework Preset** en `Next.js`.

Vercel detecta el workspace npm y el `vercel.json` incluido en esa carpeta.

## Variables Por Entorno

`NEXT_PUBLIC_API_URL` es obligatoria y no tiene fallback. Cada despliegue debe
apuntar al API del mismo entorno:

```env
Production:  NEXT_PUBLIC_API_URL=https://pristino-production.up.railway.app
Preview:     NEXT_PUBLIC_API_URL=https://tu-api-staging.up.railway.app
Development: NEXT_PUBLIC_API_URL=http://localhost:3001
```

Preview y Development nunca deben escribir en la base productiva.

## Despues Del Primer Deploy

Copiar el dominio definitivo de Vercel y actualizar en Railway:

```env
CORS_ORIGINS=https://pristino-dashboard.vercel.app,http://localhost:3000
PUBLIC_REPORT_BASE_URL=https://pristino-dashboard.vercel.app/public/report
```

Luego ejecutar un redeploy del API Railway.

El API de staging debe autorizar por separado los dominios Preview necesarios.
No uses comodines de Vercel en el API productivo.
