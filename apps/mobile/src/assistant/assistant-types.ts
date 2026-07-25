export type AssistantMode = 'overview' | 'inspection' | 'health' | 'evidence' | 'profile';

export type AssistantVoiceProfile = 'female' | 'male';

export type AssistantLot = {
  id: string;
  batchCode: string;
  status: string;
  species: string;
  weightKg: number;
  originFarm: string | null;
  destinationPort: string | null;
  company: {
    name: string;
  };
  _count?: {
    inspections: number;
    reports: number;
    photos: number;
  };
};

export type AssistantInspection = {
  conductedAt: string;
  wssvDetected: boolean | null;
  wssvConfidence: number | null;
  metabisulfiteEstimated: number | null;
  labMetabisulfite: number | null;
  labWssvResult: boolean | null;
  laboratoryEvidence?: {
    laboratoryName: string;
    environment: 'PRODUCTION' | 'SANDBOX';
    analyses: Array<{
      analyte: string;
      numericResult: number | null;
      booleanResult: boolean | null;
      concentrationUnit: string | null;
    }>;
  } | null;
};

export type AssistantTrace = {
  id: string;
  inspections: AssistantInspection[];
  lotMarketStatuses: Array<{
    market: string;
    trafficLight: string;
    reason: string | null;
  }>;
  workerHealthRecords: Array<{
    isFitForWork: boolean;
    hasSymptoms: boolean;
    hasHandWounds: boolean;
    worker: {
      name: string;
    };
  }>;
  reports: Array<{
    generatedAt: string;
    blockchainAnchor: {
      method: string;
      confirmedAt: string | null;
    } | null;
  }>;
};

export type AssistantWorker = {
  id: string;
  name: string;
  email: string;
};

export type AssistantContext = {
  userName: string;
  canWrite: boolean;
  activeMode: AssistantMode;
  selectedLot: AssistantLot | null;
  lots: AssistantLot[];
  trace: AssistantTrace | null;
  traceLoading: boolean;
  traceError: string | null;
  workers: AssistantWorker[];
  pendingCount: number;
  hasCapturedPhoto: boolean;
  apiUrl: string;
  token: string | null;
};

export type AssistantInspectionDraft = {
  metabisulfiteMeasured?: boolean | null;
  metabisulfiteEstimated?: string;
  metabisulfiteMin?: string;
  metabisulfiteMax?: string;
  wssvAssessed?: boolean | null;
  wssvDetected?: boolean | null;
  wssvConfidence?: string;
  wssvLesionCount?: string;
  wssvProvenance?: 'MANUAL' | 'MODEL_UNVALIDATED';
  wssvModelVersion?: string | null;
};

export type AssistantHealthDraft = {
  workerId?: string;
  temperature?: string;
  hasSymptoms?: boolean;
  symptoms?: string;
  hasHandWounds?: boolean;
  handWoundsDesc?: string;
  isFitForWork?: boolean | null;
};

export type AssistantAction =
  | { type: 'select-lot'; lotId: string }
  | { type: 'navigate'; mode: AssistantMode }
  | { type: 'prepare-inspection'; lotId: string; draft: AssistantInspectionDraft }
  | { type: 'prepare-health'; lotId: string; draft: AssistantHealthDraft };

export type AssistantReply = {
  text: string;
  actions: AssistantAction[];
  retryAfterTrace?: {
    lotId: string;
    input: string;
  };
};

export type AssistantMessage = {
  id: string;
  role: 'assistant' | 'user';
  text: string;
};
