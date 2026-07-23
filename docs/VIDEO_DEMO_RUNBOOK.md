# Guion de demostracion integral

Este recorrido utiliza datos DEMO y el laboratorio sandbox integrado. El reinicio elimina todos los registros operativos de la empresa DEMO y genera nuevamente los tres lotes de presentacion; no modifica cuentas, empresa ni reglas base.

## 1. Preparar datos

```powershell
$env:DEMO_API_BASE_URL = 'https://pristino-production.up.railway.app'
npm run demo:reset
```

El script prepara `DEMO-LOTE-001` con inspeccion, sanidad, laboratorio ficticio, reporte, QR y visor publico; `DEMO-LOTE-002` con escenario RED; y deja `DEMO-LOTE-003` pendiente para registrar una nueva inspeccion desde la app. Si se repite el comando, el escenario vuelve exactamente a ese estado inicial.

| Rol | Correo | Contrasena |
| --- | --- | --- |
| Administrador | `administrador@gmail.com` | `Admin123!` |
| Supervisor | `supervisor@gmail.com` | `Supervisor123!` |
| Importador | `importador@gmail.com` | `Importador123!` |

## 2. Recorrido de dashboard

1. Abrir `https://pristino-dashboard.vercel.app`, iniciar sesion como Administrador y seleccionar `DEMO-LOTE-001`.
2. Mostrar custodia, inspeccion, control sanitario y evidencia ficticia de laboratorio.
3. Abrir el expediente, el PDF, QR, hash y reporte publico en otra pestana.
4. Abrir `DEMO-LOTE-002` para mostrar el contraste RED y el motivo del hallazgo.
5. En `Mercados`, mostrar fuente, version, vigencia e historial de revision de cada regla.
6. Cerrar sesion para mostrar la notificacion temporal y finalizar el recorrido web.

## 3. Recorrido de app movil

1. Usar el APK EAS nativo para incluir camara a pantalla completa, SQLite y analisis TFLite de la fotografia confirmada.
2. Iniciar sesion como Supervisor, abrir `Inspeccion` y elegir `DEMO-LOTE-003`.
3. Capturar una foto a pantalla completa, confirmarla, revisar el resultado WSSV o completar el resultado manual y enviar la inspeccion.
4. Abrir `Expediente`, emitir el resultado ficticio de laboratorio y generar el reporte verificable.
5. Para mostrar offline, apagar datos o Wi-Fi, registrar otra inspeccion, confirmar la cola local y restaurar la red para sincronizar sin duplicado.

## 4. Comprobacion antes de grabar

- `https://pristino-production.up.railway.app/health` responde como saludable y el dashboard carga sin errores.
- APK y dashboard apuntan al mismo API.
- El visor publico abre sin sesion y el PDF abre desde su URL firmada.
- `DEMO-LOTE-001` tiene evidencia sandbox completa y `DEMO-LOTE-002` conserva el escenario RED.
- No usar datos personales reales ni credenciales diferentes de las cuentas DEMO.

Las etiquetas `DEMO`, `SANDBOX` y `modelo no validado` describen procedencia, pero no bloquean ningun flujo de grabacion.
