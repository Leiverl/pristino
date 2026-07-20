import type { WssvDetection, WssvInferenceResult } from './wssv-types';

type PostprocessOptions = {
  anchors: number;
  channels: number;
  confidenceThreshold: number;
  iouThreshold: number;
  modelVersion: string;
  durationMs: number;
};

export function postprocessWssvOutput(
  output: Float32Array,
  options: PostprocessOptions,
): WssvInferenceResult {
  const expectedValues = options.anchors * options.channels;
  if (output.length !== expectedValues || options.channels !== 7) {
    throw new Error(
      `Salida WSSV incompatible: se esperaban ${expectedValues} valores y llegaron ${output.length}.`,
    );
  }

  const healthy = collectCandidates(output, 1, 'Healthy', options);
  const wssv = collectCandidates(output, 2, 'WSSV', options);
  const wssvDetections = nonMaximumSuppression(wssv, options.iouThreshold);
  const healthyDetections = nonMaximumSuppression(healthy, options.iouThreshold);

  if (wssvDetections.length > 0) {
    return {
      verdict: 'WSSV_CANDIDATE',
      wssvDetected: true,
      confidence: wssvDetections[0].confidence,
      lesionCount: wssvDetections.length,
      wssvCandidates: wssvDetections.length,
      healthyCandidates: healthyDetections.length,
      durationMs: options.durationMs,
      modelVersion: options.modelVersion,
      detections: [...wssvDetections, ...healthyDetections],
    };
  }

  if (healthyDetections.length > 0) {
    return {
      verdict: 'HEALTHY_CANDIDATE',
      wssvDetected: false,
      confidence: healthyDetections[0].confidence,
      lesionCount: 0,
      wssvCandidates: 0,
      healthyCandidates: healthyDetections.length,
      durationMs: options.durationMs,
      modelVersion: options.modelVersion,
      detections: healthyDetections,
    };
  }

  return {
    verdict: 'INCONCLUSIVE',
    wssvDetected: null,
    confidence: null,
    lesionCount: null,
    wssvCandidates: 0,
    healthyCandidates: 0,
    durationMs: options.durationMs,
    modelVersion: options.modelVersion,
    detections: [],
  };
}

function collectCandidates(
  output: Float32Array,
  classIndex: 1 | 2,
  label: WssvDetection['label'],
  options: PostprocessOptions,
) {
  const candidates: WssvDetection[] = [];
  const classOffset = (4 + classIndex) * options.anchors;

  for (let anchor = 0; anchor < options.anchors; anchor += 1) {
    const confidence = output[classOffset + anchor];
    if (!Number.isFinite(confidence) || confidence < options.confidenceThreshold) {
      continue;
    }

    const centerX = output[anchor];
    const centerY = output[options.anchors + anchor];
    const width = output[options.anchors * 2 + anchor];
    const height = output[options.anchors * 3 + anchor];
    if (![centerX, centerY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
      continue;
    }

    candidates.push({
      classIndex,
      label,
      confidence,
      box: {
        xMin: clamp01(centerX - width / 2),
        yMin: clamp01(centerY - height / 2),
        xMax: clamp01(centerX + width / 2),
        yMax: clamp01(centerY + height / 2),
      },
    });
  }

  return candidates.sort((left, right) => right.confidence - left.confidence);
}

function nonMaximumSuppression(detections: WssvDetection[], threshold: number) {
  const kept: WssvDetection[] = [];
  for (const detection of detections) {
    if (kept.every((existing) => intersectionOverUnion(existing, detection) <= threshold)) {
      kept.push(detection);
    }
  }
  return kept;
}

function intersectionOverUnion(left: WssvDetection, right: WssvDetection) {
  const xMin = Math.max(left.box.xMin, right.box.xMin);
  const yMin = Math.max(left.box.yMin, right.box.yMin);
  const xMax = Math.min(left.box.xMax, right.box.xMax);
  const yMax = Math.min(left.box.yMax, right.box.yMax);
  const intersection = Math.max(0, xMax - xMin) * Math.max(0, yMax - yMin);
  const leftArea = (left.box.xMax - left.box.xMin) * (left.box.yMax - left.box.yMin);
  const rightArea = (right.box.xMax - right.box.xMin) * (right.box.yMax - right.box.yMin);
  const union = leftArea + rightArea - intersection;
  return union > 0 ? intersection / union : 0;
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}
