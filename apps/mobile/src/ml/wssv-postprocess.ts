import type { WssvInferenceResult } from './wssv-types';

type PostprocessOptions = {
  classes: readonly string[];
  confidenceThreshold: number;
  modelVersion: string;
  durationMs: number;
};

const WSSV_CLASSES = new Set(['WSSV', 'WSSV y Branquias Negras']);
const BG_CLASSES = new Set(['Branquias Negras']);

export function postprocessWssvOutput(
  output: Float32Array,
  options: PostprocessOptions,
): WssvInferenceResult {
  if (output.length !== options.classes.length) {
    throw new Error(
      `Salida WSSV incompatible: se esperaban ${options.classes.length} probabilidades y llegaron ${output.length} valores.`,
    );
  }

  const classProbabilities: Record<string, number> = {};
  let maxProbability = -1;
  let dominantClass = options.classes[0];

  for (let i = 0; i < options.classes.length; i++) {
    const prob = output[i];
    const cls = options.classes[i];
    if (!Number.isFinite(prob) || prob < 0 || prob > 1) {
      throw new Error(`El modelo WSSV devolvió una probabilidad inválida para la clase "${cls}": ${prob}.`);
    }
    classProbabilities[cls] = prob;
    if (prob > maxProbability) {
      maxProbability = prob;
      dominantClass = cls;
    }
  }

  const probabilitySum = Object.values(classProbabilities).reduce((a, b) => a + b, 0);
  if (Math.abs(probabilitySum - 1) > 0.02) {
    throw new Error('El modelo WSSV no devolvió probabilidades de clasificación válidas.');
  }

  const confidence = maxProbability;
  const verdict =
    confidence < options.confidenceThreshold
      ? 'INCONCLUSIVE'
      : WSSV_CLASSES.has(dominantClass)
        ? 'WSSV_CANDIDATE'
        : BG_CLASSES.has(dominantClass)
          ? 'INCONCLUSIVE'
          : 'HEALTHY_CANDIDATE';

  return {
    verdict,
    wssvDetected: verdict === 'INCONCLUSIVE' ? null : verdict === 'WSSV_CANDIDATE',
    confidence: verdict === 'INCONCLUSIVE' ? null : confidence,
    lesionCount: null,
    classProbabilities,
    dominantClass,
    durationMs: options.durationMs,
    modelVersion: options.modelVersion,
  };
}
