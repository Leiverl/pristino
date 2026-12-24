import manifest from './model-manifest.json';
import type { CapturedPhoto, WssvInferenceResult } from './wssv-types';

export type { WssvAnalysisState, WssvInferenceResult, LiveDetectionResult } from './wssv-types';

export type InferenceAvailability = {
  available: boolean;
  validated: boolean;
  modelVersion: string | null;
  reason: string;
};

export function getInferenceAvailability(): InferenceAvailability {
  return {
    available: false,
    validated: manifest.wssv.validated,
    modelVersion: manifest.wssv.version,
    reason:
      'El análisis visual funciona en la app instalada. Desde el navegador puedes hacer la evaluación manual.',
  };
}

export async function runWssvInference(_photo: CapturedPhoto): Promise<WssvInferenceResult> {
  throw new Error('La inferencia WSSV local está disponible únicamente en el APK móvil.');
}
