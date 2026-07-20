export type WssvVerdict = 'WSSV_CANDIDATE' | 'HEALTHY_CANDIDATE' | 'INCONCLUSIVE';

export type WssvDetection = {
  classIndex: 1 | 2;
  label: 'Healthy' | 'WSSV';
  confidence: number;
  box: {
    xMin: number;
    yMin: number;
    xMax: number;
    yMax: number;
  };
};

export type WssvInferenceResult = {
  verdict: WssvVerdict;
  wssvDetected: boolean | null;
  confidence: number | null;
  lesionCount: number | null;
  wssvCandidates: number;
  healthyCandidates: number;
  durationMs: number;
  modelVersion: string;
  detections: WssvDetection[];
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
