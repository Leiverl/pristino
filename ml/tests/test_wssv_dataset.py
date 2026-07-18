import tempfile
import unittest
from pathlib import Path

from PIL import Image

from ml.wssv.validate_dataset import validate_dataset, write_resolved_dataset


class WssvDatasetValidationTests(unittest.TestCase):
    def create_dataset(self, root: Path) -> Path:
        for split in ("train", "val"):
            (root / "images" / split).mkdir(parents=True)
            (root / "labels" / split).mkdir(parents=True)
        dataset = root / "dataset.yaml"
        dataset.write_text(
            "path: .\ntrain: images/train\nval: images/val\nnames:\n  0: wssv_lesion\n",
            encoding="utf-8",
        )
        return dataset

    def write_example(self, root: Path, split: str, name: str, marker: bytes, label: str) -> None:
        color = (sum(marker) % 255, len(marker) % 255, marker[0] if marker else 0)
        Image.new("RGB", (16, 16), color).save(root / "images" / split / f"{name}.png")
        (root / "labels" / split / f"{name}.txt").write_text(label, encoding="utf-8")

    def test_valid_dataset_produces_counts_and_fingerprint(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            dataset = self.create_dataset(root)
            self.write_example(root, "train", "train-1", b"train", "0 0.5 0.5 0.2 0.2\n")
            self.write_example(root, "val", "val-1", b"val", "0 0.5 0.5 0.2 0.2\n")

            report = validate_dataset(dataset)

            self.assertEqual(report["errors"], [])
            self.assertEqual(report["classes"], ["wssv_lesion"])
            self.assertEqual(report["splits"]["train"]["boxes"], 1)
            self.assertEqual(report["splits"]["val"]["images"], 1)
            self.assertEqual(len(report["fingerprintSha256"]), 64)

    def test_invalid_box_and_split_leakage_are_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            dataset = self.create_dataset(root)
            self.write_example(root, "train", "duplicate", b"same", "0 1.2 0.5 0.2 0.2\n")
            self.write_example(root, "val", "duplicate", b"same", "0 0.5 0.5 0.2 0.2\n")

            report = validate_dataset(dataset)
            errors = "\n".join(report["errors"])

            self.assertIn("center must be within [0, 1]", errors)
            self.assertIn("Train/validation leakage detected", errors)

    def test_orphan_label_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            dataset = self.create_dataset(root)
            self.write_example(root, "train", "train-1", b"train", "0 0.5 0.5 0.2 0.2\n")
            self.write_example(root, "val", "val-1", b"val", "0 0.5 0.5 0.2 0.2\n")
            (root / "labels" / "train" / "orphan.txt").write_text(
                "0 0.5 0.5 0.2 0.2\n", encoding="utf-8"
            )

            report = validate_dataset(dataset)

            self.assertTrue(any("label has no matching image" in error for error in report["errors"]))

    def test_fingerprint_does_not_depend_on_dataset_directory_name(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            fingerprints = []
            for folder_name in ("first-location", "renamed-location"):
                root = Path(directory) / folder_name
                dataset = self.create_dataset(root)
                self.write_example(root, "train", "train-1", b"train", "0 0.5 0.5 0.2 0.2\n")
                self.write_example(root, "val", "val-1", b"val", "0 0.5 0.5 0.2 0.2\n")
                fingerprints.append(validate_dataset(dataset)["fingerprintSha256"])

            self.assertEqual(fingerprints[0], fingerprints[1])

    def test_fingerprint_ignores_yaml_comments(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            dataset = self.create_dataset(root)
            self.write_example(root, "train", "train-1", b"train", "0 0.5 0.5 0.2 0.2\n")
            self.write_example(root, "val", "val-1", b"val", "0 0.5 0.5 0.2 0.2\n")
            first = validate_dataset(dataset)["fingerprintSha256"]
            dataset.write_text(dataset.read_text(encoding="utf-8") + "# collection note\n", encoding="utf-8")

            self.assertEqual(first, validate_dataset(dataset)["fingerprintSha256"])

    def test_corrupt_image_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            dataset = self.create_dataset(root)
            self.write_example(root, "train", "train-1", b"train", "0 0.5 0.5 0.2 0.2\n")
            self.write_example(root, "val", "val-1", b"val", "0 0.5 0.5 0.2 0.2\n")
            (root / "images" / "train" / "train-1.png").write_bytes(b"not an image")

            self.assertTrue(
                any("invalid image signature" in error for error in validate_dataset(dataset)["errors"])
            )

    def test_renamed_format_and_tiny_image_are_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            dataset = self.create_dataset(root)
            self.write_example(root, "train", "train-1", b"train", "0 0.5 0.5 0.2 0.2\n")
            self.write_example(root, "val", "val-1", b"val", "0 0.5 0.5 0.2 0.2\n")
            Image.new("RGB", (16, 16), "white").save(
                root / "images" / "train" / "train-1.png", format="GIF"
            )
            Image.new("RGB", (1, 1), "white").save(root / "images" / "val" / "val-1.png")

            errors = "\n".join(validate_dataset(dataset)["errors"])

            self.assertGreaterEqual(errors.count("invalid image signature"), 2)

    def test_non_integral_class_index_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            dataset = self.create_dataset(root)
            dataset.write_text(
                "path: .\ntrain: images/train\nval: images/val\nnames: {0.5: lesion}\n",
                encoding="utf-8",
            )

            self.assertTrue(
                any("class indexes must be integers" in error for error in validate_dataset(dataset)["errors"])
            )

    def test_resolved_dataset_uses_absolute_split_paths(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            dataset = self.create_dataset(root)
            output = root / "resolved.yaml"

            write_resolved_dataset(dataset, output)
            content = output.read_text(encoding="utf-8")

            self.assertIn(str((root / "images" / "train").resolve()), content)
            self.assertIn(str((root / "images" / "val").resolve()), content)

    def test_truncated_jpeg_with_eoi_marker_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            dataset = self.create_dataset(root)
            train_image = root / "images" / "train" / "train-1.jpg"
            Image.new("RGB", (32, 32), "white").save(train_image, format="JPEG")
            original = train_image.read_bytes()
            train_image.write_bytes(original[: len(original) // 2] + b"\xff\xd9")
            (root / "labels" / "train" / "train-1.txt").write_text(
                "0 0.5 0.5 0.2 0.2\n", encoding="utf-8"
            )
            self.write_example(root, "val", "val-1", b"val", "0 0.5 0.5 0.2 0.2\n")

            self.assertTrue(
                any("invalid image signature" in error for error in validate_dataset(dataset)["errors"])
            )


if __name__ == "__main__":
    unittest.main()
