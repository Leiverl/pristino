from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import shutil
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

try:
    from .validate_dataset import file_sha256, validate_dataset, write_report
except ImportError:
    from validate_dataset import file_sha256, validate_dataset, write_report


ANNOTATED_ARCHIVE = "Annotated Diseased Shrimp Images.zip"
RAW_ARCHIVE = "Raw Images.zip"
EXPECTED_ARCHIVE_HASHES = {
    ANNOTATED_ARCHIVE: "8d90317d116b8304200255e30abb5fc64c9adbd9cd9ea76afaca3de18da35f0b",
    RAW_ARCHIVE: "f0525447d7c1331c3871aba919c57ac8c46907f1db5e3b8c59ea37f5a1987ec1",
}
EXPECTED_COUNTS = {"WSSV": 328, "Healthy": 403, "BG": 198}
CREATORS = [
    "Mohammad Manzurul Islam",
    "Anabil Sarker",
    "Ashiquzzaman Choudhury",
    "Noortaz Ahmed",
    "Ahmed Abdal Shafi Rasel",
]
LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}
SUBJECT_PATTERN = re.compile(r"^(?P<category>[A-Za-z_]+)-(?P<subject>\d+)-img-\d+$")


@dataclass(frozen=True)
class Example:
    category: str
    subject: str
    filename: str
    content_hash: str
    image_path: Path | None = None
    archive_image: str | None = None
    archive_label: str | None = None


def _sha256_stream(stream) -> str:
    digest = hashlib.sha256()
    for chunk in iter(lambda: stream.read(1024 * 1024), b""):
        digest.update(chunk)
    return digest.hexdigest()


def _subject(filename: str, expected_category: str) -> str:
    match = SUBJECT_PATTERN.fullmatch(Path(filename).stem)
    if not match or match.group("category") != expected_category:
        raise ValueError(f"Unexpected {expected_category} filename: {filename}")
    return f"{expected_category}-{match.group('subject')}"


def _load_wssv_examples(dataset_root: Path) -> list[Example]:
    archive_path = dataset_root / ANNOTATED_ARCHIVE
    if not archive_path.is_file():
        raise FileNotFoundError(f"Missing annotated archive: {archive_path}")

    image_prefix = "Annotated Diseased Shrimp Images/2. WSSV/images/"
    label_prefix = "Annotated Diseased Shrimp Images/2. WSSV/labels/"
    examples: list[Example] = []
    with zipfile.ZipFile(archive_path) as archive:
        entries = set(archive.namelist())
        image_entries = sorted(
            entry
            for entry in entries
            if entry.startswith(image_prefix)
            and not Path(entry).name.startswith("._")
            and Path(entry).suffix.lower() in IMAGE_EXTENSIONS
        )
        for image_entry in image_entries:
            filename = Path(image_entry).name
            label_entry = f"{label_prefix}{Path(filename).stem}.txt"
            if label_entry not in entries:
                raise ValueError(f"WSSV image is missing its label: {filename}")
            label_lines = archive.read(label_entry).decode("utf-8").splitlines()
            if not label_lines:
                raise ValueError(f"WSSV label is empty: {label_entry}")
            for line in label_lines:
                fields = line.split()
                if len(fields) != 5 or fields[0] != "0":
                    raise ValueError(
                        f"Expected one-class YOLO WSSV labels using class 0: {label_entry}"
                    )
            with archive.open(image_entry) as image:
                content_hash = _sha256_stream(image)
            examples.append(
                Example(
                    category="WSSV",
                    subject=_subject(filename, "WSSV"),
                    filename=filename,
                    content_hash=content_hash,
                    archive_image=image_entry,
                    archive_label=label_entry,
                )
            )
    return examples


def _load_negative_examples(dataset_root: Path, folder: str, category: str) -> list[Example]:
    image_root = dataset_root / "Raw Images" / folder
    if not image_root.is_dir():
        raise FileNotFoundError(f"Missing raw image directory: {image_root}")
    examples: list[Example] = []
    for image_path in sorted(image_root.iterdir()):
        if (
            not image_path.is_file()
            or image_path.name.startswith("._")
            or image_path.suffix.lower() not in IMAGE_EXTENSIONS
        ):
            continue
        with image_path.open("rb") as image:
            content_hash = _sha256_stream(image)
        examples.append(
            Example(
                category=category,
                subject=_subject(image_path.name, category),
                filename=image_path.name,
                content_hash=content_hash,
                image_path=image_path,
            )
        )
    return examples


def _verify_source_archives(dataset_root: Path) -> None:
    for filename, expected_hash in EXPECTED_ARCHIVE_HASHES.items():
        path = dataset_root / filename
        if not path.is_file():
            raise FileNotFoundError(f"Missing original source archive: {path}")
        actual_hash = file_sha256(path)
        if actual_hash != expected_hash:
            raise ValueError(
                f"Source archive does not match Shrimp Disease Image BD v3: {filename} "
                f"expected {expected_hash}, got {actual_hash}"
            )


def _assign_splits(examples: list[Example], validation_fraction: float, seed: int) -> dict[Example, str]:
    by_category: defaultdict[str, defaultdict[str, list[Example]]] = defaultdict(
        lambda: defaultdict(list)
    )
    for example in examples:
        by_category[example.category][example.subject].append(example)

    assignments: dict[Example, str] = {}
    for category, subjects in sorted(by_category.items()):
        subject_ids = sorted(subjects)
        category_seed = int(
            hashlib.sha256(f"{seed}:{category}".encode("utf-8")).hexdigest()[:16], 16
        )
        random.Random(category_seed).shuffle(subject_ids)
        validation_count = max(1, round(len(subject_ids) * validation_fraction))
        validation_count = min(validation_count, len(subject_ids) - 1)
        validation_subjects = set(subject_ids[:validation_count])
        for subject, subject_examples in subjects.items():
            split = "val" if subject in validation_subjects else "train"
            for example in subject_examples:
                assignments[example] = split

    by_hash: defaultdict[str, list[Example]] = defaultdict(list)
    for example in examples:
        by_hash[example.content_hash].append(example)
    for duplicates in by_hash.values():
        if len({assignments[example] for example in duplicates}) > 1:
            for example in duplicates:
                assignments[example] = "train"
    return assignments


def _write_example(
    example: Example,
    split: str,
    output: Path,
    archive: zipfile.ZipFile,
) -> None:
    image_destination = output / "images" / split / example.filename
    image_destination.parent.mkdir(parents=True, exist_ok=True)
    if example.image_path:
        shutil.copy2(example.image_path, image_destination)
    elif example.archive_image:
        with archive.open(example.archive_image) as source, image_destination.open("wb") as destination:
            shutil.copyfileobj(source, destination)
    else:
        raise ValueError(f"Example has no image source: {example.filename}")

    if example.archive_label:
        label_destination = output / "labels" / split / f"{Path(example.filename).stem}.txt"
        label_destination.parent.mkdir(parents=True, exist_ok=True)
        with archive.open(example.archive_label) as source, label_destination.open("wb") as destination:
            shutil.copyfileobj(source, destination)


def prepare_dataset(
    dataset_root: Path,
    output: Path,
    validation_fraction: float = 0.2,
    seed: int = 42,
    verify_source: bool = True,
) -> dict:
    dataset_root = dataset_root.resolve()
    output = output.resolve()
    if output.exists():
        raise FileExistsError(f"Output already exists; refusing to overwrite: {output}")
    if not 0 < validation_fraction < 0.5:
        raise ValueError("validation_fraction must be greater than 0 and less than 0.5")
    if verify_source:
        _verify_source_archives(dataset_root)

    by_category = {
        "WSSV": _load_wssv_examples(dataset_root),
        "Healthy": _load_negative_examples(dataset_root, "1. Healthy", "Healthy"),
        "BG": _load_negative_examples(dataset_root, "2. BG", "BG"),
    }
    if verify_source:
        actual_counts = {category: len(items) for category, items in by_category.items()}
        if actual_counts != EXPECTED_COUNTS:
            raise ValueError(
                f"Source image counts do not match Shrimp Disease Image BD v3: "
                f"expected {EXPECTED_COUNTS}, got {actual_counts}"
            )
    examples = [example for category in ("WSSV", "Healthy", "BG") for example in by_category[category]]
    assignments = _assign_splits(examples, validation_fraction, seed)
    archive_path = dataset_root / ANNOTATED_ARCHIVE

    for split in ("train", "val"):
        (output / "images" / split).mkdir(parents=True)
        (output / "labels" / split).mkdir(parents=True)

    with zipfile.ZipFile(archive_path) as archive:
        for example in sorted(examples, key=lambda item: (assignments[item], item.filename)):
            _write_example(example, assignments[example], output, archive)

    (output / "dataset.yaml").write_text(
        "path: .\ntrain: images/train\nval: images/val\nnames:\n  0: wssv_lesion\n",
        encoding="utf-8",
    )

    counts = Counter((assignments[example], example.category) for example in examples)
    manifest = {
        "schemaVersion": 1,
        "source": {
            "name": "Shrimp Disease Image BD v3",
            "doi": "10.17632/jhrtdj9txm.3",
            "url": "https://doi.org/10.17632/jhrtdj9txm.3",
            "creators": CREATORS,
            "license": "CC BY 4.0",
            "licenseUrl": LICENSE_URL,
            "archiveSha256": EXPECTED_ARCHIVE_HASHES,
        },
        "seed": seed,
        "validationFractionBySubject": validation_fraction,
        "included": {
            "WSSV": "positive images and class-0 lesion boxes from the annotated archive",
            "Healthy": "negative images without labels",
            "BG": "hard-negative images without labels",
        },
        "excluded": {
            "WSSV_BG": "mixed class IDs have no authoritative class mapping in the supplied metadata"
        },
        "counts": {
            split: {
                category: counts[(split, category)]
                for category in ("WSSV", "Healthy", "BG")
            }
            for split in ("train", "val")
        },
        "examples": [
            {
                "file": example.filename,
                "category": example.category,
                "subject": example.subject,
                "split": assignments[example],
                "sha256": example.content_hash,
            }
            for example in sorted(examples, key=lambda item: item.filename)
        ],
    }
    (output / "SOURCE.md").write_text(
        "# Dataset provenance\n\n"
        "Prepared from **Shrimp Disease Image BD v3** "
        "(DOI: https://doi.org/10.17632/jhrtdj9txm.3), licensed CC BY 4.0.\n\n"
        "Creators: Mohammad Manzurul Islam, Anabil Sarker, Ashiquzzaman Choudhury, "
        "Noortaz Ahmed, and Ahmed Abdal Shafi Rasel.\n\n"
        f"License: {LICENSE_URL}\n\n"
        "Modifications: selected WSSV annotations, added Healthy/BG negatives, excluded "
        "WSSV_BG, grouped images by specimen, and created deterministic train/val splits.\n\n"
        "This derivative is for unvalidated visual-screening research. Source labels do not "
        "document specimen-level PCR confirmation. Visual findings are not diagnostic of WSSV.\n",
        encoding="utf-8",
    )

    validation_report = validate_dataset(output / "dataset.yaml")
    validation_report.pop("generatedAt", None)
    write_report(validation_report, output / "dataset-validation.json")
    if validation_report["errors"]:
        details = "\n".join(f"- {error}" for error in validation_report["errors"])
        raise ValueError(f"Prepared dataset failed preflight:\n{details}")
    manifest["fingerprintSha256"] = validation_report["fingerprintSha256"]
    (output / "split-manifest.json").write_text(
        json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    return manifest


def create_reproducible_archive(output: Path) -> Path:
    output = output.resolve()
    archive_path = output.with_suffix(".zip")
    if archive_path.exists():
        raise FileExistsError(f"Archive already exists; refusing to overwrite: {archive_path}")
    with zipfile.ZipFile(archive_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(item for item in output.rglob("*") if item.is_file()):
            relative = Path(output.name) / path.relative_to(output)
            info = zipfile.ZipInfo(relative.as_posix(), date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    return archive_path


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Prepare Shrimp Disease Image BD v3 for Pristino WSSV screening."
    )
    parser.add_argument("--source", type=Path, required=True, help="Downloaded dataset Root directory")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--validation-fraction", type=float, default=0.2)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--zip", action="store_true", dest="create_zip")
    arguments = parser.parse_args()

    if arguments.create_zip and arguments.output.with_suffix(".zip").exists():
        raise FileExistsError(
            f"Archive already exists; refusing to overwrite: {arguments.output.with_suffix('.zip')}"
        )

    manifest = prepare_dataset(
        arguments.source,
        arguments.output,
        arguments.validation_fraction,
        arguments.seed,
    )
    print(json.dumps({"counts": manifest["counts"], "fingerprintSha256": manifest["fingerprintSha256"]}, indent=2))
    if arguments.create_zip:
        archive = create_reproducible_archive(arguments.output)
        print(f"Archive: {archive}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
