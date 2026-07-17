# Pristino ML

Este directorio contiene pipelines reproducibles, no modelos clinicamente validados.

## WSSV

El dataset debe usar formato YOLO:

```text
ml/data/wssv/
  images/train
  images/val
  labels/train
  labels/val
  dataset.yaml
```

Entrenamiento y exportacion:

```bash
python -m venv .venv
.venv/Scripts/pip install -r ml/requirements.txt
.venv/Scripts/python ml/wssv/train.py
.venv/Scripts/python ml/wssv/export.py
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

Copiar los artefactos aprobados a `apps/mobile/assets/models/` y actualizar `model-manifest.json`.
