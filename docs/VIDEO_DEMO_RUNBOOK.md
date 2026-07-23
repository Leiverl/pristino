# Guion de demostracion integral

Este recorrido utiliza datos DEMO y el laboratorio sandbox integrado. Es idempotente: puede ejecutarse antes de cada grabacion para recuperar los escenarios.

## 1. Preparar datos

```powershell
$env:DEMO_API_BASE_URL = 'https://tu-api.example'
npm run demo:seed
```

El script prepara `DEMO-LOTE-001` con inspeccion, sanidad, laboratorio ficticio, reporte, QR y visor publico; `DEMO-LOTE-002` con escenario RED; y `DEMO-LOTE-003` para registrar una nueva inspeccion desde la app.

| Rol | Correo | Contrasena |
| --- | --- | --- |
| Administrador | `administrador@gmail.com` | `Admin123!` |
| Supervisor | `supervisor@gmail.com` | `Supervisor123!` |
| Importador | `importador@gmail.com` | `Importador123!` |

## 2. Recorrido de dashboard

1. Iniciar sesion como Administrador y seleccionar `DEMO-LOTE-001`.
2. Mostrar custodia, inspeccion, control sanitario y evidencia ficticia de laboratorio.
3. Abrir el expediente, el PDF, QR, hash y reporte publico en otra pestana.
4. Abrir `DEMO-LOTE-002` para mostrar el contraste RED y el motivo del hallazgo.
5. En `Mercados`, mostrar fuente, version, vigencia e historial de revision de cada regla.

## 3. Recorrido de app movil

1. Usar el APK EAS nativo para incluir camara a pantalla completa, SQLite y analisis TFLite de la fotografia confirmada.
2. Iniciar sesion como Supervisor, abrir `Inspeccion` y elegir `DEMO-LOTE-003`.
3. Capturar una foto, revisar el resultado WSSV o completar el fallback manual, y enviar la inspeccion.
4. Abrir `Expediente`, generar el reporte y emitir el resultado ficticio de laboratorio.
5. Para mostrar offline, apagar datos o Wi-Fi, registrar otra inspeccion, confirmar la cola local y restaurar la red para sincronizar sin duplicado.

## 4. Comprobacion antes de grabar

- API, worker y dashboard responden con `200`.
- APK y dashboard apuntan al mismo API.
- El visor publico abre sin sesion y el PDF abre desde su URL firmada.
- `DEMO-LOTE-001` tiene evidencia sandbox completa y `DEMO-LOTE-002` conserva el escenario RED.
- No usar datos personales reales ni credenciales diferentes de las cuentas DEMO.

Las etiquetas `DEMO`, `SANDBOX` y `modelo no validado` describen procedencia, pero no bloquean ningun flujo de grabacion.
