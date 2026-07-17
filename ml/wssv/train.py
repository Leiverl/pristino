from pathlib import Path

from ultralytics import YOLO


ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / "data" / "wssv" / "dataset.yaml"
OUTPUT = ROOT / "artifacts" / "wssv"


def main() -> None:
    if not DATASET.exists():
        raise FileNotFoundError(f"Missing WSSV dataset definition: {DATASET}")

    model = YOLO("yolov8n.pt")
    model.train(
        data=str(DATASET),
        epochs=100,
        imgsz=640,
        batch=16,
        patience=20,
        project=str(OUTPUT),
        name="wssv-detector",
        seed=42,
    )


if __name__ == "__main__":
    main()
