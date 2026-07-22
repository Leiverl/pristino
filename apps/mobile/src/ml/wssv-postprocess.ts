import type { WssvInferenceResult } from './wssv-types';

type PostprocessOptions = {
  classes: readonly string[];
  confidenceThreshold: number;
  modelVersion: string;
  durationMs: number;
};

export function postprocessWssvOutput(
  output: Float32Array,
  options: PostprocessOptions,
): WssvInferenceResult {
  const healthyIndex = options.classes.indexOf('Healthy');
  const wssvIndex = options.classes.indexOf('WSSV');
  if (
    output.length !== options.classes.length ||
    healthyIndex < 0 ||
    wssvIndex < 0 ||
    healthyIndex === wssvIndex
  ) {
    throw new Error(
      `Salida WSSV incompatible: se esperaban probabilidades para ${options.classes.join(', ')} y llegaron ${output.length} valores.`,
    );
  }

  const healthy = output[healthyIndex];
  const wssv = output[wssvIndex];
  const probabilitySum = healthy + wssv;
  if (
    !Number.isFinite(healthy) ||
    !Number.isFinite(wssv) ||
    healthy < 0 ||
    healthy > 1 ||
    wssv < 0 ||
    wssv > 1 ||
    Math.abs(probabilitySum - 1) > 0.02
  ) {
    throw new Error('El modelo WSSV no devolvio probabilidades de clasificacion validas.');
  }

  const confidence = Math.max(healthy, wssv);
  const verdict =
    confidence < options.confidenceThreshold
      ? 'INCONCLUSIVE'
      : wssv > healthy
        ? 'WSSV_CANDIDATE'
        : 'HEALTHY_CANDIDATE';

  return {
    verdict,
    wssvDetected: verdict === 'INCONCLUSIVE' ? null : verdict === 'WSSV_CANDIDATE',
    confidence: verdict === 'INCONCLUSIVE' ? null : confidence,
    // A classifier does not locate or count lesions; that field remains manual evidence.
    lesionCount: null,
    classProbabilities: { healthy, wssv },
    durationMs: options.durationMs,
    modelVersion: options.modelVersion,
  };
}
