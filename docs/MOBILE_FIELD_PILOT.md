# Piloto de campo de la app movil

El piloto valida la operacion movil; no valida cientificamente WSSV ni reemplaza evidencia de laboratorio.

## Cobertura minima

- Tres dispositivos Android fisicos de fabricantes o gamas distintas.
- Una version actual y una version anterior de Android soportada por el equipo piloto.
- Red Wi-Fi, datos moviles y escenario sin internet.
- APK EAS nativo. Expo Go permite revisar la camara, pero no cuenta para validar SQLite, SecureStore ni el runtime TFLite del APK.

## Escenarios obligatorios por dispositivo

1. Inicio y cierre de sesion.
2. Permiso de camara, captura enfocada y reintento de foto.
3. Inspeccion online con foto, observaciones y consulta de expediente.
4. Inspeccion sin red: confirmar que queda en cola sin duplicado.
5. Reconexion: sincronizar, comprobar `photoId` estable y cola en cero.
6. Interrupcion durante carga, cierre/reapertura de app y reintento posterior.
7. Fallback manual si el runtime TFLite no esta disponible o el resultado es inconcluso.
8. Consulta de reporte publico y PDF cuando el entorno lo permita.

## Criterios de aceptacion

- Cero inspecciones duplicadas por `clientRequestId` durante reintentos.
- Cero fotos perdidas despues de una sincronizacion exitosa.
- Toda alerta visible describe si el dato es manual, sandbox o modelo no validado.
- El operador puede completar la inspeccion con conectividad intermitente sin necesitar un secreto tecnico.
- Cada participante recibe capacitacion y firma la lista de asistencia del piloto.

## Capacitacion de inspectores

Duracion inicial: 60 minutos. Cubrir seleccion de lote, calidad de foto, limites del cribado WSSV, registro factual de hallazgos, cola offline, sincronizacion, proteccion de credenciales y escalamiento de YELLOW/RED. Hacer una practica supervisada antes de la primera captura real.

## Evidencia del piloto

Guardar un JSON por ejecucion y validarlo antes del cierre:

```json
{
  "pilotId": "PILOT-2026-001",
  "devices": [
    {
      "id": "android-a",
      "platform": "android",
      "osVersion": "16",
      "appVersion": "1.0.0",
      "tests": {
        "login": true,
        "camera": true,
        "offlineCapture": true,
        "syncAfterReconnect": true,
        "wssvFallback": true,
        "publicReport": true
      }
    }
  ],
  "training": { "trainer": "Nombre", "attendees": 3, "completedAt": "2026-07-22T12:00:00.000Z" }
}
```

```bash
npm run field:verify -- ruta/al/resultado-del-piloto.json
```
