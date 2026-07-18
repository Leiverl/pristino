import json
from pathlib import Path

try:
    from .validate_dataset import file_sha256, validate_dataset, write_report, write_resolved_dataset
except ImportError:
    from validate_dataset import file_sha256, validate_dataset, write_report, write_resolved_dataset


ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / "data" / "wssv" / "dataset.yaml"
OUTPUT = ROOT / "artifacts" / "wssv"
VALIDATION_REPORT = OUTPUT / "dataset-validation.json"
RESOLVED_DATASET = OUTPUT / "resolved-dataset.yaml"
TRAINING_RUN = OUTPUT / "training-run.json"
TRAINING_PROFILE = "yolov8n-e100-i640-b16-p20-s42"


def main() -> None:
    report = validate_dataset(DATASET)
    write_report(report, VALIDATION_REPORT)
    if report["errors"]:
        details = "\n".join(f"- {error}" for error in report["errors"])
        raise ValueError(f"WSSV dataset preflight failed:\n{details}")
    write_resolved_dataset(DATASET, RESOLVED_DATASET)

    from ultralytics import YOLO

    run_name = f"wssv-{TRAINING_PROFILE}-{report['fingerprintSha256'][:12]}"
    TRAINING_RUN.unlink(missing_ok=True)
    model = YOLO("yolov8n.pt")
    model.train(
        data=str(RESOLVED_DATASET),
        epochs=100,
        imgsz=640,
        batch=16,
        patience=20,
        project=str(OUTPUT),
        name=run_name,
        seed=42,
        exist_ok=True,
    )
    weights = OUTPUT / run_name / "weights" / "best.pt"
    if not weights.is_file():
        raise FileNotFoundError(f"Training completed without expected best weights: {weights}")
    TRAINING_RUN.write_text(
        json.dumps(
            {
                "schemaVersion": 1,
                "datasetFingerprintSha256": report["fingerprintSha256"],
                "trainingProfile": TRAINING_PROFILE,
                "weights": weights.relative_to(OUTPUT).as_posix(),
                "weightsSha256": file_sha256(weights),
            },
            indent=2,
            sort_keys=True,
        )
        + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
