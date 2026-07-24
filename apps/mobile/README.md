# Aplicación móvil de Pristino

Aplicación Expo 57 y React Native 0.86 para captura en planta, operación sin conexión e inferencia WSSV local demostrativa.

## Flujo disponible

- Inicio de sesión con credenciales creadas por un administrador.
- Resumen de lotes, inspecciones, reportes, fotografías y alertas.
- Captura de fotografía y registro idempotente de inspecciones.
- Cribado WSSV local con TFLite y alternativa manual cuando no puede ejecutarse.
- Evidencia sanitaria, laboratorio sandbox y semáforo por mercado.
- Expediente, reportes públicos, sincronización y perfil.
- Tema claro/oscuro, interfaz adaptable y notificaciones temporales.

La barra inferior contiene `Resumen`, `Inspección`, `Sanidad`, `Expediente` y `Perfil`. La navegación autenticada se controla por estado dentro de `App.tsx`; no usa Expo Router.

La identidad móvil usa un icono propio de Pristino en el lanzador, el icono adaptativo y temático de Android, el favicon web, el encabezado interno y la pantalla de inicio clara/oscura. Los maestros, el wordmark vectorial y el generador reproducible se conservan en `assets/brand/`.

## Copiloto Pristino

El botón flotante `Copiloto` abre un asistente contextual que funciona sin claves ni API de pago:

- Chat escrito y dictado en español.
- Respuestas habladas con perfil de voz femenina o masculina, repetición por mensaje y control de sonido persistente.
- Resumen del lote, semáforos, laboratorio, sanidad, reportes y sincronización.
- Listado y selección de lotes, navegación a las cinco secciones y espera automática de la traza al cambiar de lote.
- Preparación de borradores de inspección y sanidad mediante instrucciones naturales, incluidas las declaraciones explícitas de WSSV y metabisulfito.
- Reinicio de conversación sin cerrar la sesión.

El asistente no envía formularios ni crea registros automáticamente. Prepara los campos y abre la sección correspondiente para que el usuario revise y confirme. El perfil de voz y el estado de las respuestas habladas se guardan en SecureStore.

`expo-speech-recognition` requiere un APK nativo. Si el dispositivo no tiene servicio de reconocimiento o necesita conexión para transcribir, el chat escrito y las respuestas habladas siguen disponibles. Ejemplos:

```text
¿Cómo está el semáforo?
¿Qué falta para completar el lote?
¿Qué lotes hay?
Prepara inspección con WSSV negativo, metabisulfito 42 y confianza 92.
Prepara inspección con WSSV no evaluado y metabisulfito no medido.
Prepara sanidad con temperatura 36,5, sin síntomas, sin heridas y apto.
```

## Configuración del API

`App.tsx` usa `EXPO_PUBLIC_API_URL` cuando está definida y, en caso contrario, usa el endpoint Railway actual como valor predeterminado. Para cambiar de entorno, define una URL accesible desde el dispositivo:

```dotenv
EXPO_PUBLIC_API_URL=https://pristino-production.up.railway.app
```

`localhost` dentro del emulador o teléfono apunta al propio dispositivo, no al computador. Para desarrollo local usa la IP LAN del equipo o la dirección especial del emulador Android y agrega el origen web necesario al CORS del API cuando corresponda.

El perfil EAS `preview` inyecta explícitamente el API Railway actual. No se requieren claves de laboratorio para usar el sandbox.

## Desarrollo

Desde la raíz:

```bash
npm run dev:mobile
```

Comandos útiles en Metro:

- `a`: abrir Android.
- `w`: abrir web.
- `r`: recargar.
- `j`: abrir el depurador.
- `Ctrl+C`: detener Metro.

Los errores de JavaScript aparecen en la terminal de Metro y en el depurador. Los errores nativos también pueden consultarse con `adb logcat`.

## APK nativo y TFLite

El modelo integrado esta en `assets/models/wssv-yolo11n-cls-224-fp32.tflite` y su manifiesto en `src/ml/model-manifest.json`. Es un clasificador visual binario (`Healthy` / `WSSV`) y `react-native-fast-tflite` es un modulo nativo:

- Expo Go no contiene este runtime y solo permite continuar con el flujo manual.
- La inferencia real del artefacto requiere un APK compilado con EAS o `expo run:android`.
- La versión actual se registra como `MODEL_UNVALIDATED`; no representa diagnóstico ni validación científica.

Genera el APK de prueba desde `apps/mobile`:

```bash
npx eas build --profile preview --platform android
```

El perfil usa distribución interna, incrementa el número de versión remoto y produce un APK. La cola gratuita de EAS puede tardar; el estado `Queued` no es un error.

## Cola offline

En Android/iOS, `src/offline-queue.ts` usa SQLite. Cada operación conserva un `clientRequestId` UUID estable y, después de cargar una foto, guarda su `photoId` antes de crear la inspección. No se deben regenerar esos identificadores durante reintentos.

La variante web usa `src/offline-queue.web.ts`. Web sirve para revisar interfaz y flujos compatibles, pero no sustituye la prueba del APK para cámara, SecureStore, SQLite y TFLite.

## Verificación

```bash
npm run typecheck --workspace @pristino/mobile
```

Antes de distribuir un APK, verifica en un dispositivo físico:

1. Inicio y cierre de sesión.
2. Permiso y captura de cámara.
3. Inferencia WSSV y fallback manual.
4. Registro de inspección con y sin conexión.
5. Sincronización sin duplicados.
6. Laboratorio sandbox y actualización del semáforo.
7. Apertura del reporte público y del PDF firmado.
8. Permiso de micrófono, dictado, voz femenina/masculina, repetición de respuestas y persistencia del control de sonido.
9. Consulta de un lote distinto al activo, confirmando que el Copiloto espere la carga de su traza antes de responder.
10. Preparación de inspección y sanidad por voz, verificando los campos antes de confirmar manualmente cada registro.

Consulta también [ML](../../ml/README.md) y [laboratorio sandbox](../../docs/LABORATORY_SANDBOX.md).
