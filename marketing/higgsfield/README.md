# Produccion de campana Pristino

Este directorio contiene la planeacion y los entregables promocionales creados con Higgsfield y herramientas locales.

## Presupuesto gratuito

- Saldo inicial: 10 creditos.
- Imagen maestra `image_auto`: 2 creditos.
- El plan Free rechazo `seedance_2_0_mini` antes de crear el trabajo porque exige Basic; no consumio creditos.
- Videos, subtitulos, audio, adaptaciones e infografia: render local, 0 creditos.
- Saldo final verificado: 8 creditos.

No es necesario contratar un plan ni registrar un metodo de pago para usar estos entregables.

## Entregables

- `assets/pristino-promo-16x9.mp4`: video principal de 48 segundos, 1920x1080, H.264 + AAC.
- `assets/pristino-social-9x16.mp4`: clip vertical de 18 segundos, 1080x1920, H.264 + AAC.
- `assets/pristino-flow-infographic-4k.png`: infografia horizontal 3840x2160.
- `assets/pristino-poster-9x16.png`: poster vertical 2160x3840.
- `assets/pristino-key-visual-16x9.png`: imagen maestra 2K generada en Higgsfield.
- `assets/pristino-public-report.png`: captura real del visor publico con datos DEMO.

## Regeneracion local

Requisitos:

- Node.js con el paquete `sharp` disponible para `render-assets.cjs`.
- FFmpeg accesible como `ffmpeg` desde PowerShell.
- Los archivos fuente dentro de `assets/`, incluida la imagen maestra.

Desde la raiz del repositorio, configura `NODE_PATH` con la carpeta `node_modules`
que contiene `sharp` y ejecuta:

```powershell
$env:NODE_PATH="RUTA\AL\NODE_MODULES"
node marketing\higgsfield\render-assets.cjs
powershell.exe -NoProfile -ExecutionPolicy Bypass -File marketing\higgsfield\render-video.ps1
```

`render-assets.cjs` actualiza la infografia PNG y el poster vertical.
`render-video.ps1` vuelve a producir ambos MP4 y usa los subtitulos incluidos.

## Alcance de confianza

Las escenas generadas son recreaciones publicitarias. Las capturas reales de producto pueden mostrar datos DEMO, pero nunca secretos, credenciales ni evidencia privada. Ningun archivo generado por Higgsfield se incorpora a reportes, inspecciones o resultados de laboratorio de Pristino.
