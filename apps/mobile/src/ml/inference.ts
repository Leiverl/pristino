import manifest from './model-manifest.json';

export type InferenceAvailability = {
  available: boolean;
  reason?: string;
};

export function getInferenceAvailability(): InferenceAvailability {
  if (!manifest.wssv.validated || !manifest.metabisulfite.validated) {
    return {
      available: false,
      reason: 'Los modelos aún no tienen artefactos validados. Usa entrada manual y confirmación de laboratorio.',
    };
  }

  return { available: true };
}
