from pathlib import Path

from ultralytics import YOLO


ROOT = Path(__file__).resolve().parents[1]
WEIGHTS = ROOT / "artifacts" / "wssv" / "wssv-detector" / "weights" / "best.pt"


def main() -> None:
    if not WEIGHTS.exists():
        raise FileNotFoundError(f"Missing trained WSSV weights: {WEIGHTS}")

    YOLO(str(WEIGHTS)).export(format="tflite", int8=True, data=str(ROOT / "data" / "wssv" / "dataset.yaml"))


if __name__ == "__main__":
    main()
