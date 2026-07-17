import manifest from './model-manifest.json';

export type InferenceAvailability = {
  available: boolean;
  reason?: string;
};

export function getInferenceAvailability(): InferenceAvailability {
  if (!manifest.wssv.validated || !manifest.metabisulfite.validated) {
    return {
      available: false,
      reason: 'Los modelos aun no tienen artefactos validados. Use entrada manual y confirmacion de laboratorio.',
    };
  }

  return { available: true };
}
