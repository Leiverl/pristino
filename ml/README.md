# Machine Learning de Pristino

Infraestructura reproducible de preparación, validación, entrenamiento y exportación. Ningún modelo de este repositorio está científicamente validado para diagnóstico ni aprobado para uso productivo.

## Estado integrado

La aplicación móvil incluye un artefacto WSSV para demostrar el flujo completo:

| Campo | Valor |
| --- | --- |
| Archivo | `apps/mobile/assets/models/wssv-yolo11n-cls-224-fp32.tflite` |
| Version | `wssv-yolo11n-cls-224-fp32-2026-07-22` |
| Arquitectura | Ultralytics YOLO11n-cls, clasificacion binaria |
| Entrada | `float32`, NHWC `1x224x224x3` |
| Salida | `1x2`, probabilidades `Healthy`, `WSSV` |
| Clases | `Healthy`, `WSSV` |
| SHA-256 | `85ef0dc5144a0dfb4f680b41f555479c27e28948355e7a7a22278760ff6c7598` |
| Estado de confianza | `validated: false`, enviado como `MODEL_UNVALIDATED` |

La app implementa captura con Expo Camera, preparacion de la imagen confirmada, inferencia local, lectura de probabilidades, resultado inconcluso, fallback manual, persistencia offline y envio al API. El modelo no localiza ni cuenta lesiones: ese dato permanece como una observacion manual. Expo Go no incluye el runtime TFLite; la prueba del modelo requiere el APK nativo.

El checkpoint recibido se convirtio y comparo contra TFLite con una entrada determinista; la diferencia maxima fue `4.17e-7`. Aun faltan el manifiesto de entrenamiento, fingerprint verificable del dataset, metricas reproducibles, cohorte externa PCR, validacion en dispositivo y aprobacion cientifica. La licencia embebida no fue declarada en el checkpoint recibido y debe verificarse antes de distribucion comercial.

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

## Estado de integracion

Actualizado el 22 de julio de 2026: el APK integra el clasificador indicado en la tabla inicial y lo ejecuta despues de confirmar la fotografia. La camara usa exclusivamente `expo-camera`; no ejecuta inferencia continua sobre la previsualizacion. La integracion tecnica no cambia su nivel de confianza: los resultados enviados al API conservan procedencia de modelo no validado y requieren validacion cientifica antes de cualquier uso diagnostico, regulatorio o comercial definitivo.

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
