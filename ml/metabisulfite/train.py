from pathlib import Path

import pandas as pd
import tensorflow as tf
from sklearn.model_selection import train_test_split


ROOT = Path(__file__).resolve().parents[1]
LABELS = ROOT / "data" / "metabisulfite" / "labels.csv"
OUTPUT = ROOT / "artifacts" / "metabisulfite"
IMAGE_SIZE = (224, 224)


def load_image(path: tf.Tensor, ppm: tf.Tensor) -> tuple[tf.Tensor, tf.Tensor]:
    image = tf.io.read_file(path)
    image = tf.image.decode_image(image, channels=3, expand_animations=False)
    image = tf.image.resize(image, IMAGE_SIZE)
    return tf.cast(image, tf.float32) / 255.0, tf.cast(ppm, tf.float32)


def dataset(frame: pd.DataFrame, training: bool) -> tf.data.Dataset:
    paths = [str((LABELS.parent / value).resolve()) for value in frame["image_path"]]
    values = frame["ppm"].astype("float32").tolist()
    result = tf.data.Dataset.from_tensor_slices((paths, values)).map(
        load_image, num_parallel_calls=tf.data.AUTOTUNE
    )
    if training:
        result = result.shuffle(len(frame), seed=42)
    return result.batch(16).prefetch(tf.data.AUTOTUNE)


def main() -> None:
    if not LABELS.exists():
        raise FileNotFoundError(f"Missing laboratory labels: {LABELS}")

    frame = pd.read_csv(LABELS)
    train_frame, validation_frame = train_test_split(frame, test_size=0.2, random_state=42)
    augmentation = tf.keras.Sequential(
        [
            tf.keras.layers.RandomFlip("horizontal"),
            tf.keras.layers.RandomRotation(0.05),
            tf.keras.layers.RandomContrast(0.1),
        ]
    )
    backbone = tf.keras.applications.MobileNetV3Small(
        input_shape=(*IMAGE_SIZE, 3), include_top=False, weights="imagenet"
    )
    backbone.trainable = False
    inputs = tf.keras.Input(shape=(*IMAGE_SIZE, 3))
    features = backbone(augmentation(inputs), training=False)
    features = tf.keras.layers.GlobalAveragePooling2D()(features)
    outputs = tf.keras.layers.Dense(1)(features)
    model = tf.keras.Model(inputs, outputs)
    model.compile(optimizer="adam", loss="mae", metrics=["mae"])
    model.fit(
        dataset(train_frame, True),
        validation_data=dataset(validation_frame, False),
        epochs=50,
        callbacks=[tf.keras.callbacks.EarlyStopping(patience=8, restore_best_weights=True)],
    )

    OUTPUT.mkdir(parents=True, exist_ok=True)
    model.export(OUTPUT / "saved_model")
    converter = tf.lite.TFLiteConverter.from_saved_model(str(OUTPUT / "saved_model"))
    (OUTPUT / "metabisulfite.tflite").write_bytes(converter.convert())


if __name__ == "__main__":
    main()
