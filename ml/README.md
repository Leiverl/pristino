# Pristino ML

Este directorio contiene pipelines reproducibles, no modelos clinicamente validados.

## WSSV

Notebook listo para Google Colab:

[Abrir Pristino WSSV en Colab](https://colab.research.google.com/github/Leiverl/pristino/blob/main/ml/wssv/pristino_wssv_colab.ipynb)

El notebook acepta una carpeta de Google Drive o un ZIP ya anotado, ejecuta todo el
pipeline y devuelve un ZIP con pesos, TFLite, metricas, fingerprint y manifiesto.

Para preparar automaticamente la descarga original `Shrimp Disease Image BD v3` sin
modificarla, usa su carpeta `Root` como fuente. El script conserva juntas las distintas
fotos del mismo ejemplar, usa WSSV anotado como positivo y Healthy/BG como negativos:

```bash
.venv/Scripts/python -m ml.wssv.prepare_shrimp_disease_bd \
  --source "RUTA/Root" \
  --output "RUTA/pristino-wssv" \
  --zip
```

Sube el ZIP resultante a `MyDrive/pristino-wssv-ready.zip` y conserva la opcion
predeterminada `SOURCE = 'drive_zip'` en Colab. Tambien puedes subir la carpeta
extraida y usar `SOURCE = 'drive'`.

El dataset debe usar el perfil local WSSV de YOLO mostrado abajo. El preflight admite
un directorio local por split e imagenes JPEG o PNG; no admite listas, archivos de
rutas ni URLs. Esta restriccion mantiene el entrenamiento y el fingerprint auditables:

```text
ml/data/wssv/
  images/train
  images/val
  labels/train
  labels/val
  dataset.yaml
```

Primero valida el dataset. El preflight rechaza etiquetas YOLO invalidas, clases no
declaradas, imagenes corruptas por firma, labels huerfanos, contenido duplicado y
fuga entre `train` y `val`. Tambien genera un hash SHA-256 reproducible del dataset:

```bash
python -m venv .venv
.venv/Scripts/pip install -r ml/requirements.txt
.venv/Scripts/python -m ml.wssv.validate_dataset
```

El reporte se escribe en `ml/artifacts/wssv/dataset-validation.json`. El fingerprint
depende de clases, rutas logicas y bytes de imagenes/labels; no cambia por comentarios,
formato del YAML ni por mover la carpeta. El entrenamiento genera un YAML interno con
rutas absolutas y ejecuta el mismo preflight antes de cargar Ultralytics:

```bash
.venv/Scripts/python -m ml.wssv.train
.venv/Scripts/python -m ml.wssv.export
```

Las pruebas del validador no necesitan TensorFlow ni Ultralytics:

```bash
.venv/Scripts/python -m unittest discover -s ml/tests -p test_*.py
```

## Metabisulfito

Se requiere `ml/data/metabisulfite/labels.csv` con columnas:

```text
image_path,ppm
```

Cada etiqueta debe provenir de laboratorio. El resultado visual es cribado y nunca sustituye el analisis quimico.

```bash
.venv/Scripts/python ml/metabisulfite/train.py
```

## Publicacion

Solo publicar un modelo si cumple las metricas documentadas y conserva:

- version
- fecha de entrenamiento
- hash del dataset
- metricas de validacion
- rango de uso admitido
- fingerprint SHA-256 del dataset producido por el preflight
- hash SHA-256 de los pesos y manifiesto `training-run.json`

Copiar los artefactos aprobados a `apps/mobile/assets/models/` y actualizar `model-manifest.json`.
