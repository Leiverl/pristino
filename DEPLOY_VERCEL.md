# Deploy Del Dashboard En Vercel

## Importar

1. Abrir `https://vercel.com/new`.
2. Importar `Leiverl/pristino`.
3. Configurar **Root Directory** como `apps/dashboard`.
4. Mantener **Framework Preset** en `Next.js`.

Vercel detecta el workspace npm y el `vercel.json` incluido en esa carpeta.

## Variable

Agregar en Production, Preview y Development:

```env
NEXT_PUBLIC_API_URL=https://pristino-production.up.railway.app
```

## Despues Del Primer Deploy

Copiar el dominio definitivo de Vercel y actualizar en Railway:

```env
CORS_ORIGINS=https://tu-dominio.vercel.app,http://localhost:3000
PUBLIC_REPORT_BASE_URL=https://tu-dominio.vercel.app/public/report
```

Luego ejecutar un redeploy del API Railway.
