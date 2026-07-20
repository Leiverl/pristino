import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { decode } from 'jpeg-js';
import type { TfliteModel } from 'react-native-fast-tflite';
import manifest from './model-manifest.json';
import { postprocessWssvOutput } from './wssv-postprocess';
import type { CapturedPhoto, WssvInferenceResult } from './wssv-types';

export type { WssvAnalysisState, WssvInferenceResult } from './wssv-types';

export type InferenceAvailability = {
  available: boolean;
  validated: boolean;
  modelVersion: string | null;
  reason: string;
};

const modelAsset = require('../../assets/models/wssv-yolo11n-512-fp32.tflite');
const imageSize = manifest.wssv.inputShape[2];
const outputChannels = manifest.wssv.outputShape[1];
const outputAnchors = manifest.wssv.outputShape[2];
let modelPromise: Promise<TfliteModel> | null = null;

export function getInferenceAvailability(): InferenceAvailability {
  return {
    available: Boolean(manifest.wssv.asset && manifest.wssv.version),
    validated: manifest.wssv.validated,
    modelVersion: manifest.wssv.version,
    reason:
      'YOLO11n analiza la foto localmente como cribado visual no validado. El resultado requiere confirmación de laboratorio.',
  };
}

export async function runWssvInference(photo: CapturedPhoto): Promise<WssvInferenceResult> {
  if (photo.width <= 0 || photo.height <= 0) {
    throw new Error('La cámara no informó dimensiones válidas para analizar la fotografía.');
  }

  const startedAt = Date.now();
  const input = await prepareInput(photo);
  const model = await loadModel();
  assertModelContract(model);

  const outputs = await model.run([input.buffer as ArrayBuffer]);
  if (outputs.length !== 1) {
    throw new Error(`El modelo WSSV devolvió ${outputs.length} salidas; se esperaba una.`);
  }

  return postprocessWssvOutput(new Float32Array(outputs[0]), {
    anchors: outputAnchors,
    channels: outputChannels,
    confidenceThreshold: manifest.wssv.confidenceThreshold,
    iouThreshold: manifest.wssv.iouThreshold,
    modelVersion: manifest.wssv.version,
    durationMs: Date.now() - startedAt,
  });
}

async function loadModel() {
  if (!modelPromise) {
    modelPromise = initializeModel().catch((error: unknown) => {
      modelPromise = null;
      throw error;
    });
  }
  return modelPromise;
}

async function initializeModel(): Promise<TfliteModel> {
  let loadTensorflowModel: typeof import('react-native-fast-tflite').loadTensorflowModel;
  try {
    ({ loadTensorflowModel } = await import('react-native-fast-tflite'));
  } catch (error) {
    const detail = error instanceof Error ? ` ${error.message}` : '';
    throw new Error(
      `El runtime WSSV requiere el APK de Pristino compilado con soporte TFLite; Expo Go no incluye este módulo.${detail}`,
    );
  }

  const asset = Asset.fromModule(modelAsset);
  await asset.downloadAsync();
  if (!asset.localUri?.startsWith('file://')) {
    throw new Error('No se pudo preparar el modelo WSSV incluido en la aplicación para su lectura local.');
  }

  try {
    return await loadTensorflowModel({ url: asset.localUri }, []);
  } catch (error) {
    const detail = error instanceof Error ? ` ${error.message}` : '';
    throw new Error(`No se pudo abrir el modelo WSSV local.${detail}`);
  }
}

function assertModelContract(model: TfliteModel) {
  const input = model.inputs[0];
  const output = model.outputs[0];
  if (
    model.inputs.length !== 1 ||
    input.dataType !== manifest.wssv.inputType ||
    !sameShape(input.shape, manifest.wssv.inputShape)
  ) {
    throw new Error('El tensor de entrada no coincide con el manifiesto WSSV 512 NCHW FLOAT32.');
  }
  if (
    model.outputs.length !== 1 ||
    output.dataType !== manifest.wssv.inputType ||
    !sameShape(output.shape, manifest.wssv.outputShape)
  ) {
    throw new Error('El tensor de salida no coincide con el manifiesto YOLO11 WSSV.');
  }
}

async function prepareInput(photo: CapturedPhoto) {
  const side = Math.min(photo.width, photo.height);
  const context = ImageManipulator.manipulate(photo.uri);
  context
    .crop({
      originX: Math.floor((photo.width - side) / 2),
      originY: Math.floor((photo.height - side) / 2),
      width: side,
      height: side,
    })
    .resize({ width: imageSize, height: imageSize });

  const rendered = await context.renderAsync();
  const prepared = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.92 });
  const preparedFile = new File(prepared.uri);

  try {
    const jpegBytes = await preparedFile.bytes();
    const decoded = decode(jpegBytes, { useTArray: true, formatAsRGBA: true });
    if (decoded.width !== imageSize || decoded.height !== imageSize) {
      throw new Error(
        `La imagen preparada mide ${decoded.width}x${decoded.height}; se esperaba ${imageSize}x${imageSize}.`,
      );
    }
    return rgbaToNchwFloat32(decoded.data, imageSize, imageSize);
  } finally {
    if (preparedFile.exists) preparedFile.delete();
  }
}

function rgbaToNchwFloat32(rgba: Uint8Array, width: number, height: number) {
  const pixels = width * height;
  if (rgba.length !== pixels * 4) {
    throw new Error('El decodificador JPEG produjo una cantidad de píxeles incompatible.');
  }

  const tensor = new Float32Array(pixels * 3);
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    const rgbaOffset = pixel * 4;
    tensor[pixel] = rgba[rgbaOffset] / 255;
    tensor[pixels + pixel] = rgba[rgbaOffset + 1] / 255;
    tensor[pixels * 2 + pixel] = rgba[rgbaOffset + 2] / 255;
  }
  return tensor;
}

function sameShape(actual: number[], expected: number[]) {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}
