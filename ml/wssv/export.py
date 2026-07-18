import json
from pathlib import Path

try:
    from .validate_dataset import file_sha256, validate_dataset, write_report, write_resolved_dataset
except ImportError:
    from validate_dataset import file_sha256, validate_dataset, write_report, write_resolved_dataset


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "artifacts" / "wssv"
DATASET = ROOT / "data" / "wssv" / "dataset.yaml"
VALIDATION_REPORT = OUTPUT / "dataset-validation.json"
RESOLVED_DATASET = OUTPUT / "resolved-dataset.yaml"
TRAINING_RUN = OUTPUT / "training-run.json"


def main() -> None:
    report = validate_dataset(DATASET)
    write_report(report, VALIDATION_REPORT)
    if report["errors"]:
        details = "\n".join(f"- {error}" for error in report["errors"])
        raise ValueError(f"WSSV dataset preflight failed:\n{details}")
    write_resolved_dataset(DATASET, RESOLVED_DATASET)

    if not TRAINING_RUN.is_file():
        raise FileNotFoundError(f"Missing WSSV training manifest: {TRAINING_RUN}")
    training_run = json.loads(TRAINING_RUN.read_text(encoding="utf-8"))
    if training_run.get("datasetFingerprintSha256") != report["fingerprintSha256"]:
        raise ValueError("Trained WSSV weights do not belong to the current dataset fingerprint")
    weights = (OUTPUT / str(training_run.get("weights", ""))).resolve()
    if OUTPUT.resolve() not in weights.parents or not weights.is_file():
        raise FileNotFoundError(f"Invalid or missing WSSV weights path: {weights}")
    if training_run.get("weightsSha256") != file_sha256(weights):
        raise ValueError("WSSV weights hash does not match the training manifest")

    from ultralytics import YOLO

    YOLO(str(weights)).export(format="tflite", int8=True, data=str(RESOLVED_DATASET))


if __name__ == "__main__":
    main()
