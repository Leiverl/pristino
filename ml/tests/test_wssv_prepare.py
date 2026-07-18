import tempfile
import unittest
import zipfile
from pathlib import Path

from PIL import Image

from ml.wssv.prepare_shrimp_disease_bd import create_reproducible_archive, prepare_dataset
from ml.wssv.validate_dataset import file_sha256


class WssvDatasetPreparationTests(unittest.TestCase):
    def create_image(self, path: Path, color: tuple[int, int, int]) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        Image.new("RGB", (32, 32), color).save(path, format="JPEG")

    def create_source(self, root: Path) -> None:
        healthy = root / "Raw Images" / "1. Healthy"
        bg = root / "Raw Images" / "2. BG"
        for subject in range(1, 5):
            for image_number in (1, 2):
                self.create_image(
                    healthy / f"Healthy-{subject}-img-{image_number}.jpg",
                    (subject * 50, image_number * 100, 20),
                )
                self.create_image(
                    bg / f"BG-{subject}-img-{image_number}.jpg",
                    (subject * 50, image_number * 100, 80),
                )

        archive_path = root / "Annotated Diseased Shrimp Images.zip"
        with tempfile.TemporaryDirectory() as staging_directory:
            staging = Path(staging_directory)
            images = staging / "Annotated Diseased Shrimp Images" / "2. WSSV" / "images"
            labels = staging / "Annotated Diseased Shrimp Images" / "2. WSSV" / "labels"
            for subject in range(1, 5):
                for image_number in (1, 2):
                    filename = f"WSSV-{subject}-img-{image_number}.jpg"
                    self.create_image(
                        images / filename,
                        (subject * 50, image_number * 100, 140),
                    )
                    labels.mkdir(parents=True, exist_ok=True)
                    (labels / f"{Path(filename).stem}.txt").write_text(
                        "0 0.5 0.5 0.2 0.2\n", encoding="utf-8"
                    )
            with zipfile.ZipFile(archive_path, "w", zipfile.ZIP_DEFLATED) as archive:
                for path in staging.rglob("*"):
                    if path.is_file():
                        archive.write(path, path.relative_to(staging).as_posix())

    def test_prepares_grouped_positive_and_negative_splits(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "source"
            output = Path(directory) / "prepared"
            root.mkdir()
            self.create_source(root)

            manifest = prepare_dataset(root, output, verify_source=False)

            self.assertTrue((output / "dataset-validation.json").is_file())
            self.assertEqual(len(manifest["fingerprintSha256"]), 64)
            persisted_manifest = (output / "split-manifest.json").read_text(encoding="utf-8")
            self.assertIn(manifest["fingerprintSha256"], persisted_manifest)
            self.assertGreater(manifest["counts"]["train"]["WSSV"], 0)
            self.assertGreater(manifest["counts"]["val"]["WSSV"], 0)
            self.assertEqual(
                len(list((output / "labels" / "train").glob("*.txt")))
                + len(list((output / "labels" / "val").glob("*.txt"))),
                8,
            )

            subject_splits: dict[str, set[str]] = {}
            for example in manifest["examples"]:
                subject_splits.setdefault(example["subject"], set()).add(example["split"])
            self.assertTrue(all(len(splits) == 1 for splits in subject_splits.values()))

    def test_archive_is_reproducible_across_output_locations(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            hashes = []
            for parent_name in ("first", "second"):
                root = Path(directory) / parent_name / "source"
                output = Path(directory) / parent_name / "prepared"
                root.mkdir(parents=True)
                self.create_source(root)
                prepare_dataset(root, output, verify_source=False)
                hashes.append(file_sha256(create_reproducible_archive(output)))

            self.assertEqual(hashes[0], hashes[1])


if __name__ == "__main__":
    unittest.main()
