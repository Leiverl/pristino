from __future__ import annotations

import argparse
import hashlib
import json
import math
from collections import Counter, defaultdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml
from PIL import Image, UnidentifiedImageError


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATASET = ROOT / "data" / "wssv" / "dataset.yaml"
DEFAULT_REPORT = ROOT / "artifacts" / "wssv" / "dataset-validation.json"
IMAGE_EXTENSIONS = {".jpeg", ".jpg", ".png"}


def _ordered_class_names(mapping: dict[Any, Any]) -> list[str]:
    normalized: dict[int, str] = {}
    for key, value in mapping.items():
        if isinstance(key, bool) or not (
            isinstance(key, int) or (isinstance(key, str) and key.isdigit())
        ):
            raise ValueError("dataset.yaml class indexes must be integers")
        normalized_key = int(key)
        if normalized_key in normalized:
            raise ValueError("dataset.yaml contains duplicate class indexes")
        normalized[normalized_key] = str(value)
    expected = list(range(len(normalized)))
    if sorted(normalized) != expected:
        raise ValueError("dataset.yaml class indexes must be contiguous from 0")
    return [normalized[index] for index in expected]


def _read_dataset_config(dataset_file: Path) -> tuple[Path, dict[str, Path], list[str]]:
    values = yaml.safe_load(dataset_file.read_text(encoding="utf-8"))
    if not isinstance(values, dict):
        raise ValueError("dataset.yaml must contain a YAML mapping")

    names_value = values.get("names")
    if isinstance(names_value, list) and all(isinstance(name, str) for name in names_value):
        names = names_value
    elif isinstance(names_value, dict):
        names = _ordered_class_names(names_value)
    else:
        raise ValueError("dataset.yaml must define class names")
    if not names or any(not name.strip() for name in names):
        raise ValueError("dataset.yaml class names must be non-empty strings")
    if "nc" in values and values["nc"] != len(names):
        raise ValueError("dataset.yaml nc must match the number of class names")

    if not values.get("train") or not values.get("val"):
        raise ValueError("dataset.yaml must define train and val paths")

    root_value = values.get("path", ".")
    if not isinstance(root_value, str):
        raise ValueError("dataset.yaml path must be a local directory string")
    dataset_root = Path(root_value)
    if not dataset_root.is_absolute():
        dataset_root = dataset_file.parent / dataset_root
    dataset_root = dataset_root.resolve()

    split_paths: dict[str, Path] = {}
    for split in ("train", "val"):
        split_value = values[split]
        if not isinstance(split_value, str) or "://" in split_value or split_value.endswith(".txt"):
            raise ValueError(
                f"The WSSV profile requires one local image directory for the {split} split"
            )
        split_path = Path(split_value)
        if not split_path.is_absolute():
            split_path = dataset_root / split_path
        split_paths[split] = split_path.resolve()

    return dataset_root, split_paths, names


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _has_valid_signature(path: Path) -> bool:
    try:
        with Image.open(path) as image:
            width, height = image.size
            image_format = image.format
            image.verify()
        with Image.open(path) as image:
            image.load()
        expected_format = "PNG" if path.suffix.lower() == ".png" else "JPEG"
        if image_format != expected_format or width < 10 or height < 10:
            return False
        if expected_format == "JPEG" and not path.read_bytes().endswith(b"\xff\xd9"):
            return False
        return True
    except (OSError, UnidentifiedImageError):
        return False


def _label_path(image: Path, image_root: Path, label_root: Path) -> Path:
    return (label_root / image.relative_to(image_root)).with_suffix(".txt")


def _label_root(image_root: Path) -> Path:
    parts = list(image_root.parts)
    try:
        images_index = max(index for index, part in enumerate(parts) if part == "images")
    except ValueError as error:
        raise ValueError(f"Image split path must contain an images directory: {image_root}") from error
    parts[images_index] = "labels"
    return Path(*parts)


def _validate_label(
    label_path: Path,
    class_count: int,
    errors: list[str],
) -> Counter[int]:
    class_counts: Counter[int] = Counter()
    for line_number, line in enumerate(label_path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        fields = line.split()
        if len(fields) != 5:
            errors.append(f"{label_path}: line {line_number} must contain class x y width height")
            continue
        try:
            class_value = float(fields[0])
            coordinates = [float(value) for value in fields[1:]]
        except ValueError:
            errors.append(f"{label_path}: line {line_number} contains a non-numeric value")
            continue
        if not class_value.is_integer():
            errors.append(f"{label_path}: line {line_number} class must be an integer")
            continue
        class_id = int(class_value)
        if class_id < 0 or class_id >= class_count:
            errors.append(f"{label_path}: line {line_number} class {class_id} is not declared")
            continue
        if not all(math.isfinite(value) for value in coordinates):
            errors.append(f"{label_path}: line {line_number} coordinates must be finite")
            continue

        x_center, y_center, width, height = coordinates
        if not 0 <= x_center <= 1 or not 0 <= y_center <= 1:
            errors.append(f"{label_path}: line {line_number} center must be within [0, 1]")
            continue
        if not 0 < width <= 1 or not 0 < height <= 1:
            errors.append(f"{label_path}: line {line_number} width and height must be within (0, 1]")
            continue
        class_counts[class_id] += 1
    return class_counts


def write_resolved_dataset(dataset_file: Path, output_path: Path) -> None:
    _, split_paths, names = _read_dataset_config(dataset_file.resolve())
    resolved = {
        "path": str(dataset_file.resolve().parent),
        "train": str(split_paths["train"]),
        "val": str(split_paths["val"]),
        "names": {index: name for index, name in enumerate(names)},
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(yaml.safe_dump(resolved, sort_keys=False), encoding="utf-8")


def validate_dataset(dataset_file: Path = DEFAULT_DATASET) -> dict[str, Any]:
    dataset_file = dataset_file.resolve()
    errors: list[str] = []
    warnings: list[str] = []
    report: dict[str, Any] = {
        "schemaVersion": 1,
        "generatedAt": datetime.now(UTC).isoformat(),
        "datasetFile": dataset_file.name,
        "fingerprintSha256": None,
        "classes": [],
        "splits": {},
        "warnings": warnings,
        "errors": errors,
    }

    if not dataset_file.is_file():
        errors.append(f"Missing WSSV dataset definition: {dataset_file}")
        return report

    try:
        _, split_paths, names = _read_dataset_config(dataset_file)
    except (OSError, ValueError, yaml.YAMLError) as error:
        errors.append(str(error))
        return report

    report["classes"] = names
    fingerprint_files: dict[str, Path] = {}
    content_locations: defaultdict[str, list[str]] = defaultdict(list)
    total_images = 0

    for split, image_root in split_paths.items():
        split_errors_before = len(errors)
        try:
            label_root = _label_root(image_root)
        except ValueError as error:
            errors.append(str(error))
            report["splits"][split] = {
                "images": 0,
                "labeledImages": 0,
                "negativeImages": 0,
                "boxes": 0,
                "classCounts": {name: 0 for name in names},
                "errors": 1,
            }
            continue
        images = sorted(
            path for path in image_root.rglob("*") if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS
        ) if image_root.is_dir() else []
        labels = sorted(label_root.rglob("*.txt")) if label_root.is_dir() else []
        image_keys = {image.relative_to(image_root).with_suffix("") for image in images}
        label_keys = {label.relative_to(label_root).with_suffix("") for label in labels}
        orphan_labels = sorted(label_keys - image_keys)
        for key in orphan_labels:
            errors.append(f"{split}: label has no matching image: {key}.txt")
        if not images:
            errors.append(f"{split}: no supported images found in {image_root}")

        class_counts: Counter[int] = Counter()
        labeled_images = 0
        for image in images:
            total_images += 1
            image_relative = image.relative_to(image_root)
            fingerprint_files[f"{split}/images/{image_relative.as_posix()}"] = image
            if not _has_valid_signature(image):
                errors.append(f"{split}: invalid image signature: {image}")
            image_hash = file_sha256(image)
            content_locations[image_hash].append(f"{split}/{image.relative_to(image_root).as_posix()}")

            label = _label_path(image, image_root, label_root)
            if label.is_file():
                label_relative = label.relative_to(label_root)
                fingerprint_files[f"{split}/labels/{label_relative.as_posix()}"] = label
                image_class_counts = _validate_label(label, len(names), errors)
                class_counts.update(image_class_counts)
                if sum(image_class_counts.values()) > 0:
                    labeled_images += 1

        box_count = sum(class_counts.values())
        if images and box_count == 0:
            errors.append(f"{split}: no valid WSSV bounding boxes found")
        report["splits"][split] = {
            "images": len(images),
            "labeledImages": labeled_images,
            "negativeImages": len(images) - labeled_images,
            "boxes": box_count,
            "classCounts": {names[index]: class_counts[index] for index in range(len(names))},
            "errors": len(errors) - split_errors_before,
        }

    for locations in content_locations.values():
        splits = {location.split("/", 1)[0] for location in locations}
        if len(locations) > 1:
            errors.append(f"Duplicate image content detected: {', '.join(locations)}")
        if len(splits) > 1:
            errors.append(f"Train/validation leakage detected: {', '.join(locations)}")

    if total_images < 500:
        warnings.append(
            f"Only {total_images} images found; the master plan recommends at least 500-1000 labeled images."
        )

    digest = hashlib.sha256()
    digest.update(
        json.dumps(
            {"schemaVersion": 1, "classes": names, "splits": ["train", "val"]},
            separators=(",", ":"),
            sort_keys=True,
        ).encode("utf-8")
    )
    for logical_path, path in sorted(fingerprint_files.items()):
        digest.update(logical_path.encode("utf-8"))
        digest.update(b"\0")
        digest.update(bytes.fromhex(file_sha256(path)))
    report["fingerprintSha256"] = digest.hexdigest()
    return report


def write_report(report: dict[str, Any], report_path: Path) -> None:
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate a local YOLO WSSV dataset before training.")
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    arguments = parser.parse_args()

    report = validate_dataset(arguments.dataset)
    write_report(report, arguments.report)
    print(json.dumps(report, indent=2, sort_keys=True))
    if report["errors"]:
        print(f"WSSV dataset validation failed with {len(report['errors'])} error(s).")
        return 1
    print(f"WSSV dataset validation passed: {report['fingerprintSha256']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
