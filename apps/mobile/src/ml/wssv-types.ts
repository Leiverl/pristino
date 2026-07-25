export type WssvVerdict = 'WSSV_CANDIDATE' | 'HEALTHY_CANDIDATE' | 'INCONCLUSIVE';

export type WssvInferenceResult = {
  verdict: WssvVerdict;
  wssvDetected: boolean | null;
  confidence: number | null;
  lesionCount: number | null;
  classProbabilities: Record<string, number>;
  dominantClass: string;
  durationMs: number;
  modelVersion: string;
};

export type CapturedPhoto = {
  uri: string;
  width: number;
  height: number;
};

export type WssvAnalysisState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'complete'; result: WssvInferenceResult }
  | { status: 'error'; message: string };

export type LiveDetectionResult = {
  dominantClass: string;
  probability: number;
  verdict: WssvVerdict;
};
