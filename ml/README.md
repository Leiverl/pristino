# Machine Learning de Pristino

Infraestructura reproducible de preparación, validación, entrenamiento y exportación. Ningún modelo de este repositorio está científicamente validado para diagnóstico ni aprobado para uso productivo.

## Estado integrado

La aplicación móvil incluye un artefacto WSSV para demostrar el flujo completo:

| Campo | Valor |
| --- | --- |
| Archivo | `apps/mobile/assets/models/wssv-yolo11n-512-fp32.tflite` |
| Versión | `wssv-yolo11n-512-fp32-2026-07-20` |
| Arquitectura | Ultralytics YOLO11n, detección |
| Entrada | `float32`, NCHW `1x3x512x512` |
| Salida | `1x7x5376` |
| Clases | `BG`, `Healthy`, `WSSV` |
| SHA-256 | `776e8b0f11be253d3b0491b0caf510f6ef603faee0cb785441bd2e0728d30f66` |
| Estado de confianza | `validated: false`, enviado como `MODEL_UNVALIDATED` |

La app implementa carga nativa, preparación de imagen, inferencia, posprocesamiento YOLO11, NMS, resultado inconcluso, fallback manual, persistencia offline y envío al API. Expo Go no incluye el runtime TFLite; la prueba requiere el APK nativo.

Faltan pesos fuente, manifiesto de entrenamiento, fingerprint verificable del dataset, métricas reproducibles, cohorte externa PCR, validación de paridad y aprobación científica. La metadata embebida declara AGPL-3.0 y debe revisarse antes de distribución comercial.

## Pipeline WSSV

El notebook de Google Colab automatiza entrenamiento y exportación:

[Abrir Pristino WSSV en Colab](https://colab.research.google.com/github/Leiverl/pristino/blob/main/ml/wssv/pristino_wssv_colab.ipynb)

Para preparar `Shrimp Disease Image BD v3` sin modificar la fuente, conserva juntas las fotografías del mismo ejemplar:

```bash
.venv/Scripts/python -m ml.wssv.prepare_shrimp_disease_bd \
  --source "RUTA/Root" \
  --output "RUTA/pristino-wssv" \
  --zip
```

El dataset local esperado es:

```text
ml/data/wssv/
  images/train
  images/val
  labels/train
  labels/val
  dataset.yaml
```

El preflight rechaza etiquetas YOLO inválidas, clases no declaradas, imágenes corruptas, labels huérfanos, duplicados y fuga entre `train` y `val`. También produce un fingerprint SHA-256 reproducible.

En Windows, desde la raíz:

```bash
python -m venv .venv
.venv/Scripts/pip install -r ml/requirements.txt
.venv/Scripts/python -m ml.wssv.validate_dataset
.venv/Scripts/python -m ml.wssv.train
.venv/Scripts/python -m ml.wssv.export
```

La validación escribe `ml/artifacts/wssv/dataset-validation.json`. Entrenamiento y exportación escriben artefactos auditables en `ml/artifacts/wssv/`.

## Pruebas del pipeline

Las pruebas del validador no requieren TensorFlow ni Ultralytics:

```bash
.venv/Scripts/pip install -r ml/requirements-validation.txt
.venv/Scripts/python -m unittest discover -s ml/tests -p "test_*.py"
```

La raíz expone los equivalentes `npm run ml:test` y `npm run ml:wssv:validate` cuando Python y sus dependencias están disponibles.

## Metabisulfito

El pipeline espera `ml/data/metabisulfite/labels.csv`:

```text
image_path,ppm
```

Cada concentración debe proceder de una medición analítica trazable. La estimación visual es cribado, no sustituye un ensayo químico:

```bash
.venv/Scripts/python ml/metabisulfite/train.py
```

No hay actualmente un artefacto de metabisulfito integrado en mobile.

## Criterios para publicar un modelo

Antes de cambiar `validated` a `true` deben existir y revisarse:

- Versión, fecha y código exacto de entrenamiento.
- Licencia y cadena de procedencia del dataset.
- Separación por ejemplar sin fuga entre conjuntos.
- Fingerprint SHA-256 del dataset y hash de pesos.
- Métricas internas completas e intervalo de confianza.
- Evaluación externa ciega contra referencia PCR o analítica apropiada.
- Paridad entre el framework de entrenamiento y TFLite en dispositivo.
- Umbrales, rango de uso, limitaciones y aprobación responsable.
- Manifiesto `training-run.json` y revisión de licencia comercial.

Solo después de esa aprobación se copia el artefacto a `apps/mobile/assets/models/` y se actualiza `apps/mobile/src/ml/model-manifest.json`. Entrenar o exportar correctamente no equivale a validación científica.
