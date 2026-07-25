import { StatusBar } from 'expo-status-bar';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import { createContext, useContext, useEffect, useRef, useState, type ComponentProps } from 'react';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  enqueueInspection,
  getPendingInspections,
  initializeOfflineQueue,
  markPendingAttempt,
  markPendingFailure,
  offlineQueueSchemaVersion,
  parseInspectionPayload,
  type InspectionPayload,
  type QueueScope,
  removePendingInspection,
  setPendingPhotoId,
} from './src/offline-queue';
import {
  defaultMobileApiUrl,
  hasExactApiOrigin,
  resolveApiConfiguration,
} from './src/api-config';
import * as ImagePicker from 'expo-image-picker';
import {
  getInferenceAvailability,
  runWssvInference,
  type WssvAnalysisState,
  type WssvInferenceResult,
  type LiveDetectionResult,
} from './src/ml/inference';
import {
  AssistantLauncher,
  PristinoAssistant,
} from './src/assistant/pristino-assistant';
import type { AssistantAction } from './src/assistant/assistant-types';
import type { CapturedPhoto } from './src/ml/wssv-types';
import { createPhotoUploadPart } from './src/photo-upload-part';
import * as SecureStore from './src/secure-storage';

type Role = 'ADMIN' | 'SUPERVISOR' | 'IMPORTER';
type AuthenticatedMode = 'overview' | 'inspection' | 'health' | 'evidence' | 'profile';
type InspectionStage = 'lot' | 'photo' | 'findings' | 'review';
type ReportActionKind = 'public' | 'pdf' | 'explorer' | 'anchor';
type LabSimulationInput = {
  metabisulfitePpm: number;
  wssvDetected: boolean;
};
type StatusTone = 'green' | 'yellow' | 'red' | 'neutral';
type ThemeMode = 'light' | 'dark';
type ToastTone = 'success' | 'error' | 'info';
type ToastState = { id: number; message: string; tone: ToastTone };
type IoniconName = ComponentProps<typeof Ionicons>['name'];

const DEMO_ACCOUNTS = [
  {
    role: 'Administrador',
    scope: 'Acceso completo',
    email: 'administrador@gmail.com',
    password: 'Admin123!',
  },
  {
    role: 'Supervisor',
    scope: 'Operación de campo',
    email: 'supervisor@gmail.com',
    password: 'Supervisor123!',
  },
  {
    role: 'Importador',
    scope: 'Consulta de trazabilidad',
    email: 'importador@gmail.com',
    password: 'Importador123!',
  },
] as const;

type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  companyId: string | null;
  isActive: boolean;
  company?: {
    id: string;
    name: string;
    taxId: string;
  } | null;
};

type Lot = {
  id: string;
  batchCode: string;
  weightKg: number;
  species: string;
  status: string;
  originFarm: string | null;
  harvestDate: string | null;
  containerId: string | null;
  destinationPort: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  company: {
    id: string;
    name: string;
    taxId: string;
  };
  _count?: {
    inspections: number;
    reports: number;
    photos: number;
  };
};

type MarketRule = {
  id: string;
  market: string;
  name: string;
  maxMetabisulfitePpm: number | null;
  regulatoryVersion: string;
  sourceUrl: string | null;
  effectiveAt: string | null;
  approvalStatus: string;
  isActive: boolean;
  wssvRequired: boolean;
  wssvTolerance: string | null;
  notes: string | null;
};

type AuthResponse = {
  accessToken: string;
  refreshToken: string;
  user: User;
};

type StoredSession = {
  apiUrl: string;
  apiOrigin: string;
  accessToken: string;
  refreshToken: string;
};

type InspectionResponse = {
  id: string;
  marketStatuses: Array<{
    market: string;
    trafficLight: string;
    reason: string | null;
  }>;
};

type ReportResponse = {
  id: string;
  hash: string;
  qrData: string;
  qrImageUrl: string | null;
  publicReportUrl: string | null;
};

type CreatedReportResponse = ReportResponse & {
  reportUrl: string | null;
  pdfHash: string | null;
  generatedAt: string;
  supersededAt: string | null;
};

type AnchorResponse = {
  id: string;
  method: string;
  signature: string | null;
  txHash: string | null;
  txUrl: string | null;
  contentHash: string;
  anchoredAt: string;
  confirmedAt: string | null;
};

type ReportDetail = {
  id: string;
  hash: string;
  pdfHash: string | null;
  generatedAt: string;
  supersededAt: string | null;
  qrData: string;
  qrImageUrl: string | null;
  reportUrl: string | null;
  publicReportUrl: string | null;
  blockchainAnchor: TraceAnchor | null;
  blockchainVerification: boolean;
  legacyUnverifiable: boolean;
};

type LaboratoryAnalysis = {
  id: string;
  analyte: string;
  sampleId: string;
  samplePart: string;
  samplePartDetail: string | null;
  sampleCollectedAt: string;
  sampleReceivedAt: string | null;
  analyzedAt: string;
  methodType: string;
  methodCode: string;
  methodName: string;
  methodVersion: string | null;
  numericResult: number | null;
  booleanResult: boolean | null;
  concentrationUnit: string | null;
  concentrationBasis: string | null;
  limitOfDetection: number | null;
  limitOfQuantification: number | null;
  uncertainty: number | null;
  targetGene: string | null;
  cycleThreshold: number | null;
};

type LaboratoryEvidence = {
  id: string;
  laboratoryName: string;
  laboratoryCountryCode: string;
  accreditationBody: string | null;
  accreditationNumber: string | null;
  accreditationScope: string | null;
  certificateRef: string;
  certificateSha256: string;
  certificateIssuedAt: string;
  environment: 'PRODUCTION' | 'SANDBOX';
  analyses: LaboratoryAnalysis[];
};

type TraceInspection = {
  id: string;
  status: string;
  source: string;
  wssvDetected: boolean | null;
  wssvConfidence: number | null;
  wssvLesionCount: number | null;
  wssvModelVersion: string | null;
  metabisulfiteEstimated: number | null;
  metabisulfiteMin: number | null;
  metabisulfiteMax: number | null;
  metabisulfiteModelVersion: string | null;
  labConfirmed: boolean | null;
  labMetabisulfite: number | null;
  labWssvResult: boolean | null;
  labReportRef: string | null;
  labConfirmedAt: string | null;
  labResultSource: string | null;
  conductedAt: string;
  createdAt: string;
  laboratoryEvidence?: LaboratoryEvidence | null;
};

type TraceMarketStatus = {
  id: string;
  market: string;
  trafficLight: string;
  reason: string | null;
  inspectionId: string | null;
  updatedAt: string;
};

type TraceHealthRecord = {
  id: string;
  temperature: number | null;
  hasSymptoms: boolean;
  symptoms: string | null;
  hasHandWounds: boolean;
  handWoundsDesc: string | null;
  isFitForWork: boolean;
  recordedAt: string;
  worker: Pick<User, 'id' | 'name' | 'email'>;
  recordedBy: Pick<User, 'id' | 'name' | 'email'>;
};

type TraceAnchor = AnchorResponse & {
  contentHash: string;
  signedData: string | null;
  publicKey: string | null;
  anchoredAt: string;
  confirmedAt: string | null;
};

type TraceReport = {
  id: string;
  reportUrl: string | null;
  qrData: string;
  hash: string;
  pdfHash: string | null;
  generatedAt: string;
  supersededAt: string | null;
  blockchainAnchor: TraceAnchor | null;
};

type LotTrace = Lot & {
  inspections: TraceInspection[];
  lotMarketStatuses: TraceMarketStatus[];
  workerHealthRecords: TraceHealthRecord[];
  reports: TraceReport[];
};

const lightColors = {
  harbor: '#EAF0ED',
  harborDeep: '#F4F7F6',
  petrol: '#FFFFFF',
  petrolRaised: '#E8F2EF',
  petrolPressed: '#DDE9E5',
  line: '#D7E1DD',
  lineStrong: '#B5C7BF',
  salt: '#10251E',
  saltMuted: '#405A50',
  kelp: '#5F786E',
  kelpDeep: '#8FA89E',
  coral: '#0B6B5D',
  coralPressed: '#085548',
  ink: '#FFFFFF',
  trafficGreen: '#277A4C',
  trafficYellow: '#946900',
  trafficRed: '#B54038',
  trafficUnknown: '#60776E',
} as const;

type ThemeColors = { [Key in keyof typeof lightColors]: string };

const darkColors: ThemeColors = {
  harbor: '#0B1A16',
  harborDeep: '#081411',
  petrol: '#0E211B',
  petrolRaised: '#142B24',
  petrolPressed: '#1B382F',
  line: '#244039',
  lineStrong: '#3B5B50',
  salt: '#F3F1E8',
  saltMuted: '#C0CEC8',
  kelp: '#92AA9F',
  kelpDeep: '#547568',
  coral: '#55C9B1',
  coralPressed: '#3DB49D',
  ink: '#071410',
  trafficGreen: '#75D39A',
  trafficYellow: '#F0C66A',
  trafficRed: '#FF8B82',
  trafficUnknown: '#A3B7AE',
};

const themePreferenceKey = 'pristino_theme_v1';
const themeStyles = {
  light: createStyles(lightColors),
  dark: createStyles(darkColors),
};
type ThemeContextValue = {
  mode: ThemeMode;
  colors: ThemeColors;
  styles: (typeof themeStyles)[ThemeMode];
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const apiConfiguration = resolveApiConfiguration(
  process.env.EXPO_PUBLIC_API_URL?.trim() || defaultMobileApiUrl,
  __DEV__,
);
const sessionKey = 'pristino_session_v2';
const legacyAccessTokenKey = 'pristino_access_token';
const legacyRefreshTokenKey = 'pristino_refresh_token';
const inspectionStages: Array<{ id: InspectionStage; short: string; label: string }> = [
  { id: 'lot', short: '01', label: 'Lote' },
  { id: 'photo', short: '02', label: 'Foto' },
  { id: 'findings', short: '03', label: 'Hallazgos' },
  { id: 'review', short: '04', label: 'Revisión' },
];
const defaultHealthRecordForm = {
  workerId: '',
  temperature: '',
  hasSymptoms: false,
  symptoms: '',
  hasHandWounds: false,
  handWoundsDesc: '',
  isFitForWork: null as boolean | null,
};
const defaultInspectionForm = {
  metabisulfiteMeasured: null as boolean | null,
  metabisulfiteEstimated: '',
  metabisulfiteMin: '',
  metabisulfiteMax: '',
  wssvAssessed: null as boolean | null,
  wssvDetected: null as boolean | null,
  wssvConfidence: '',
  wssvLesionCount: '',
  wssvProvenance: 'MANUAL' as 'MANUAL' | 'MODEL_UNVALIDATED',
  wssvModelVersion: null as string | null,
};
const mobileRefreshPromises = new Map<string, Promise<AuthResponse | null>>();
const apiRequestTimeoutMs = 30_000;
const photoUploadTimeoutMs = 60_000;

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <PristinoApp />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>('light');
  const manualSelectionRef = useRef(false);

  useEffect(() => {
    void SecureStore.getItemAsync(themePreferenceKey).then((storedMode) => {
      if (
        !manualSelectionRef.current &&
        (storedMode === 'light' || storedMode === 'dark')
      ) {
        setMode(storedMode);
      }
    }).catch(() => undefined);
  }, []);

  function toggleTheme() {
    manualSelectionRef.current = true;
    const nextMode = mode === 'light' ? 'dark' : 'light';
    setMode(nextMode);
    void SecureStore.setItemAsync(themePreferenceKey, nextMode).catch(() => undefined);
  }

  return (
    <ThemeContext.Provider
      value={{
        mode,
        colors: mode === 'light' ? lightColors : darkColors,
        styles: themeStyles[mode],
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

function useTheme() {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme debe usarse dentro de ThemeProvider.');
  return theme;
}

function PristinoApp() {
  const { colors, mode, styles } = useTheme();
  const insets = useSafeAreaInsets();
  const inferenceAvailability = getInferenceAvailability();
  const cameraRef = useRef<CameraView | null>(null);
  const liveDetectionRef = useRef<boolean>(false);
  const busyRef = useRef(false);
  const toastIdRef = useRef(0);
  const inspectionRequestIdRef = useRef(Crypto.randomUUID());
  const draftPhotoIdRef = useRef<string | null>(null);
  const traceRequestRef = useRef(0);
  const usersRequestRef = useRef(0);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const hasCameraPermission = Boolean(cameraPermission?.granted);
  const [isPending, setIsPending] = useState(false);
  const { width } = useWindowDimensions();
  const isCompact = width < 600;
  const isTablet = width >= 720;

  const [reduceMotion, setReduceMotion] = useState(true);
  const apiUrl = apiConfiguration.apiUrl;
  const [token, setToken] = useState<string | null>(null);
  const [sessionOrigin, setSessionOrigin] = useState<string | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [activeMode, setActiveMode] = useState<AuthenticatedMode>('overview');
  const [inspectionStage, setInspectionStage] = useState<InspectionStage>('lot');
  const [lots, setLots] = useState<Lot[]>([]);
  const [marketRules, setMarketRules] = useState<MarketRule[]>([]);
  const [authorizedUsers, setAuthorizedUsers] = useState<User[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersNotice, setUsersNotice] = useState<string | null>(null);
  const [selectedLotId, setSelectedLotId] = useState<string>('');
  const [lotTrace, setLotTrace] = useState<LotTrace | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [structuredEvidenceNotice, setStructuredEvidenceNotice] = useState<string | null>(null);
  const [capturedPhotoUri, setCapturedPhotoUri] = useState<string | null>(null);
  const [wssvAnalysis, setWssvAnalysis] = useState<WssvAnalysisState>({ status: 'idle' });
  const [showCamera, setShowCamera] = useState(false);
  const [cameraReviewPhoto, setCameraReviewPhoto] = useState<CapturedPhoto | null>(null);
  const [liveResult, setLiveResult] = useState<LiveDetectionResult | null>(null);
  const [lastInspection, setLastInspection] = useState<InspectionResponse | null>(null);
  const [lastReport, setLastReport] = useState<ReportResponse | null>(null);
  const [lastAnchor, setLastAnchor] = useState<AnchorResponse | null>(null);
  const [reportAction, setReportAction] = useState<{
    id: string;
    kind: ReportActionKind;
  } | null>(null);
  const [simulatingLabId, setSimulatingLabId] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [assistantVisible, setAssistantVisible] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(() =>
    apiConfiguration.error
      ? { id: 0, message: 'No fue posible conectar con el servicio. Contacta al administrador.', tone: 'error' }
      : null,
  );

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [inspectionForm, setInspectionForm] = useState(defaultInspectionForm);
  const [healthRecordForm, setHealthRecordForm] = useState(defaultHealthRecordForm);

  useEffect(() => {
    void initializeOfflineQueue().catch(handleError);
    void restoreStoredSession(apiConfiguration).then((storedSession) => {
      if (!storedSession) return;
      setToken(storedSession.accessToken);
      setSessionOrigin(storedSession.apiOrigin);
    });

    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!me || !sessionOrigin) {
      setPendingCount(0);
      return;
    }

    void refreshPendingCount(me);
  }, [me, sessionOrigin]);

  useEffect(() => {
    if (!token || me) {
      return;
    }

    runAction(async () => loadDashboard(token));
  }, [apiUrl, me, token]);

  useEffect(() => {
    if (
      !token ||
      !sessionOrigin ||
      !selectedLotId ||
      (!assistantVisible && !['overview', 'health', 'evidence'].includes(activeMode))
    ) {
      return;
    }

    void loadLotTrace(selectedLotId, token, sessionOrigin);
  }, [activeMode, assistantVisible, selectedLotId, sessionOrigin, token]);

  useEffect(() => {
    if (!toast) return;
    const duration = toast.tone === 'error' ? 5600 : 3400;
    const timeout = setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, duration);
    return () => clearTimeout(timeout);
  }, [toast]);

  function runAction(action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setIsPending(true);
    void action()
      .catch(handleError)
      .finally(() => {
        busyRef.current = false;
        setIsPending(false);
      });
  }

  function applyRefreshedSession(session: AuthResponse | null) {
    if (session) {
      setToken(session.accessToken);
      setMe(session.user);
      return;
    }

    setToken(null);
    setSessionOrigin(null);
    setMe(null);
    setLots([]);
    setMarketRules([]);
    usersRequestRef.current += 1;
    setAuthorizedUsers([]);
    setUsersLoading(false);
    setUsersNotice(null);
    setSelectedLotId('');
    setActiveMode('overview');
    setInspectionStage('lot');
    clearTraceState();
    resetLotArtifacts();
    void clearStoredSession(sessionOrigin ?? undefined);
  }

  async function request<T>(
    path: string,
    currentToken: string | null,
    method = 'GET',
    body?: unknown,
    authenticatedOrigin = sessionOrigin,
  ) {
    if (!apiConfiguration.apiOrigin) {
      throw new Error('No fue posible conectar con el servicio. Contacta al administrador.');
    }
    if (currentToken && authenticatedOrigin !== apiConfiguration.apiOrigin) {
      throw new Error('La sesión ya no es válida para este servicio. Inicia sesión nuevamente.');
    }

    return apiRequest<T>(
      apiUrl,
      path,
      currentToken,
      method,
      body,
      apiConfiguration.apiOrigin,
      applyRefreshedSession,
    );
  }

  async function loadDashboard(
    currentToken: string,
    authenticatedOrigin = sessionOrigin,
  ) {
    setToast(null);

    try {
      const [profile, lotsResponse, rulesResponse] = await Promise.all([
        request<User>('/auth/me', currentToken, 'GET', undefined, authenticatedOrigin),
        request<Lot[]>('/lots', currentToken, 'GET', undefined, authenticatedOrigin),
        request<MarketRule[]>('/market-rules', currentToken, 'GET', undefined, authenticatedOrigin),
      ]);

      setMe(profile);
      setLots(lotsResponse);
      setMarketRules(rulesResponse);
      setSelectedLotId((current) =>
        lotsResponse.some((lot) => lot.id === current) ? current : lotsResponse[0]?.id || '',
      );
      if (canRoleWrite(profile.role)) {
        void loadAuthorizedUsers(profile, currentToken, authenticatedOrigin);
      } else {
        usersRequestRef.current += 1;
        setAuthorizedUsers([]);
        setUsersLoading(false);
        setUsersNotice(null);
      }
    } catch (loadError) {
      handleError(loadError);
    }
  }

  async function loadAuthorizedUsers(
    profile: User,
    currentToken: string,
    authenticatedOrigin = sessionOrigin,
  ) {
    const requestId = ++usersRequestRef.current;
    setUsersLoading(true);
    setUsersNotice(null);
    try {
      const response = await request<User[]>(
        '/users',
        currentToken,
        'GET',
        undefined,
        authenticatedOrigin,
      );
      if (requestId !== usersRequestRef.current) return;
      setAuthorizedUsers(
        response.filter(
          (user) =>
            user.isActive &&
            (profile.role === 'ADMIN' || user.companyId === profile.companyId),
        ),
      );
    } catch (usersError) {
      if (requestId !== usersRequestRef.current) return;
      setAuthorizedUsers([]);
      setUsersNotice(
        usersError instanceof ApiRequestError && usersError.status === 403
          ? 'Tu rol no está autorizado para consultar el directorio. El resto de la aplicación sigue disponible.'
          : `No se pudo cargar el directorio de operarios: ${getErrorMessage(usersError)}`,
      );
    } finally {
      if (requestId === usersRequestRef.current) setUsersLoading(false);
    }
  }

  async function loadLotTrace(
    lotId: string,
    currentToken = token,
    authenticatedOrigin = sessionOrigin,
  ) {
    if (!lotId || !currentToken || !authenticatedOrigin) return;
    const requestId = ++traceRequestRef.current;
    setTraceLoading(true);
    setTraceError(null);
    setStructuredEvidenceNotice(null);

    try {
      const trace = await request<LotTrace>(
        `/lots/${encodeURIComponent(lotId)}/trace`,
        currentToken,
        'GET',
        undefined,
        authenticatedOrigin,
      );
      if (requestId !== traceRequestRef.current) return;

      let inspections = trace.inspections;
      try {
        inspections = await request<TraceInspection[]>(
          `/inspections?lotId=${encodeURIComponent(lotId)}`,
          currentToken,
          'GET',
          undefined,
          authenticatedOrigin,
        );
      } catch (evidenceError) {
        if (requestId !== traceRequestRef.current) return;
        setStructuredEvidenceNotice(
          `La traza está disponible, pero no se pudo ampliar la evidencia de laboratorio: ${getErrorMessage(evidenceError)}`,
        );
      }

      if (requestId !== traceRequestRef.current) return;
      setLotTrace({ ...trace, inspections });
    } catch (loadError) {
      if (requestId !== traceRequestRef.current) return;
      setLotTrace(null);
      setTraceError(getErrorMessage(loadError));
    } finally {
      if (requestId === traceRequestRef.current) setTraceLoading(false);
    }
  }

  function handleError(value: unknown) {
    if (value instanceof Error) {
      showToast(value.message, 'error');
      return;
    }

    showToast('Ocurrió un error inesperado. Intenta nuevamente.', 'error');
  }

  function showToast(message: string, tone: ToastTone) {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, message, tone });
  }

  function clearMessages() {
    setToast(null);
  }

  function closeCamera() {
    setShowCamera(false);
    setCameraReviewPhoto(null);
    setLiveResult(null);
  }

  function openCamera() {
    clearMessages();
    setCameraReviewPhoto(null);
    setLiveResult(null);
    setShowCamera(true);
  }

  async function handleLiveFrame(photo: CapturedPhoto): Promise<LiveDetectionResult | null> {
    try {
      const result = await runWssvInference(photo);
      return {
        dominantClass: result.dominantClass,
        probability: result.confidence ?? 0,
        verdict: result.verdict,
      };
    } catch {
      return null;
    }
  }

  async function handleGalleryPhoto() {
    clearMessages();
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        showToast('Permiso de galería no concedido.', 'error');
        return;
      }
      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.82,
        aspect: [4, 3],
      });
      if (pickerResult.canceled) return;
      const asset = pickerResult.assets[0];
      if (!asset) return;
      setCameraReviewPhoto({ uri: asset.uri, width: asset.width, height: asset.height });
    } catch (galleryError) {
      handleError(galleryError);
    }
  }

  function resetInspectionDraft() {
    setCapturedPhotoUri(null);
    setWssvAnalysis({ status: 'idle' });
    closeCamera();
    setInspectionForm(defaultInspectionForm);
    inspectionRequestIdRef.current = Crypto.randomUUID();
    draftPhotoIdRef.current = null;
  }

  function resetLotArtifacts() {
    resetInspectionDraft();
    setLastInspection(null);
    setLastReport(null);
    setLastAnchor(null);
    setSimulatingLabId(null);
    setHealthRecordForm(defaultHealthRecordForm);
  }

  function clearTraceState() {
    traceRequestRef.current += 1;
    setLotTrace(null);
    setTraceLoading(false);
    setTraceError(null);
    setStructuredEvidenceNotice(null);
  }

  function handleSelectLot(lotId: string) {
    if (isPending) return;
    if (lotId !== selectedLotId) {
      resetLotArtifacts();
      clearTraceState();
      setInspectionStage('lot');
    }
    clearMessages();
    setSelectedLotId(lotId);
  }

  function handleModeChange(mode: AuthenticatedMode) {
    if (isPending) return;
    closeCamera();
    setActiveMode(mode);
  }

  function handleAssistantAction(action: AssistantAction) {
    if (isPending) {
      showToast('Espera a que termine la operación actual.', 'info');
      return;
    }

    if (action.type === 'select-lot') {
      handleSelectLot(action.lotId);
      return;
    }
    if (action.type === 'prepare-inspection') {
      setInspectionForm((current) => ({ ...current, ...action.draft }));
      const photoBelongsToTargetLot =
        action.lotId === selectedLotId && Boolean(capturedPhotoUri);
      setInspectionStage(photoBelongsToTargetLot ? 'findings' : 'photo');
      showToast('Borrador de inspección preparado para revisión.', 'success');
      return;
    }
    if (action.type === 'prepare-health') {
      setHealthRecordForm((current) => ({ ...current, ...action.draft }));
      showToast('Borrador sanitario preparado para revisión.', 'success');
      return;
    }

    closeCamera();
    setActiveMode(action.mode);
    setAssistantVisible(false);
  }

  function clearSessionState() {
    setToken(null);
    setSessionOrigin(null);
    setMe(null);
    setLots([]);
    setMarketRules([]);
    usersRequestRef.current += 1;
    setAuthorizedUsers([]);
    setUsersLoading(false);
    setUsersNotice(null);
    clearTraceState();
    resetLotArtifacts();
    setSelectedLotId('');
    setActiveMode('overview');
    setInspectionStage('lot');
    setAssistantVisible(false);
    setLoginForm((current) => ({ ...current, password: '' }));
  }

  function handleLogout() {
    clearMessages();

    runAction(async () => {
      const storedSession = await readStoredSession();
      try {
        if (storedSession) {
          await apiRequest(
            storedSession.apiUrl,
            '/auth/logout',
            null,
            'POST',
            { refreshToken: storedSession.refreshToken },
            storedSession.apiOrigin,
          );
        }
      } catch {
        // Local logout must still revoke access on this device when the API is unreachable.
      } finally {
        await clearStoredSession(storedSession?.apiOrigin);
        clearSessionState();
        showToast('Sesión cerrada correctamente.', 'info');
      }
    });
  }

  function handleAuth() {
    clearMessages();

    runAction(async () => {
      try {
        if (!apiConfiguration.apiOrigin) {
          throw new Error('No fue posible conectar con el servicio. Contacta al administrador.');
        }
        const response = await request<AuthResponse>(
          '/auth/login',
          null,
          'POST',
          loginForm,
        );

        await persistStoredSession(apiUrl, apiConfiguration.apiOrigin, response);
        setToken(response.accessToken);
        setSessionOrigin(apiConfiguration.apiOrigin);
        setMe(response.user);
        setActiveMode('overview');
        setInspectionStage('lot');
        setLoginForm((current) => ({ ...current, password: '' }));
        await loadDashboard(response.accessToken, apiConfiguration.apiOrigin);
        showToast(`Bienvenido, ${response.user.name.split(' ')[0]}. Sesión iniciada.`, 'success');
      } catch (authError) {
        handleError(authError);
      }
    });
  }

  function handleCapturePhoto() {
    clearMessages();

    runAction(async () => {
      try {
        if (!cameraRef.current) {
          throw new Error('La cámara aún no está lista. Espera un momento e intenta de nuevo.');
        }
        const result = await cameraRef.current.takePictureAsync({ quality: 0.82 });
        setCameraReviewPhoto(result);
      } catch (captureError) {
        handleError(captureError);
      }
    });
  }

  function handleConfirmCapturedPhoto() {
    const photo = cameraReviewPhoto;
    if (!photo) return;

    clearMessages();
    closeCamera();
    runAction(async () => {
      try {
        draftPhotoIdRef.current = null;
        setCapturedPhotoUri(photo.uri);
        setWssvAnalysis({ status: 'running' });
        setInspectionForm((current) => ({
          ...current,
          metabisulfiteMeasured: current.metabisulfiteMeasured ?? false,
          wssvAssessed: false,
          wssvDetected: null,
          wssvConfidence: '',
          wssvLesionCount: '',
          wssvProvenance: 'MANUAL',
          wssvModelVersion: null,
        }));

        try {
          const analysis = await runWssvInference(photo);
          setWssvAnalysis({ status: 'complete', result: analysis });
          const detected = analysis.wssvDetected;
          const confidence = analysis.confidence;
          if (detected !== null && confidence !== null) {
            setInspectionForm((current) => ({
              ...current,
              wssvAssessed: true,
              wssvDetected: detected,
              wssvConfidence: formatInferenceConfidence(confidence),
              wssvLesionCount: '',
              wssvProvenance: 'MODEL_UNVALIDATED',
              wssvModelVersion: analysis.modelVersion,
            }));
            showToast('Fotografía confirmada y análisis visual completado.', 'success');
          } else {
            showToast(
              'La fotografía fue confirmada. Toma otra foto o completa la evaluación visual.',
              'info',
            );
          }
        } catch (analysisError) {
          setWssvAnalysis({ status: 'error', message: getErrorMessage(analysisError) });
          showToast(
            'La fotografía fue confirmada. Puedes continuar con la evaluación visual.',
            'info',
          );
        }
      } catch (confirmationError) {
        handleError(confirmationError);
      }
    });
  }

  function handleReviewInspection() {
    clearMessages();
    try {
      const normalizedForm = normalizeInspectionDeclarations(inspectionForm);
      buildInspectionPayload(normalizedForm, inspectionRequestIdRef.current);
      setInspectionForm(normalizedForm);
      setInspectionStage('review');
    } catch (reviewError) {
      handleError(reviewError);
    }
  }

  function handleSubmitInspection() {
    clearMessages();

    runAction(async () => {
      try {
          if (!token) {
            throw new Error('Debes iniciar sesión.');
          }
          if (me?.role === 'IMPORTER') {
            throw new Error('El rol Importador tiene acceso de consulta, no de escritura.');
          }
          if (!selectedLotId) {
            throw new Error('Selecciona un lote.');
          }
          if (!capturedPhotoUri) {
            throw new Error('Captura y confirma una foto primero.');
          }

          if (!me || !sessionOrigin || !apiConfiguration.apiOrigin) {
            throw new Error('La sesión no tiene un origen e identidad verificables.');
          }
          const inspectionPayload = buildInspectionPayload(
            inspectionForm,
            inspectionRequestIdRef.current,
          );
          const network = await Network.getNetworkStateAsync();

          if (!network.isConnected || !network.isInternetReachable) {
            await enqueueInspection({
              ...getQueueScope(me, sessionOrigin),
              lotId: selectedLotId,
              photoUri: capturedPhotoUri,
              photoId: draftPhotoIdRef.current,
              payload: inspectionPayload,
            });
            await refreshPendingCount(me);
            resetInspectionDraft();
            setInspectionStage('lot');
            setLastInspection(null);
            setLastReport(null);
            setLastAnchor(null);
            showToast('Sin conexión. La inspección quedó guardada para sincronizar después.', 'info');
            return;
          }

          if (!draftPhotoIdRef.current) {
            const photo = await uploadPhoto(
              apiUrl,
              `/lots/${selectedLotId}/photos/upload`,
              token,
              capturedPhotoUri,
              sessionOrigin,
              applyRefreshedSession,
            );
            draftPhotoIdRef.current = photo.id;
          }

          const inspection = await request<InspectionResponse>(
            '/inspections',
            token,
            'POST',
            {
              lotId: selectedLotId,
              photoId: draftPhotoIdRef.current,
              ...inspectionPayload,
            },
          );

          setLastInspection(inspection);
          resetInspectionDraft();
          setInspectionStage('lot');
          setLastReport(null);
          setLastAnchor(null);
          showToast(
            inspectionPayload.source === 'MODEL_UNVALIDATED'
              ? 'Inspección con análisis WSSV registrada. El semáforo fue actualizado.'
              : 'Inspección manual registrada. El semáforo fue recalculado por el servidor.',
            'success',
          );
          await loadDashboard(token);
          await loadLotTrace(selectedLotId, token);
      } catch (inspectionError) {
        handleError(inspectionError);
      }
    });
  }

  function handleSyncPending() {
    clearMessages();

    runAction(async () => {
      try {
          if (!token || !me || !sessionOrigin) {
            throw new Error('Debes iniciar sesión.');
          }
          if (me?.role === 'IMPORTER') {
            throw new Error('El rol Importador no puede sincronizar registros de escritura.');
          }

          const network = await Network.getNetworkStateAsync();
          if (!network.isConnected || !network.isInternetReachable) {
            throw new Error('Aún no hay conexión a internet. La cola local permanece intacta.');
          }

          const scope = getQueueScope(me, sessionOrigin);
          const pending = await getPendingInspections(scope);
          let synchronized = 0;
          let failed = 0;
          for (const item of pending) {
            await markPendingAttempt(item.id, scope);
            try {
              if (item.schemaVersion !== offlineQueueSchemaVersion) {
                throw new Error(
                  `Versión de cola ${item.schemaVersion} no compatible con esta aplicación.`,
                );
              }
              const payload = parseInspectionPayload(item.payloadJson);
              let photoId = item.photoId;
              if (!photoId) {
                const photo = await uploadPhoto(
                  apiUrl,
                  `/lots/${item.lotId}/photos/upload`,
                  token,
                  item.photoUri,
                  sessionOrigin,
                  applyRefreshedSession,
                );
                photoId = photo.id;
                await setPendingPhotoId(item.id, scope, photoId);
              }
              await request('/inspections', token, 'POST', {
                lotId: item.lotId,
                photoId,
                ...payload,
              });
              await removePendingInspection(item.id, scope);
              synchronized += 1;
            } catch (itemError) {
              failed += 1;
              await markPendingFailure(item.id, scope, getErrorMessage(itemError));
            }
          }

          await refreshPendingCount(me);
          if (synchronized > 0) await loadDashboard(token);
          setLastInspection(null);
          setLastReport(null);
          setLastAnchor(null);
          showToast(
            `${synchronized} inspecciones sincronizadas; ${failed} pendientes de reintento.`,
            failed > 0 ? 'info' : 'success',
          );
      } catch (syncError) {
        handleError(syncError);
      }
    });
  }

  async function refreshPendingCount(user = me) {
    if (!user || !sessionOrigin) {
      setPendingCount(0);
      return;
    }
    const pending = await getPendingInspections(getQueueScope(user, sessionOrigin));
    setPendingCount(pending.length);
  }

  function handleSimulateLaboratory(
    inspectionId: string,
    input: LabSimulationInput,
  ) {
    clearMessages();

    runAction(async () => {
      setSimulatingLabId(inspectionId);
      try {
        if (!token) {
          throw new Error('Debes iniciar sesión.');
        }
        if (me?.role === 'IMPORTER') {
          throw new Error('El rol Importador tiene acceso de consulta, no de escritura.');
        }
        if (!selectedLotId) {
          throw new Error('Selecciona un lote.');
        }

        await request(
          `/webhooks/lab-result/sandbox/${encodeURIComponent(inspectionId)}/simulate`,
          token,
          'POST',
          input,
        );
        showToast(
          'Resultado ficticio emitido. Quedó identificado como sandbox no certificable.',
          'success',
        );
        await loadDashboard(token);
        await loadLotTrace(selectedLotId, token);
      } catch (simulationError) {
        handleError(simulationError);
      } finally {
        setSimulatingLabId(null);
      }
    });
  }

  function handleGenerateReport() {
    clearMessages();

    runAction(async () => {
      try {
          if (!token) {
            throw new Error('Debes iniciar sesión.');
          }
          if (me?.role === 'IMPORTER') {
            throw new Error('El rol Importador tiene acceso de consulta, no de escritura.');
          }
          if (!selectedLotId) {
            throw new Error('Selecciona un lote.');
          }
          if (!selectedLotHasInspection) {
            throw new Error('El lote necesita al menos una inspección antes de emitir un reporte.');
          }

          const report = await request<CreatedReportResponse>(
            `/lots/${selectedLotId}/report`,
            token,
            'POST',
          );

          // The signed PDF URL returned on creation is intentionally not retained in state.
          setLastReport({
            id: report.id,
            hash: report.hash,
            qrData: report.qrData,
            qrImageUrl: report.qrImageUrl,
            publicReportUrl: report.publicReportUrl,
          });
          setLastAnchor(null);
          showToast('Reporte creado. Registrando el anclaje de integridad.', 'info');

          try {
            const anchor = await request<AnchorResponse>(
              `/reports/${report.id}/anchor`,
              token,
              'POST',
            );
            setLastAnchor(anchor);
            showToast(`Reporte y anclaje creados. Método: ${anchor.method}.`, 'success');
          } catch (anchorError) {
            const detail =
              anchorError instanceof Error ? anchorError.message : 'respuesta no reconocida';
            showToast(
              `El reporte fue creado y permanece disponible, pero el anclaje falló: ${detail}`,
              'error',
            );
          }

          await loadDashboard(token);
          await loadLotTrace(selectedLotId, token);
      } catch (reportError) {
        handleError(reportError);
      }
    });
  }

  function handleOpenPublicReport(reportId: string, qrData: string) {
    clearMessages();
    runAction(async () => {
      setReportAction({ id: reportId, kind: 'public' });
      try {
        if (!token) throw new Error('Debes iniciar sesion.');
        const detail = await request<ReportDetail>(`/reports/${reportId}`, token);
        await openExternalUrl(
          detail.publicReportUrl ?? publicReportUrlFromQrData(qrData),
          'El reporte no contiene un enlace público HTTPS válido.',
        );
      } catch (openError) {
        handleError(openError);
      } finally {
        setReportAction(null);
      }
    });
  }

  function handleOpenReportPdf(reportId: string) {
    clearMessages();
    runAction(async () => {
      setReportAction({ id: reportId, kind: 'pdf' });
      try {
        if (!token) throw new Error('Debes iniciar sesión.');
        const detail = await request<ReportDetail>(`/reports/${reportId}`, token);
        await openExternalUrl(
          detail.reportUrl,
          detail.legacyUnverifiable
            ? 'Este reporte heredado no tiene un PDF inmutable verificable.'
            : 'No se pudo obtener un enlace temporal para el PDF.',
        );
      } catch (openError) {
        handleError(openError);
      } finally {
        setReportAction(null);
      }
    });
  }

  function handleOpenExplorer(reportId: string, txUrl: string | null) {
    clearMessages();
    runAction(async () => {
      setReportAction({ id: reportId, kind: 'explorer' });
      try {
        await openExternalUrl(txUrl, 'El anclaje no contiene un enlace de explorador válido.');
      } catch (openError) {
        handleError(openError);
      } finally {
        setReportAction(null);
      }
    });
  }

  function handleRetryAnchor(reportId: string) {
    clearMessages();
    runAction(async () => {
      setReportAction({ id: reportId, kind: 'anchor' });
      try {
        if (!token || !selectedLotId) throw new Error('Debes iniciar sesión y seleccionar un lote.');
        if (!canWrite) {
          throw new Error('El rol Importador tiene acceso de consulta, no de escritura.');
        }
        const report = lotTrace?.reports.find((item) => item.id === reportId);
        if (!report) throw new Error('El reporte ya no está disponible en el expediente cargado.');
        if (report.supersededAt) throw new Error('Un reporte supersedido no puede anclarse.');
        if (report.blockchainAnchor) throw new Error('El reporte ya tiene un anclaje asociado.');

        const anchor = await request<AnchorResponse>(
          `/reports/${reportId}/anchor`,
          token,
          'POST',
        );
        setLastAnchor(anchor);
        showToast(`Anclaje registrado. Método: ${anchor.method}.`, 'success');
        await loadLotTrace(selectedLotId, token);
      } catch (anchorError) {
        handleError(anchorError);
      } finally {
        setReportAction(null);
      }
    });
  }

  function handleCreateHealthRecord() {
    clearMessages();

    runAction(async () => {
      try {
          if (!token) {
            throw new Error('Debes iniciar sesión.');
          }
          if (me?.role === 'IMPORTER') {
            throw new Error('El rol Importador tiene acceso de consulta, no de escritura.');
          }
          if (!selectedLotId) {
            throw new Error('Selecciona un lote.');
          }
          if (!healthRecordForm.workerId) {
            throw new Error('Selecciona un operario autorizado.');
          }
          if (!availableWorkers.some((worker) => worker.id === healthRecordForm.workerId)) {
            throw new Error('El operario seleccionado no pertenece al ámbito del lote activo.');
          }
          if (healthRecordForm.hasSymptoms && !healthRecordForm.symptoms.trim()) {
            throw new Error('Describe los síntomas declarados.');
          }
          if (healthRecordForm.hasHandWounds && !healthRecordForm.handWoundsDesc.trim()) {
            throw new Error('Describe las heridas declaradas.');
          }
          if (healthRecordForm.isFitForWork === null) {
            throw new Error('Declara explícitamente si el operario es apto para el trabajo.');
          }
          if (
            healthRecordForm.isFitForWork &&
            (healthRecordForm.hasSymptoms || healthRecordForm.hasHandWounds)
          ) {
            throw new Error('Un operario con síntomas o heridas no puede declararse apto.');
          }

          const temperatureText = healthRecordForm.temperature.trim();
          const temperature = temperatureText === '' ? undefined : Number(temperatureText);
          if (
            temperature !== undefined &&
            (!Number.isFinite(temperature) || temperature < 30 || temperature > 45)
          ) {
            throw new Error('La temperatura debe estar entre 30 y 45 °C, o dejarse vacía.');
          }

          await request(
            `/lots/${selectedLotId}/health-records`,
            token,
            'POST',
            {
              workerId: healthRecordForm.workerId,
              temperature,
              hasSymptoms: healthRecordForm.hasSymptoms,
              symptoms: healthRecordForm.hasSymptoms
                ? healthRecordForm.symptoms.trim()
                : undefined,
              hasHandWounds: healthRecordForm.hasHandWounds,
              handWoundsDesc: healthRecordForm.hasHandWounds
                ? healthRecordForm.handWoundsDesc.trim()
                : undefined,
              isFitForWork: healthRecordForm.isFitForWork,
            },
          );

          setHealthRecordForm(defaultHealthRecordForm);
          setLastReport(null);
          setLastAnchor(null);
          showToast('Registro sanitario agregado. Ya puedes generar un reporte actualizado.', 'success');
          await loadLotTrace(selectedLotId, token);
      } catch (recordError) {
        handleError(recordError);
      }
    });
  }

  const selectedLot = lots.find((lot) => lot.id === selectedLotId) ?? null;
  const canWrite = me?.role === 'ADMIN' || me?.role === 'SUPERVISOR';
  const availableWorkers = selectedLot
    ? authorizedUsers.filter((user) => user.companyId === selectedLot.company.id && user.isActive)
    : [];
  const selectedLotInspectionCount = selectedLot?._count?.inspections ??
    (lotTrace?.id === selectedLotId ? lotTrace.inspections.length : 0);
  const selectedLotHasInspection = selectedLotInspectionCount > 0;
  const stageIndex = inspectionStages.findIndex((stage) => stage.id === inspectionStage);

  function isStageEnabled(stage: InspectionStage) {
    const nextIndex = inspectionStages.findIndex((item) => item.id === stage);
    return nextIndex <= stageIndex;
  }

  return (
    <View style={[styles.safeArea, { paddingTop: Math.max(insets.top, 8) }]}>
      <StatusBar style={mode === 'light' ? 'dark' : 'light'} />
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.appShell}>
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              token && me ? { paddingBottom: 76 + insets.bottom } : null,
            ]}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
          >
            <View style={[styles.content, width >= 720 ? styles.contentTablet : null]}>
              <AppHeader pendingCount={pendingCount} />

              {!token || !me ? (
                <View style={styles.authLayout}>
                  <View style={styles.authPrimary}>
                    <Card code="ACCESO" title="Ingreso de personal autorizado">
                      <Text style={styles.bodyText}>
                        Selecciona un acceso demo para la presentación o usa las credenciales
                        asignadas por tu organización.
                      </Text>
                      <View style={styles.demoAccess}>
                        <View style={styles.demoAccessHeader}>
                          <View style={styles.demoAccessTitleGroup}>
                            <Text style={styles.demoAccessEyebrow}>ACCESO</Text>
                            <Text style={styles.demoAccessTitle}>Credenciales de prueba</Text>
                          </View>
                          <View style={styles.demoBadge}>
                            <Text style={styles.demoBadgeText}>DEMO</Text>
                          </View>
                        </View>
                        <View style={styles.demoAccountList}>
                          {DEMO_ACCOUNTS.map((account) => (
                            <Pressable
                              key={account.email}
                              style={({ pressed }) => [
                                styles.demoAccount,
                                pressed ? styles.demoAccountPressed : null,
                              ]}
                              onPress={() => {
                                setLoginForm({
                                  email: account.email,
                                  password: account.password,
                                });
                                showToast(
                                  `Acceso ${account.role.toLowerCase()} cargado.`,
                                  'info',
                                );
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={`Usar acceso de ${account.role}`}
                            >
                              <View style={styles.demoAccountHead}>
                                <View style={styles.demoAccountIdentity}>
                                  <Text style={styles.demoAccountRole}>{account.role}</Text>
                                  <Text style={styles.demoAccountScope}>{account.scope}</Text>
                                </View>
                                <View style={styles.demoUseBadge}>
                                  <Text style={styles.demoUseBadgeText}>USAR</Text>
                                </View>
                              </View>
                              <Text style={styles.demoCredential} selectable>
                                {account.email}
                              </Text>
                              <Text style={styles.demoCredential} selectable>
                                {account.password}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                        <Text style={styles.demoAccessNote}>
                          Información ficticia preparada exclusivamente para demostrar Pristino.
                        </Text>
                      </View>
                      {!apiConfiguration.apiOrigin ? (
                        <View style={styles.serviceNotice} accessibilityRole="alert">
                          <Ionicons name="cloud-offline-outline" size={20} color={colors.trafficRed} />
                          <Text style={styles.serviceNoticeText}>
                            El servicio no está disponible. Contacta al administrador.
                          </Text>
                        </View>
                      ) : null}
                      <FormField
                        label="Correo electrónico"
                        value={loginForm.email}
                        onChangeText={(value) =>
                          setLoginForm((current) => ({ ...current, email: value }))
                        }
                        autoCapitalize="none"
                        keyboardType="email-address"
                        textContentType="emailAddress"
                        autoComplete="email"
                        returnKeyType="next"
                      />
                      <FormField
                        label="Contraseña"
                        value={loginForm.password}
                        onChangeText={(value) =>
                          setLoginForm((current) => ({ ...current, password: value }))
                        }
                        secureTextEntry
                        textContentType="password"
                        autoComplete="current-password"
                        returnKeyType="done"
                        onSubmitEditing={handleAuth}
                      />
                      <ActionButton
                        label="Iniciar sesión"
                        onPress={handleAuth}
                        isPending={isPending}
                        disabled={!apiConfiguration.apiOrigin}
                        reduceMotion={reduceMotion}
                      />
                      <View style={styles.adminNotice}>
                        <Text style={styles.adminNoticeTitle}>Altas controladas</Text>
                        <Text style={styles.helpText}>
                          Las cuentas son creadas por un administrador autorizado. Esta aplicación no
                          registra usuarios ni solicita secretos de arranque.
                        </Text>
                      </View>
                    </Card>
                  </View>
                </View>
              ) : (
                <>

                  <MotionPanel key={activeMode} reduceMotion={reduceMotion}>
                    {activeMode === 'overview' ? (
                      <OverviewView
                        me={me}
                        lots={lots}
                        selectedLot={selectedLot}
                        lotTrace={lotTrace}
                        pendingCount={pendingCount}
                        isTablet={isTablet}
                        isPending={isPending}
                        onSelectLot={handleSelectLot}
                        onNavigate={handleModeChange}
                      />
                    ) : null}

                    {activeMode === 'inspection' ? (
                      <View style={styles.modeStack}>
                        <ModeHeading
                          eyebrow="OPERACIÓN DE CAMPO"
                          title="Inspección de lote"
                          description="Secuencia controlada: lote, evidencia fotográfica, hallazgos manuales y revisión."
                        />

                      {!canWrite ? (
                        <ReadOnlyNotice />
                      ) : (
                        <WorkflowRail
                          activeIndex={stageIndex}
                          activeStage={inspectionStage}
                          isStageEnabled={isStageEnabled}
                          onChange={(stage) => {
                            if (!isPending) setInspectionStage(stage);
                          }}
                        />
                      )}

                      {!canWrite || inspectionStage === 'lot' ? (
                        <ActiveLotPicker
                          code="01 / LOTE"
                          title="Selecciona el lote de trabajo"
                          lots={lots}
                          selectedLotId={selectedLotId}
                          onSelect={handleSelectLot}
                          isTablet={isTablet}
                          emptyMessage="No hay lotes disponibles. Deben crearse desde el panel administrativo."
                        >
                          {canWrite && selectedLot ? (
                            <ActionButton
                              label="Continuar a captura"
                              onPress={() => setInspectionStage('photo')}
                              reduceMotion={reduceMotion}
                            />
                          ) : null}
                        </ActiveLotPicker>
                      ) : null}

                          {canWrite && inspectionStage === 'photo' ? (
                        <Card code="02 / EVIDENCIA" title="Captura y confirma la fotografía">
                          <SelectedLotStrip lot={selectedLot} />
                          {!cameraPermission ? (
                            <ActivityIndicator color={colors.coral} accessibilityLabel="Consultando permiso de cámara" />
                          ) : !hasCameraPermission ? (
                            <ActionButton
                              label="Permitir acceso a cámara"
                              onPress={() => void requestCameraPermission()}
                              reduceMotion={reduceMotion}
                            />
                          ) : (
                            <View style={styles.photoActionsRow}>
                              <ActionButton
                                label={capturedPhotoUri ? 'Tomar otra foto' : 'Abrir cámara'}
                                onPress={openCamera}
                                disabled={isPending}
                                variant="secondary"
                                reduceMotion={reduceMotion}
                              />
                              <ActionButton
                                label="Seleccionar de galería"
                                onPress={handleGalleryPhoto}
                                disabled={isPending}
                                variant="quiet"
                                reduceMotion={reduceMotion}
                              />
                            </View>
                          )}
                          {capturedPhotoUri ? (
                            <View style={styles.photoProof}>
                              <Image
                                source={{ uri: capturedPhotoUri }}
                                style={styles.previewImage}
                                accessibilityRole="image"
                                accessibilityLabel={`Fotografía capturada para el lote ${selectedLot?.batchCode ?? ''}`}
                              />
                              <WssvAnalysisPanel analysis={wssvAnalysis} />
                              <View style={styles.confirmationRow}>
                                <View style={styles.confirmationMark} />
                                <Text style={styles.confirmationText}>Captura local lista para confirmación</Text>
                              </View>
                              <ActionButton
                                label="Confirmar foto y continuar"
                                onPress={() => setInspectionStage('findings')}
                                disabled={wssvAnalysis.status === 'running'}
                                reduceMotion={reduceMotion}
                              />
                            </View>
                          ) : null}
                        </Card>
                      ) : null}

                      {canWrite && inspectionStage === 'findings' ? (
                        <Card code="03 / EVIDENCIA" title="Registra los hallazgos">
                          <SelectedLotStrip lot={selectedLot} />
                          <EvidenceNotice
                            inferenceReason={
                              inspectionForm.wssvProvenance === 'MODEL_UNVALIDATED'
                                ? inferenceAvailability.reason
                                : undefined
                            }
                            provenance={inspectionForm.wssvProvenance}
                          />
                          <DeclarationField
                            label="Medición manual de metabisulfito"
                            description="Se marca como no medido hasta que declares una medición y sus valores."
                            value={inspectionForm.metabisulfiteMeasured}
                            trueLabel="Medido"
                            falseLabel="No medido"
                            onValueChange={(value) =>
                              setInspectionForm((current) => ({
                                ...current,
                                metabisulfiteMeasured: value,
                                ...(value
                                  ? {}
                                  : {
                                      metabisulfiteEstimated: '',
                                      metabisulfiteMin: '',
                                      metabisulfiteMax: '',
                                    }),
                              }))
                            }
                          />
                          {inspectionForm.metabisulfiteMeasured ? (
                            <>
                              <FormField
                                label="Metabisulfito estimado (ppm)"
                                value={inspectionForm.metabisulfiteEstimated}
                                onChangeText={(value) =>
                                  setInspectionForm((current) => ({
                                    ...current,
                                    metabisulfiteEstimated: value,
                                  }))
                                }
                                keyboardType="numeric"
                                returnKeyType="next"
                              />
                              <View style={[styles.fieldGrid, isCompact ? styles.stackLayout : null]}>
                                <View style={styles.flexField}>
                                  <FormField
                                    label="Mínimo (ppm)"
                                    value={inspectionForm.metabisulfiteMin}
                                    onChangeText={(value) =>
                                      setInspectionForm((current) => ({
                                        ...current,
                                        metabisulfiteMin: value,
                                      }))
                                    }
                                    keyboardType="numeric"
                                  />
                                </View>
                                <View style={styles.flexField}>
                                  <FormField
                                    label="Máximo (ppm)"
                                    value={inspectionForm.metabisulfiteMax}
                                    onChangeText={(value) =>
                                      setInspectionForm((current) => ({
                                        ...current,
                                        metabisulfiteMax: value,
                                      }))
                                    }
                                    keyboardType="numeric"
                                  />
                                </View>
                              </View>
                            </>
                          ) : null}
                          {inspectionForm.wssvProvenance === 'MODEL_UNVALIDATED' &&
                          inspectionForm.wssvAssessed &&
                          inspectionForm.wssvDetected !== null ? (
                            <View style={styles.mlPanel}>
                              <View style={styles.mlPanelHeader}>
                                <Ionicons name="scan-outline" size={22} color={colors.coral} />
                                <View style={styles.mlPanelCopy}>
                                  <Text style={styles.mlPanelCode}>WSSV / RESULTADO APLICADO</Text>
                                  <Text style={styles.mlPanelTitle}>
                                    Evaluación automática completada
                                  </Text>
                                </View>
                                <StatusBadge
                                  label={
                                    inspectionForm.wssvDetected
                                      ? 'WSSV detectado'
                                      : 'WSSV no detectado'
                                  }
                                  tone={inspectionForm.wssvDetected ? 'red' : 'green'}
                                />
                              </View>
                              <InfoRow
                                label="Resultado"
                                value={
                                  inspectionForm.wssvDetected
                                    ? 'DETECTADO'
                                    : 'NO DETECTADO'
                                }
                              />
                              <InfoRow
                                label="Confianza"
                                value={
                                  inspectionForm.wssvConfidence
                                    ? formatPercentage(Number(inspectionForm.wssvConfidence))
                                    : 'No disponible'
                                }
                              />
                              <Text style={styles.mlPanelText}>
                                El resultado ya está incorporado al borrador. Puedes continuar
                                directamente a la revisión del registro.
                              </Text>
                              <ActionButton
                                label="Editar evaluación WSSV"
                                onPress={() =>
                                  setInspectionForm((current) => ({
                                    ...current,
                                    wssvProvenance: 'MANUAL',
                                    wssvModelVersion: null,
                                    wssvLesionCount: '',
                                  }))
                                }
                                variant="secondary"
                                compact
                                reduceMotion={reduceMotion}
                              />
                            </View>
                          ) : (
                            <>
                              <DeclarationField
                                label="Evaluación WSSV"
                                description="Se marca como no evaluado cuando el análisis automático no entrega un resultado."
                                value={inspectionForm.wssvAssessed}
                                trueLabel="Evaluado"
                                falseLabel="No evaluado"
                                onValueChange={(value) =>
                                  setInspectionForm((current) => ({
                                    ...current,
                                    wssvAssessed: value,
                                    wssvProvenance: 'MANUAL',
                                    wssvModelVersion: null,
                                    ...(value
                                      ? {}
                                      : {
                                          wssvDetected: null,
                                          wssvConfidence: '',
                                          wssvLesionCount: '',
                                        }),
                                  }))
                                }
                              />
                              {inspectionForm.wssvAssessed ? (
                                <>
                                  <DeclarationField
                                    label="Resultado visual WSSV"
                                    description="Registra la observación realizada durante la inspección."
                                    value={inspectionForm.wssvDetected}
                                    trueLabel="Detectado"
                                    falseLabel="No detectado"
                                    onValueChange={(value) =>
                                      setInspectionForm((current) => ({
                                        ...current,
                                        wssvDetected: value,
                                        wssvProvenance: 'MANUAL',
                                        wssvModelVersion: null,
                                      }))
                                    }
                                  />
                                  <View style={[styles.fieldGrid, isCompact ? styles.stackLayout : null]}>
                                    <View style={styles.flexField}>
                                      <FormField
                                        label="Confianza declarada (0–1)"
                                        value={inspectionForm.wssvConfidence}
                                        onChangeText={(value) =>
                                          setInspectionForm((current) => ({
                                            ...current,
                                            wssvConfidence: value,
                                            wssvProvenance: 'MANUAL',
                                            wssvModelVersion: null,
                                          }))
                                        }
                                        keyboardType="numeric"
                                      />
                                    </View>
                                    <View style={styles.flexField}>
                                      <FormField
                                        label="Lesiones observadas"
                                        value={inspectionForm.wssvLesionCount}
                                        onChangeText={(value) =>
                                          setInspectionForm((current) => ({
                                            ...current,
                                            wssvLesionCount: value,
                                            wssvProvenance: 'MANUAL',
                                            wssvModelVersion: null,
                                          }))
                                        }
                                        keyboardType="numeric"
                                      />
                                    </View>
                                  </View>
                                </>
                              ) : null}
                            </>
                          )}
                          <ActionButton
                            label="Revisar registro"
                            onPress={handleReviewInspection}
                            reduceMotion={reduceMotion}
                          />
                        </Card>
                      ) : null}

                      {canWrite && inspectionStage === 'review' ? (
                        <Card code="04 / REVISIÓN" title="Confirma antes de registrar">
                          <SelectedLotStrip lot={selectedLot} />
                          <ManifestTable
                            rows={[
                              [
                                'Fuente WSSV',
                                inspectionForm.wssvProvenance === 'MODEL_UNVALIDATED'
                                  ? 'ANÁLISIS VISUAL'
                                  : 'EVALUACIÓN MANUAL',
                              ],
                              ['Foto', capturedPhotoUri ? 'CAPTURADA' : 'FALTANTE'],
                              [
                                'Metabisulfito',
                                inspectionForm.metabisulfiteMeasured === null
                                  ? 'SIN DECLARAR'
                                  : inspectionForm.metabisulfiteMeasured
                                    ? `${inspectionForm.metabisulfiteEstimated} ppm`
                                    : 'NO MEDIDO',
                              ],
                              [
                                'Intervalo declarado',
                                inspectionForm.metabisulfiteMeasured === null
                                  ? 'SIN DECLARAR'
                                  : inspectionForm.metabisulfiteMeasured
                                    ? `${inspectionForm.metabisulfiteMin}–${inspectionForm.metabisulfiteMax} ppm`
                                    : 'NO MEDIDO',
                              ],
                              [
                                inspectionForm.wssvProvenance === 'MODEL_UNVALIDATED'
                                  ? 'Cribado WSSV'
                                  : 'WSSV observado',
                                inspectionForm.wssvAssessed === null
                                  ? 'SIN DECLARAR'
                                  : !inspectionForm.wssvAssessed
                                    ? 'NO EVALUADO'
                                    : inspectionForm.wssvDetected === null
                                      ? 'SIN DECLARAR'
                                      : inspectionForm.wssvDetected
                                        ? 'SÍ'
                                        : 'NO',
                              ],
                              [
                                inspectionForm.wssvProvenance === 'MODEL_UNVALIDATED'
                                  ? 'Lesiones (si se registraron)'
                                  : 'Lesiones',
                                inspectionForm.wssvAssessed === null
                                  ? 'SIN DECLARAR'
                                  : inspectionForm.wssvAssessed
                                    ? inspectionForm.wssvLesionCount || 'NO REGISTRADAS'
                                    : 'NO EVALUADAS',
                              ],
                            ]}
                          />
                          <Text style={styles.helpText}>
                            Al registrar, el servidor recalculará el semáforo. Si no hay conexión, se
                            conservará el mismo identificador de solicitud para los reintentos.
                          </Text>
                          <ActionButton
                            label="Registrar inspección"
                            pendingLabel="Registrando inspección…"
                            onPress={handleSubmitInspection}
                            isPending={isPending}
                            reduceMotion={reduceMotion}
                          />
                          <ActionButton
                            label="Volver a hallazgos"
                            onPress={() => setInspectionStage('findings')}
                            variant="secondary"
                            reduceMotion={reduceMotion}
                          />
                        </Card>
                      ) : null}

                      {lastInspection ? (
                        <MotionPanel key={lastInspection.id} reduceMotion={reduceMotion}>
                          <InspectionResult inspection={lastInspection} />
                        </MotionPanel>
                      ) : null}
                    </View>
                  ) : null}

                  {activeMode === 'health' ? (
                    <View style={styles.modeStack}>
                      <ModeHeading
                        eyebrow="TRAZABILIDAD HUMANA"
                        title="Registro sanitario"
                        description="Vincula las condiciones del operario con el lote activo."
                      />
                      <ActiveLotPicker
                        code="SAN / LOTE"
                        title="Lote vinculado al control"
                        lots={lots}
                        selectedLotId={selectedLotId}
                        onSelect={handleSelectLot}
                        isTablet={isTablet}
                        emptyMessage="No hay lotes disponibles para vincular al control sanitario."
                      />
                      {!canWrite ? (
                        <ReadOnlyNotice />
                      ) : (
                        <Card code="SAN / 01" title="Condición del operario">
                          <SelectedLotStrip lot={selectedLot} />
                          <WorkerSelector
                            users={availableWorkers}
                            loading={usersLoading}
                            selectedId={healthRecordForm.workerId}
                            onSelect={(workerId) =>
                              setHealthRecordForm((current) => ({ ...current, workerId }))
                            }
                          />
                          {usersNotice ? (
                            <View style={styles.inlineNotice}>
                              <Text style={styles.helpText}>{usersNotice}</Text>
                              <ActionButton
                                label="Reintentar directorio"
                                onPress={() => {
                                  if (me && token) void loadAuthorizedUsers(me, token);
                                }}
                                variant="secondary"
                                compact
                                reduceMotion={reduceMotion}
                              />
                            </View>
                          ) : null}
                          <FormField
                            label="Temperatura (°C, opcional)"
                            value={healthRecordForm.temperature}
                            onChangeText={(value) =>
                              setHealthRecordForm((current) => ({
                                ...current,
                                temperature: value,
                              }))
                            }
                            keyboardType="numeric"
                          />
                          <SwitchField
                            label="Presenta síntomas"
                            value={healthRecordForm.hasSymptoms}
                            onValueChange={(value) =>
                              setHealthRecordForm((current) => ({
                                ...current,
                                hasSymptoms: value,
                                symptoms: value ? current.symptoms : '',
                                isFitForWork: value ? false : current.isFitForWork,
                              }))
                            }
                          />
                          {healthRecordForm.hasSymptoms ? (
                            <FormField
                              label="Descripción de síntomas"
                              value={healthRecordForm.symptoms}
                              onChangeText={(value) =>
                                setHealthRecordForm((current) => ({
                                  ...current,
                                  symptoms: value,
                                }))
                              }
                              multiline
                            />
                          ) : null}
                          <SwitchField
                            label="Presenta heridas en manos"
                            value={healthRecordForm.hasHandWounds}
                            onValueChange={(value) =>
                              setHealthRecordForm((current) => ({
                                ...current,
                                hasHandWounds: value,
                                handWoundsDesc: value ? current.handWoundsDesc : '',
                                isFitForWork: value ? false : current.isFitForWork,
                              }))
                            }
                          />
                          {healthRecordForm.hasHandWounds ? (
                            <FormField
                              label="Descripción de heridas"
                              value={healthRecordForm.handWoundsDesc}
                              onChangeText={(value) =>
                                setHealthRecordForm((current) => ({
                                  ...current,
                                  handWoundsDesc: value,
                                }))
                              }
                              multiline
                            />
                          ) : null}
                          <DeclarationField
                            label="Aptitud para el trabajo"
                            description="Declara la aptitud de forma explícita. Con síntomas o heridas solo puede registrarse como no apto."
                            value={healthRecordForm.isFitForWork}
                            trueLabel="Apto"
                            falseLabel="No apto"
                            trueDisabled={healthRecordForm.hasSymptoms || healthRecordForm.hasHandWounds}
                            onValueChange={(value) =>
                              setHealthRecordForm((current) => ({
                                ...current,
                                isFitForWork: value,
                              }))
                            }
                          />
                          <ActionButton
                            label="Guardar registro sanitario"
                            onPress={handleCreateHealthRecord}
                            isPending={isPending}
                            reduceMotion={reduceMotion}
                          />
                        </Card>
                      )}
                    </View>
                  ) : null}

                  {activeMode === 'evidence' ? (
                    <View style={styles.modeStack}>
                      <ModeHeading
                        eyebrow="EXPEDIENTE DEL LOTE"
                        title="Expediente verificable"
                        description="Consulta criterios, resultados y comprobantes sin confundir observación manual con validación."
                      />
                      <ActiveLotPicker
                        code="LOTE / TRAZA"
                        title="Selecciona el expediente"
                        lots={lots}
                        selectedLotId={selectedLotId}
                        onSelect={handleSelectLot}
                        isTablet={isTablet}
                        emptyMessage="No hay lotes disponibles para consulta."
                      />
                      {lastInspection ? <InspectionResult inspection={lastInspection} /> : null}

                      {traceLoading ? (
                        <Card code="TRAZA" title="Cargando expediente">
                          <ActivityIndicator color={colors.coral} accessibilityLabel="Cargando trazabilidad del lote" />
                        </Card>
                      ) : null}

                      {!traceLoading && traceError ? (
                        <Card code="TRAZA / ERROR" title="No se pudo cargar el expediente">
                          <Text style={styles.bodyText} selectable>{traceError}</Text>
                          <ActionButton
                            label="Reintentar trazabilidad"
                            onPress={() => void loadLotTrace(selectedLotId)}
                            disabled={!selectedLotId}
                            variant="secondary"
                            reduceMotion={reduceMotion}
                          />
                        </Card>
                      ) : null}

                      {!traceLoading && lotTrace ? (
                        <LotTraceView
                          trace={lotTrace}
                          structuredEvidenceNotice={structuredEvidenceNotice}
                          isTablet={isTablet}
                          canWrite={canWrite}
                          isPending={isPending}
                          simulatingLabId={simulatingLabId}
                          reduceMotion={reduceMotion}
                          reportAction={reportAction}
                          onSimulateLaboratory={handleSimulateLaboratory}
                          onOpenPublicReport={handleOpenPublicReport}
                          onOpenReportPdf={handleOpenReportPdf}
                          onOpenExplorer={handleOpenExplorer}
                          onRetryAnchor={handleRetryAnchor}
                        />
                      ) : null}

                      <Card code="REPORTE" title="Snapshot verificable">
                        <SelectedLotStrip lot={selectedLot} />
                        {canWrite ? (
                          <ActionButton
                            label="Generar reporte del lote"
                            onPress={handleGenerateReport}
                            isPending={isPending}
                            disabled={!selectedLot || !selectedLotHasInspection}
                            reduceMotion={reduceMotion}
                          />
                        ) : (
                          <Text style={styles.helpText}>
                            Tu rol permite consultar evidencia, pero no generar nuevos reportes.
                          </Text>
                        )}
                        {canWrite && selectedLot && !selectedLotHasInspection ? (
                          <View style={styles.inlineWarning}>
                            <Text style={styles.warningText} selectable>
                              Generación deshabilitada: este lote todavía no tiene inspecciones.
                            </Text>
                          </View>
                        ) : null}
                      </Card>

                      {lastReport ? (
                        <MotionPanel key={lastReport.id} reduceMotion={reduceMotion}>
                          <Card code="EMITIDO" title="Reporte creado">
                            <InfoRow label="ID del reporte" value={lastReport.id} selectable />
                            <InfoRow label="Hash del snapshot" value={lastReport.hash} selectable mono />
                            <InfoRow
                              label="URL pública"
                              value={lastReport.publicReportUrl ?? 'No disponible'}
                              selectable
                            />
                            <View style={styles.reportActionRow}>
                              <View style={styles.reportActionButton}>
                                <ActionButton
                                  label="Abrir reporte público"
                                  onPress={() => handleOpenPublicReport(lastReport.id, lastReport.qrData)}
                                  isPending={reportAction?.id === lastReport.id && reportAction.kind === 'public'}
                                  disabled={!publicReportUrlFromQrData(lastReport.qrData)}
                                  variant="secondary"
                                  compact
                                  reduceMotion={reduceMotion}
                                />
                              </View>
                              <View style={styles.reportActionButton}>
                                <ActionButton
                                  label="Abrir PDF"
                                  onPress={() => handleOpenReportPdf(lastReport.id)}
                                  isPending={reportAction?.id === lastReport.id && reportAction.kind === 'pdf'}
                                  variant="secondary"
                                  compact
                                  reduceMotion={reduceMotion}
                                />
                              </View>
                            </View>
                            {lastReport.qrImageUrl ? (
                              <View style={styles.qrFrame}>
                                <Image
                                  source={{ uri: lastReport.qrImageUrl }}
                                  style={styles.qrImage}
                                  accessibilityRole="image"
                                  accessibilityLabel="Código QR del reporte público"
                                />
                                <Text style={styles.qrCaption}>Enlace público del snapshot</Text>
                              </View>
                            ) : null}
                          </Card>
                        </MotionPanel>
                      ) : null}

                      {lastAnchor ? (
                        <MotionPanel key={lastAnchor.id} reduceMotion={reduceMotion}>
                          <Card code="ANCLAJE" title="Registro de integridad">
                            <InfoRow label="ID" value={lastAnchor.id} selectable />
                            <InfoRow label="Método configurado" value={lastAnchor.method} />
                            <InfoRow
                              label={lastAnchor.method === 'POLYGON' ? 'Hash de transacción' : 'Firma'}
                              value={lastAnchor.method === 'POLYGON' ? lastAnchor.txHash ?? 'No disponible' : lastAnchor.signature ?? 'No disponible'}
                              selectable
                              mono
                            />
                            {lastAnchor.txUrl ? (
                              <>
                                <InfoRow label="Explorador" value={lastAnchor.txUrl} selectable />
                                <ActionButton
                                  label="Abrir explorador"
                                  onPress={() => handleOpenExplorer(lastReport?.id ?? lastAnchor.id, lastAnchor.txUrl)}
                                  isPending={reportAction?.kind === 'explorer'}
                                  variant="secondary"
                                  compact
                                  reduceMotion={reduceMotion}
                                />
                              </>
                            ) : null}
                          </Card>
                        </MotionPanel>
                      ) : null}
                    </View>
                  ) : null}

                  {activeMode === 'profile' ? (
                    <ProfileView
                      me={me}
                      pendingCount={pendingCount}
                      onSync={handleSyncPending}
                      onLogout={handleLogout}
                      isPending={isPending}
                      canWrite={canWrite}
                      marketRules={marketRules}
                      isTablet={isTablet}
                      reduceMotion={reduceMotion}
                    />
                  ) : null}
                </MotionPanel>
              </>
            )}

            <View style={styles.footer}>
              <Text style={styles.footerMark}>Pristino / Instrumento de campo</Text>
              <Text style={styles.footerText}>Registro y trazabilidad de cada inspección.</Text>
            </View>
          </View>
        </ScrollView>
        {token && me ? (
          <ModeNavigation
            activeMode={activeMode}
            onChange={handleModeChange}
            reduceMotion={reduceMotion}
            bottomInset={insets.bottom}
          />
        ) : null}
        {token && me && !assistantVisible ? (
          <AssistantLauncher
            colors={colors}
            bottomInset={insets.bottom}
            onPress={() => setAssistantVisible(true)}
          />
        ) : null}
        {toast ? (
          <Toast
            key={toast.id}
            message={toast.message}
            tone={toast.tone}
            reduceMotion={reduceMotion}
            bottomOffset={token && me ? 76 + insets.bottom : 16 + insets.bottom}
            onDismiss={() => setToast(null)}
          />
        ) : null}
      </View>
    </KeyboardAvoidingView>
      <CameraCaptureModal
        visible={showCamera}
        cameraRef={cameraRef}
        reviewPhoto={cameraReviewPhoto}
        isPending={isPending}
        reduceMotion={reduceMotion}
        liveResult={liveResult}
        onClose={closeCamera}
        onCapture={handleCapturePhoto}
        onRetake={() => { setCameraReviewPhoto(null); setLiveResult(null); }}
        onConfirm={handleConfirmCapturedPhoto}
        onLiveFrame={handleLiveFrame}
      />
      {me ? (
        <PristinoAssistant
          visible={assistantVisible}
          colors={colors}
          context={{
            userName: me.name,
            canWrite,
            activeMode,
            selectedLot,
            lots,
            trace: lotTrace?.id === selectedLotId ? lotTrace : null,
            traceLoading,
            traceError,
            workers: availableWorkers,
            pendingCount,
            hasCapturedPhoto: Boolean(capturedPhotoUri),
            apiUrl,
            token,
          }}
          onClose={() => setAssistantVisible(false)}
          onAction={handleAssistantAction}
        />
      ) : null}
  </View>
  );
}

function AppHeader({ pendingCount }: { pendingCount: number }) {
  const { colors, mode, styles, toggleTheme } = useTheme();
  const themeLabel = mode === 'light' ? 'Tema oscuro' : 'Tema claro';
  const themeIcon: IoniconName = mode === 'light' ? 'moon-outline' : 'sunny-outline';

  return (
    <View style={styles.header}>
      <View style={styles.headerTop}>
        <View style={styles.seal} accessible accessibilityLabel="Pristino, control de inspección">
          <Image
            source={require('./assets/icon-pristino.png')}
            style={styles.sealLogo}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        </View>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>Pristino</Text>
          <Text style={styles.subtitle}>Trazabilidad sanitaria y operación de campo</Text>
        </View>
        {pendingCount > 0 ? (
          <View style={styles.queueBadge}>
            <Text style={styles.queueBadgeText}>{pendingCount}</Text>
          </View>
        ) : null}
        <Pressable
          style={({ pressed }) => [
            styles.themeToggle,
            pressed ? styles.themeTogglePressed : null,
          ]}
          onPress={toggleTheme}
          accessibilityRole="switch"
          accessibilityLabel={themeLabel}
          accessibilityState={{ checked: mode === 'dark' }}
        >
          <Ionicons name={themeIcon} size={21} color={colors.salt} />
        </Pressable>
      </View>
    </View>
  );
}

function ProfileView({
  me,
  pendingCount,
  onSync,
  onLogout,
  isPending,
  canWrite,
  marketRules,
  isTablet,
  reduceMotion,
}: {
  me: User;
  pendingCount: number;
  onSync: () => void;
  onLogout: () => void;
  isPending: boolean;
  canWrite: boolean;
  marketRules: MarketRule[];
  isTablet: boolean;
  reduceMotion: boolean;
}) {
  const { styles } = useTheme();
  return (
    <View style={styles.modeStack}>
      <ModeHeading
        eyebrow="PERFIL"
        title={me.name}
        description="Información de la sesión activa y sincronización de datos."
      />
      <Card code="SESIÓN" title="Detalles de la cuenta">
        <View style={styles.sessionIdentity}>
          <Text style={styles.sessionCompany}>{me.company?.name ?? 'Sin empresa asignada'}</Text>
          <Text style={styles.sessionEmail} selectable>{me.email}</Text>
        </View>
        <InfoRow label="Rol" value={formatRole(me.role)} />
      </Card>
      <Card code="SINCRONIZACIÓN" title="Cola local">
        <View style={styles.syncContent}>
          <Text style={styles.syncCount}>
            {pendingCount === 0
              ? 'No hay inspecciones pendientes de sincronizar.'
              : pendingCount === 1
                ? '1 inspección pendiente de sincronizar.'
                : `${pendingCount} inspecciones pendientes de sincronizar.`}
          </Text>
          {canWrite ? (
            <ActionButton
              label={pendingCount > 0 ? `Sincronizar (${pendingCount})` : 'Sincronizar'}
              onPress={onSync}
              isPending={isPending}
              disabled={pendingCount === 0}
              variant="secondary"
              compact
              reduceMotion={reduceMotion}
            />
          ) : (
            <Text style={styles.helpText}>El rol {formatRole(me.role)} no puede sincronizar registros de escritura.</Text>
          )}
        </View>
      </Card>
      <MarketRulesPanel rules={marketRules} isTablet={isTablet} />
      <ActionButton
        label="Cerrar sesión"
        onPress={onLogout}
        disabled={isPending}
        variant="quiet"
        reduceMotion={reduceMotion}
      />
    </View>
  );
}

const modeIcons: Record<AuthenticatedMode, { active: IoniconName; inactive: IoniconName }> = {
  overview: { active: 'grid', inactive: 'grid-outline' },
  inspection: { active: 'clipboard', inactive: 'clipboard-outline' },
  health: { active: 'shield-checkmark', inactive: 'shield-checkmark-outline' },
  evidence: { active: 'documents', inactive: 'documents-outline' },
  profile: { active: 'person', inactive: 'person-outline' },
};

function ModeNavigation({
  activeMode,
  onChange,
  reduceMotion,
  bottomInset,
}: {
  activeMode: AuthenticatedMode;
  onChange: (mode: AuthenticatedMode) => void;
  reduceMotion: boolean;
  bottomInset: number;
}) {
  const { colors, styles } = useTheme();
  const modes: Array<{ id: AuthenticatedMode; label: string }> = [
    { id: 'overview', label: 'Resumen' },
    { id: 'inspection', label: 'Inspección' },
    { id: 'health', label: 'Sanidad' },
    { id: 'evidence', label: 'Expediente' },
    { id: 'profile', label: 'Perfil' },
  ];

  return (
    <View
      style={[styles.modeNavigation, { paddingBottom: Math.max(bottomInset, 6) }]}
      accessibilityRole="tablist"
    >
      {modes.map((mode) => {
        const active = activeMode === mode.id;
        return (
          <ScalePressable
            key={mode.id}
            style={[styles.modeButton, active ? styles.modeButtonActive : null]}
            onPress={() => onChange(mode.id)}
            reduceMotion={reduceMotion}
            accessibilityRole="tab"
            accessibilityLabel={mode.label}
            accessibilityState={{ selected: active }}
          >
            <View style={[styles.modeIconShell, active ? styles.modeIconShellActive : null]}>
              <Ionicons
                name={active ? modeIcons[mode.id].active : modeIcons[mode.id].inactive}
                size={21}
                color={active ? colors.coral : colors.kelpDeep}
              />
            </View>
            <Text
              style={[styles.modeLabel, active ? styles.modeLabelActive : null]}
              numberOfLines={1}
            >
              {mode.label}
            </Text>
          </ScalePressable>
        );
      })}
    </View>
  );
}

function WorkflowRail({
  activeIndex,
  activeStage,
  isStageEnabled,
  onChange,
}: {
  activeIndex: number;
  activeStage: InspectionStage;
  isStageEnabled: (stage: InspectionStage) => boolean;
  onChange: (stage: InspectionStage) => void;
}) {
  const { styles } = useTheme();
  return (
    <View style={styles.workflowRail} accessibilityLabel={`Paso ${activeIndex + 1} de 4`}>
      {inspectionStages.map((stage, index) => {
        const enabled = isStageEnabled(stage.id);
        const active = stage.id === activeStage;
        return (
          <Pressable
            key={stage.id}
            style={({ pressed }) => [
              styles.workflowStep,
              active ? styles.workflowStepActive : null,
              !enabled ? styles.workflowStepDisabled : null,
              pressed && enabled ? styles.pressedOpacity : null,
            ]}
            onPress={() => onChange(stage.id)}
            disabled={!enabled}
            accessibilityRole="button"
            accessibilityLabel={`Paso ${index + 1}: ${stage.label}`}
            accessibilityState={{ selected: active, disabled: !enabled }}
          >
            <Text style={[styles.workflowNumber, active ? styles.workflowNumberActive : null]}>
              {stage.short}
            </Text>
            <Text style={[styles.workflowLabel, active ? styles.workflowLabelActive : null]}>
              {stage.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ModeHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  const { styles } = useTheme();
  return (
    <View style={styles.modeHeading}>
      <Text style={styles.kicker}>{eyebrow}</Text>
      <Text style={styles.modeTitle} accessibilityRole="header">{title}</Text>
      <Text style={styles.modeDescription}>{description}</Text>
    </View>
  );
}

function OverviewView({
  me,
  lots,
  selectedLot,
  lotTrace,
  pendingCount,
  isTablet,
  isPending,
  onSelectLot,
  onNavigate,
}: {
  me: User;
  lots: Lot[];
  selectedLot: Lot | null;
  lotTrace: LotTrace | null;
  pendingCount: number;
  isTablet: boolean;
  isPending: boolean;
  onSelectLot: (lotId: string) => void;
  onNavigate: (mode: AuthenticatedMode) => void;
}) {
  const { styles } = useTheme();
  const totals = lots.reduce(
    (current, lot) => ({
      inspections: current.inspections + (lot._count?.inspections ?? 0),
      reports: current.reports + (lot._count?.reports ?? 0),
      photos: current.photos + (lot._count?.photos ?? 0),
    }),
    { inspections: 0, reports: 0, photos: 0 },
  );
  const activeRedAlerts =
    lotTrace && lotTrace.id === selectedLot?.id
      ? lotTrace.lotMarketStatuses.filter((status) => status.trafficLight === 'RED').length
      : 0;

  return (
    <View style={styles.modeStack}>
      <View style={[styles.overviewHero, isTablet ? styles.overviewHeroTablet : null]}>
        <View style={styles.overviewHeroCopy}>
          <Text style={styles.kicker}>MANIFIESTO OPERATIVO / SESIÓN ACTIVA</Text>
          <Text style={styles.overviewTitle} accessibilityRole="header">
            Control de embarque, {me.name.split(' ')[0]}.
          </Text>
          <Text style={styles.modeDescription} selectable>
            Lectura consolidada de custodia, inspecciones y documentos para
            {me.company?.name ? ` ${me.company.name}` : ' el ámbito multiempresa autorizado'}.
          </Text>
        </View>
        <View style={styles.custodyStamp}>
          <Text style={styles.cardCode}>ÁMBITO DE CUSTODIA</Text>
          <Text style={styles.custodyCompany} selectable>
            {me.company?.name ?? 'Acceso multiempresa'}
          </Text>
          {me.company?.taxId ? (
            <Text style={styles.custodyMeta} selectable>RUC {me.company.taxId}</Text>
          ) : null}
          <StatusBadge
            label={`${formatRole(me.role)} / ${me.isActive ? 'Activo' : 'Inactivo'}`}
            tone={me.isActive ? 'green' : 'red'}
          />
        </View>
      </View>

      <View style={[styles.metricGrid, isTablet ? styles.metricGridTablet : null]} accessibilityLabel="Resumen de registros">
        <MetricCard icon="cube-outline" label="Lotes totales" value={lots.length} isTablet={isTablet} />
        <MetricCard icon="clipboard-outline" label="Inspecciones" value={totals.inspections} isTablet={isTablet} />
        <MetricCard icon="document-text-outline" label="Reportes" value={totals.reports} isTablet={isTablet} />
        <MetricCard icon="camera-outline" label="Fotografías" value={totals.photos} isTablet={isTablet} />
        <MetricCard
          icon="warning-outline"
          label="Alertas rojas / lote activo"
          value={activeRedAlerts}
          isTablet={isTablet}
          tone={activeRedAlerts > 0 ? 'red' : 'neutral'}
        />
        <MetricCard
          icon="cloud-upload-outline"
          label="Cola local"
          value={pendingCount}
          isTablet={isTablet}
          tone={pendingCount > 0 ? 'yellow' : 'neutral'}
        />
      </View>

      <Card code="LOTE ACTIVO" title={selectedLot?.batchCode ?? 'Sin selección'}>
        {selectedLot ? (
          <View style={[styles.activeLotSummary, isTablet ? styles.activeLotSummaryTablet : null]}>
            <View style={styles.activeLotPrimary}>
              <Text style={styles.activeLotCompany} selectable>{selectedLot.company.name}</Text>
              <Text style={styles.activeLotSpecies} selectable>{formatSpecies(selectedLot.species)}</Text>
              <StatusBadge label={formatLotStatus(selectedLot.status)} tone={lotStatusTone(selectedLot.status)} />
            </View>
            <View style={styles.activeLotFacts}>
              <InfoRow label="Peso" value={`${selectedLot.weightKg.toLocaleString('es-EC')} kg`} />
              <InfoRow label="Origen" value={selectedLot.originFarm ?? 'No registrado'} />
              <InfoRow label="Destino" value={selectedLot.destinationPort ?? 'No asignado'} />
            </View>
          </View>
        ) : (
          <Text style={styles.emptyText}>Selecciona un lote reciente para fijar el contexto operativo.</Text>
        )}
      </Card>

      <ActiveLotPicker
        code="ACTIVIDAD RECIENTE"
        title="Lotes recientes"
        lots={lots}
        selectedLotId={selectedLot?.id ?? ''}
        onSelect={onSelectLot}
        isTablet={isTablet}
        limit={3}
        emptyMessage="No hay lotes visibles en este ámbito."
      />

      <Card code="ATAJOS" title="Continuar operación">
        <View style={[styles.quickActionGrid, isTablet ? styles.quickActionGridTablet : null]}>
          <QuickAction
            icon="scan-outline"
            code="02"
            title="Inspección"
            description="Captura foto y hallazgos manuales."
            onPress={() => onNavigate('inspection')}
            disabled={isPending}
          />
          <QuickAction
            icon="medkit-outline"
            code="03"
            title="Sanidad"
            description="Vincula la aptitud del operario."
            onPress={() => onNavigate('health')}
            disabled={isPending}
          />
          <QuickAction
            icon="documents-outline"
            code="04"
            title="Expediente"
            description="Revisa evidencia, reportes y anclajes."
            onPress={() => onNavigate('evidence')}
            disabled={isPending}
          />
        </View>
      </Card>
    </View>
  );
}

function MetricCard({
  icon,
  label,
  value,
  isTablet,
  tone = 'neutral',
}: {
  icon: IoniconName;
  label: string;
  value: number;
  isTablet: boolean;
  tone?: StatusTone;
}) {
  const { colors, styles } = useTheme();
  const toneColor = statusToneColor(colors, tone);
  return (
    <View style={[styles.metricCard, isTablet ? styles.metricCardTablet : null]}>
      <View style={styles.metricHeader}>
        <View style={styles.metricIcon}>
          <Ionicons name={icon} size={18} color={toneColor} />
        </View>
        <View style={[styles.metricMarker, { backgroundColor: toneColor }]} />
      </View>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue} selectable>{value.toLocaleString('es-EC')}</Text>
    </View>
  );
}

function QuickAction({
  icon,
  code,
  title,
  description,
  onPress,
  disabled,
}: {
  icon: IoniconName;
  code: string;
  title: string;
  description: string;
  onPress: () => void;
  disabled: boolean;
}) {
  const { colors, styles } = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [
        styles.quickAction,
        pressed ? styles.lotCardPressed : null,
        disabled ? styles.buttonDisabled : null,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`Abrir ${title}`}
      accessibilityState={{ disabled }}
    >
      <View style={styles.quickActionHeader}>
        <View style={styles.quickActionIcon}>
          <Ionicons name={icon} size={20} color={colors.coral} />
        </View>
        <Text style={styles.quickActionCode}>{code}</Text>
      </View>
      <Text style={styles.quickActionTitle}>{title}</Text>
      <Text style={styles.quickActionDescription}>{description}</Text>
      <View style={styles.quickActionLinkRow}>
        <Text style={styles.quickActionLink}>Abrir sección</Text>
        <Ionicons name="arrow-forward" size={15} color={colors.coral} />
      </View>
    </Pressable>
  );
}

function ActiveLotPicker({
  code,
  title,
  lots,
  selectedLotId,
  onSelect,
  isTablet,
  emptyMessage,
  limit,
  children,
}: {
  code: string;
  title: string;
  lots: Lot[];
  selectedLotId: string;
  onSelect: (lotId: string) => void;
  isTablet: boolean;
  emptyMessage: string;
  limit?: number;
  children?: React.ReactNode;
}) {
  const { styles } = useTheme();
  const selectedLot = lots.find((lot) => lot.id === selectedLotId) ?? null;
  const visibleLots = typeof limit === 'number' ? lots.slice(0, limit) : lots;

  return (
    <Card code={code} title={title}>
      <SelectedLotStrip lot={selectedLot} />
      {visibleLots.length === 0 ? (
        <Text style={styles.emptyText}>{emptyMessage}</Text>
      ) : (
        <View style={[styles.lotPickerGrid, isTablet ? styles.lotPickerGridTablet : null]} accessibilityRole="radiogroup">
          {visibleLots.map((lot) => (
            <View key={lot.id} style={isTablet ? styles.lotPickerItemTablet : styles.lotPickerItem}>
              <LotCard
                lot={lot}
                selected={selectedLotId === lot.id}
                onPress={() => onSelect(lot.id)}
              />
            </View>
          ))}
        </View>
      )}
      {children}
    </Card>
  );
}

function MarketRulesPanel({ rules, isTablet }: { rules: MarketRule[]; isTablet: boolean }) {
  const { styles } = useTheme();
  return (
    <Card code="MERCADOS" title="Criterios y procedencia regulatoria">
      {rules.length === 0 ? (
        <Text style={styles.emptyText}>No hay reglas de mercado disponibles.</Text>
      ) : (
        <View style={[styles.marketGrid, isTablet ? styles.marketGridTablet : null]}>
          {rules.map((rule) => (
            <View key={rule.id} style={[styles.marketRuleCard, isTablet ? styles.marketRuleCardTablet : null]}>
              <View style={styles.marketRuleHeading}>
                <View style={styles.marketCopy}>
                  <Text style={styles.marketLabel} selectable>{formatMarket(rule.market)}</Text>
                  <Text style={styles.marketName} selectable>{rule.name}</Text>
                </View>
                <StatusBadge
                  label={formatApprovalStatus(rule.approvalStatus)}
                  tone={rule.approvalStatus === 'APPROVED' ? 'green' : 'yellow'}
                />
              </View>
              <View style={styles.badgeRow}>
                <StatusBadge label={rule.isActive ? 'Activa' : 'Inactiva'} tone={rule.isActive ? 'green' : 'neutral'} />
                <StatusBadge label={rule.wssvRequired ? 'WSSV requerido' : 'WSSV no requerido'} tone="neutral" />
              </View>
              <InfoRow label="Máximo metabisulfito" value={rule.maxMetabisulfitePpm === null ? 'No definido' : `${rule.maxMetabisulfitePpm} ppm`} />
              <InfoRow label="Tolerancia WSSV" value={formatWssvTolerance(rule.wssvTolerance)} />
              <InfoRow label="Versión regulatoria" value={formatRegulatoryVersion(rule.regulatoryVersion)} mono />
              <InfoRow label="Vigencia" value={formatDateOnly(rule.effectiveAt)} />
              <InfoRow label="Fuente" value={rule.sourceUrl ?? 'Fuente oficial no registrada'} />
              {rule.notes ? <Text style={styles.marketNotes} selectable>{rule.notes}</Text> : null}
            </View>
          ))}
        </View>
      )}
      <Text style={styles.helpText}>
        Una regla no aprobada, sin fuente o con versión predeterminada no constituye verificación regulatoria.
      </Text>
    </Card>
  );
}

function StatusBadge({ label, tone = 'neutral' }: { label: string; tone?: StatusTone }) {
  const { colors, styles } = useTheme();
  const color = statusToneColor(colors, tone);
  return (
    <View style={[styles.statusBadge, { borderColor: color, backgroundColor: `${color}18` }]}>
      <View style={[styles.statusDot, { backgroundColor: color }]} />
      <Text style={[styles.statusBadgeText, { color }]} selectable>{label}</Text>
    </View>
  );
}

function FactTile({ label, value, isTablet }: { label: string; value: string; isTablet: boolean }) {
  const { styles } = useTheme();
  return (
    <View style={[styles.factTile, isTablet ? styles.factTileTablet : null]}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.factValue} selectable>{value}</Text>
    </View>
  );
}

function Card({
  code,
  title,
  children,
  compact = false,
}: {
  code: string;
  title: string;
  children: React.ReactNode;
  compact?: boolean;
}) {
  const { styles } = useTheme();
  return (
    <View style={[styles.card, compact ? styles.cardCompact : null]}>
      <View style={styles.cardHeading}>
        <Text style={styles.cardCode}>{code}</Text>
        <View style={styles.cardHeadingRule} />
        <Text style={styles.cardTitle} accessibilityRole="header">{title}</Text>
      </View>
      <View style={styles.cardBody}>{children}</View>
    </View>
  );
}

function FormField({
  label,
  value,
  onChangeText,
  secureTextEntry,
  autoCapitalize,
  keyboardType,
  textContentType,
  autoComplete,
  returnKeyType,
  onSubmitEditing,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  keyboardType?: 'default' | 'numeric' | 'email-address' | 'url';
  textContentType?: 'emailAddress' | 'password';
  autoComplete?: 'email' | 'current-password' | 'url';
  returnKeyType?: 'done' | 'next';
  onSubmitEditing?: () => void;
  multiline?: boolean;
}) {
  const { colors, styles } = useTheme();
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={[styles.input, multiline ? styles.inputMultiline : null]}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        keyboardType={keyboardType}
        textContentType={textContentType}
        autoComplete={autoComplete}
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        accessibilityLabel={label}
        placeholderTextColor={colors.kelp}
      />
    </View>
  );
}

function SwitchField({
  label,
  description,
  value,
  onValueChange,
}: {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  const { colors, styles } = useTheme();
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchCopy}>
        <Text style={styles.switchLabel}>{label}</Text>
        {description ? <Text style={styles.switchDescription}>{description}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: colors.lineStrong, true: colors.coral }}
        thumbColor={value ? colors.ink : colors.saltMuted}
        ios_backgroundColor={colors.lineStrong}
        accessibilityLabel={label}
        accessibilityState={{ checked: value }}
      />
    </View>
  );
}

function WorkerSelector({
  users,
  loading,
  selectedId,
  onSelect,
}: {
  users: User[];
  loading: boolean;
  selectedId: string;
  onSelect: (userId: string) => void;
}) {
  const { colors, styles } = useTheme();
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>Operario autorizado</Text>
      {loading ? (
        <ActivityIndicator color={colors.coral} accessibilityLabel="Cargando operarios autorizados" />
      ) : users.length === 0 ? (
        <Text style={styles.emptyText}>
          No hay usuarios activos disponibles en la empresa del lote.
        </Text>
      ) : (
        <View style={styles.workerOptions} accessibilityRole="radiogroup">
          {users.map((user) => {
            const selected = selectedId === user.id;
            return (
              <Pressable
                key={user.id}
                style={({ pressed }) => [
                  styles.workerOption,
                  selected ? styles.workerOptionActive : null,
                  pressed ? styles.pressedOpacity : null,
                ]}
                onPress={() => onSelect(user.id)}
                accessibilityRole="radio"
                accessibilityLabel={`${user.name}, ${user.email}`}
                accessibilityState={{ checked: selected }}
              >
                <Text style={styles.workerName}>{user.name}</Text>
                <Text style={styles.workerEmail} selectable>{user.email}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

function DeclarationField({
  label,
  description,
  value,
  trueLabel,
  falseLabel,
  trueDisabled = false,
  onValueChange,
}: {
  label: string;
  description: string;
  value: boolean | null;
  trueLabel: string;
  falseLabel: string;
  trueDisabled?: boolean;
  onValueChange: (value: boolean) => void;
}) {
  const { styles } = useTheme();
  return (
    <View style={styles.declarationField}>
      <Text style={styles.switchLabel}>{label}</Text>
      <Text style={styles.switchDescription}>{description}</Text>
      <View style={styles.declarationOptions} accessibilityRole="radiogroup">
        {[
          { option: true, optionLabel: trueLabel },
          { option: false, optionLabel: falseLabel },
        ].map(({ option, optionLabel }) => (
          <Pressable
            key={String(option)}
            style={({ pressed }) => [
              styles.declarationOption,
              value === option ? styles.declarationOptionActive : null,
              option && trueDisabled ? styles.declarationOptionDisabled : null,
              pressed ? styles.pressedOpacity : null,
            ]}
            onPress={() => onValueChange(option)}
            disabled={option && trueDisabled}
            accessibilityRole="radio"
            accessibilityLabel={`${label}: ${optionLabel}`}
            accessibilityState={{ checked: value === option, disabled: option && trueDisabled }}
          >
            <Text
              style={[
                styles.declarationOptionText,
                value === option ? styles.declarationOptionTextActive : null,
              ]}
            >
              {optionLabel}
            </Text>
          </Pressable>
        ))}
      </View>
      {value === null ? <Text style={styles.declarationRequired}>DECLARACIÓN PENDIENTE</Text> : null}
    </View>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function ScalePressable({
  children,
  style,
  onPress,
  reduceMotion,
  disabled = false,
  accessibilityRole,
  accessibilityLabel,
  accessibilityState,
}: {
  children: React.ReactNode;
  style: object | Array<object | null>;
  onPress: () => void;
  reduceMotion: boolean;
  disabled?: boolean;
  accessibilityRole: 'button' | 'tab';
  accessibilityLabel: string;
  accessibilityState?: {
    selected?: boolean;
    disabled?: boolean;
    busy?: boolean;
    expanded?: boolean;
  };
}) {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!reduceMotion) return;
    scale.stopAnimation();
    scale.setValue(1);
  }, [reduceMotion, scale]);

  function animateScale(value: number, duration: number) {
    if (reduceMotion) return;
    Animated.timing(scale, {
      toValue: value,
      duration,
      useNativeDriver: true,
    }).start();
  }

  return (
    <AnimatedPressable
      style={[style, { transform: [{ scale }] }]}
      onPress={onPress}
      onPressIn={() => animateScale(0.98, 80)}
      onPressOut={() => animateScale(1, 120)}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
    >
      {children}
    </AnimatedPressable>
  );
}

function ActionButton({
  label,
  pendingLabel,
  onPress,
  isPending = false,
  disabled = false,
  variant = 'primary',
  compact = false,
  reduceMotion,
  accessibilityState,
}: {
  label: string;
  pendingLabel?: string;
  onPress: () => void;
  isPending?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'quiet';
  compact?: boolean;
  reduceMotion: boolean;
  accessibilityState?: { expanded?: boolean };
}) {
  const { colors, styles } = useTheme();
  const isDisabled = disabled || isPending;
  return (
    <ScalePressable
      style={[
        styles.button,
        compact ? styles.buttonCompact : null,
        variant === 'primary' ? styles.buttonPrimary : null,
        variant === 'secondary' ? styles.buttonSecondary : null,
        variant === 'quiet' ? styles.buttonQuiet : null,
        isDisabled ? styles.buttonDisabled : null,
      ]}
      onPress={onPress}
      disabled={isDisabled}
      reduceMotion={reduceMotion}
      accessibilityRole="button"
      accessibilityLabel={isPending && pendingLabel ? pendingLabel : label}
      accessibilityState={{ ...accessibilityState, disabled: isDisabled, busy: isPending }}
    >
      {isPending ? (
        <View style={styles.buttonPendingContent}>
          <ActivityIndicator
            color={variant === 'primary' ? colors.ink : colors.salt}
            accessibilityLabel="Operación en curso"
          />
          {pendingLabel ? (
            <Text
              style={[
                styles.buttonText,
                variant === 'primary' ? styles.buttonTextPrimary : styles.buttonTextSecondary,
              ]}
            >
              {pendingLabel}
            </Text>
          ) : null}
        </View>
      ) : (
        <Text
          style={[
            styles.buttonText,
            variant === 'primary' ? styles.buttonTextPrimary : styles.buttonTextSecondary,
          ]}
        >
          {label}
        </Text>
      )}
    </ScalePressable>
  );
}

function Toast({
  message,
  tone,
  reduceMotion,
  bottomOffset,
  onDismiss,
}: {
  message: string;
  tone: ToastTone;
  reduceMotion: boolean;
  bottomOffset: number;
  onDismiss: () => void;
}) {
  const { colors, styles } = useTheme();
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const toneColor =
    tone === 'success' ? colors.trafficGreen : tone === 'error' ? colors.trafficRed : colors.coral;
  const icon: IoniconName =
    tone === 'success' ? 'checkmark-circle' : tone === 'error' ? 'alert-circle' : 'information-circle';

  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    Animated.spring(progress, {
      toValue: 1,
      damping: 18,
      stiffness: 220,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
  }, [progress, reduceMotion]);

  return (
    <View pointerEvents="box-none" style={[styles.toastLayer, { bottom: bottomOffset }]}>
      <Animated.View
        style={[
          styles.toast,
          { borderColor: toneColor },
          {
            opacity: progress,
            transform: [
              {
                translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }),
              },
            ],
          },
        ]}
        accessibilityLiveRegion={tone === 'error' ? 'assertive' : 'polite'}
        accessibilityRole={tone === 'error' ? 'alert' : undefined}
      >
        <View style={[styles.toastIcon, { borderColor: toneColor }]}>
          <Ionicons name={icon} size={22} color={toneColor} />
        </View>
        <Text style={styles.toastText} numberOfLines={3}>
          {message}
        </Text>
        <Pressable
          style={({ pressed }) => [styles.toastDismiss, pressed ? styles.pressedOpacity : null]}
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Cerrar notificación"
          hitSlop={8}
        >
          <Ionicons name="close" size={19} color={colors.saltMuted} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

function MotionPanel({
  children,
  reduceMotion,
}: {
  children: React.ReactNode;
  reduceMotion: boolean;
}) {
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    Animated.timing(progress, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [progress, reduceMotion]);

  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [
          {
            translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

function LotCard({
  lot,
  selected,
  onPress,
}: {
  lot: Lot;
  selected: boolean;
  onPress: () => void;
}) {
  const { styles } = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [
        styles.lotCard,
        selected ? styles.lotCardActive : null,
        pressed ? styles.lotCardPressed : null,
      ]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={`Lote ${lot.batchCode}, ${lot.company.name}, ${lot.weightKg} kilogramos, ${formatLotStatus(lot.status)}`}
      accessibilityState={{ selected }}
    >
      <View style={styles.lotHeader}>
        <Text style={styles.lotTitle} selectable>{lot.batchCode}</Text>
        <View style={[styles.selectionBox, selected ? styles.selectionBoxActive : null]}>
          <Text style={styles.selectionBoxText}>{selected ? 'Activo' : 'Elegir'}</Text>
        </View>
      </View>
      <Text style={styles.lotCompany} selectable>{lot.company.name}</Text>
      <View style={styles.lotDataRow}>
        <Text style={styles.lotMeta} selectable>{lot.weightKg.toLocaleString('es-EC')} KG</Text>
        <Text style={styles.lotMeta} selectable>{formatSpecies(lot.species)}</Text>
        <Text style={styles.lotMeta} selectable>{formatLotStatus(lot.status)}</Text>
      </View>
      <View style={styles.lotCountRow}>
        <Text style={styles.lotCount} selectable>{lot._count?.inspections ?? 0} inspecciones</Text>
        <Text style={styles.lotCount} selectable>{lot._count?.reports ?? 0} reportes</Text>
        <Text style={styles.lotCount} selectable>{lot._count?.photos ?? 0} fotos</Text>
      </View>
      {lot.destinationPort ? (
        <Text style={styles.destination} selectable>Destino / {lot.destinationPort}</Text>
      ) : null}
    </Pressable>
  );
}

function SelectedLotStrip({ lot }: { lot: Lot | null }) {
  const { styles } = useTheme();
  return (
    <View style={styles.selectedLotStrip}>
      <Text style={styles.selectedLotLabel}>Lote activo</Text>
      <Text style={styles.selectedLotValue} selectable>{lot?.batchCode ?? 'No seleccionado'}</Text>
    </View>
  );
}

function CameraCaptureModal({
  visible,
  cameraRef,
  reviewPhoto,
  isPending,
  reduceMotion,
  liveResult,
  onClose,
  onCapture,
  onRetake,
  onConfirm,
  onLiveFrame,
}: {
  visible: boolean;
  cameraRef: { current: CameraView | null };
  reviewPhoto: CapturedPhoto | null;
  isPending: boolean;
  reduceMotion: boolean;
  liveResult: LiveDetectionResult | null;
  onClose: () => void;
  onCapture: () => void;
  onRetake: () => void;
  onConfirm: () => void;
  onLiveFrame: (photo: CapturedPhoto) => Promise<LiveDetectionResult | null>;
}) {
  const { colors, styles } = useTheme();
  const insets = useSafeAreaInsets();
  const isReviewing = Boolean(reviewPhoto);
  const liveLoopRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible || isReviewing || isPending) {
      if (liveLoopRef.current) {
        clearTimeout(liveLoopRef.current);
        liveLoopRef.current = null;
      }
      return;
    }

    let stopped = false;

    async function captureLiveFrame() {
      if (stopped || !cameraRef.current) return;
      try {
        const photo = await cameraRef.current.takePictureAsync({ quality: 0.3 });
        if (stopped || !photo) return;
        onLiveFrame({ uri: photo.uri, width: photo.width, height: photo.height });
      } catch {
      }
      if (!stopped) {
        liveLoopRef.current = setTimeout(captureLiveFrame, 800);
      }
    }

    liveLoopRef.current = setTimeout(captureLiveFrame, 500);

    return () => {
      stopped = true;
      if (liveLoopRef.current) {
        clearTimeout(liveLoopRef.current);
        liveLoopRef.current = null;
      }
    };
  }, [visible, isReviewing, isPending, cameraRef, onLiveFrame]);

  // Unmount native camera resources while the capture flow is closed.
  if (!visible) return null;

  const liveBadgeColor = liveResult
    ? liveResult.verdict === 'WSSV_CANDIDATE'
      ? colors.trafficRed
      : liveResult.verdict === 'HEALTHY_CANDIDATE'
        ? colors.trafficGreen
        : colors.trafficYellow
    : undefined;

  const liveBadgeLabel = liveResult
    ? `${liveResult.dominantClass} ${(liveResult.probability * 100).toFixed(0)}%`
    : null;

  return (
    <Modal
      visible={visible}
      animationType={reduceMotion ? 'none' : 'fade'}
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.cameraModal}>
        <StatusBar style="light" />
        {reviewPhoto ? (
          <Image
            source={{ uri: reviewPhoto.uri }}
            style={styles.cameraReviewImage}
            accessibilityRole="image"
            accessibilityLabel="Fotografía capturada para revisión"
          />
        ) : (
          <CameraView ref={cameraRef} style={styles.cameraFullscreen} facing="back" />
        )}
        <View pointerEvents="none" style={styles.cameraContrastLayer} />
        {!isReviewing ? <View pointerEvents="none" style={styles.cameraGuideFullscreen} /> : null}

        <View style={[styles.cameraTopBar, { paddingTop: Math.max(insets.top, 16) }]}>
          <Pressable
            style={styles.cameraCloseButton}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Cerrar cámara"
          >
            <Ionicons name="close" size={24} color={colors.salt} />
          </Pressable>
          <View style={styles.cameraTopCopy}>
            <Text style={styles.cameraTopTitle}>{isReviewing ? 'Revisa la fotografía' : 'Captura de muestra'}</Text>
            <Text style={styles.cameraTopText}>
              {isReviewing ? 'Confirma el encuadre antes de continuar.' : 'Encuadra el camarón dentro de la guía.'}
            </Text>
          </View>
        </View>

        {!isReviewing && liveBadgeLabel ? (
          <View pointerEvents="none" style={[styles.cameraLiveBadge, { backgroundColor: liveBadgeColor }]}>
            <Text style={styles.cameraLiveBadgeText}>{liveBadgeLabel}</Text>
          </View>
        ) : null}

        <View style={[styles.cameraBottomDock, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          {isReviewing ? (
            <View style={styles.cameraReviewActions}>
              <Pressable
                style={[styles.cameraActionButton, styles.cameraSecondaryAction]}
                onPress={onRetake}
                disabled={isPending}
                accessibilityRole="button"
                accessibilityLabel="Tomar otra fotografía"
              >
                <Ionicons name="refresh-outline" size={19} color={colors.salt} />
                <Text style={styles.cameraSecondaryActionText}>Tomar de nuevo</Text>
              </Pressable>
              <Pressable
                style={[styles.cameraActionButton, styles.cameraPrimaryAction]}
                onPress={onConfirm}
                disabled={isPending}
                accessibilityRole="button"
                accessibilityLabel="Usar esta fotografía"
              >
                <Ionicons name="checkmark" size={20} color={colors.harborDeep} />
                <Text style={styles.cameraPrimaryActionText}>Usar esta foto</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              style={styles.cameraShutter}
              onPress={onCapture}
              disabled={isPending}
              accessibilityRole="button"
              accessibilityLabel="Tomar fotografía"
              accessibilityState={{ busy: isPending }}
            >
              <View style={styles.cameraShutterInner} />
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

function WssvAnalysisPanel({ analysis }: { analysis: WssvAnalysisState }) {
  const { colors, styles } = useTheme();
  if (analysis.status === 'idle') return null;

  if (analysis.status === 'running') {
    return (
      <View style={styles.mlPanel} accessibilityLiveRegion="polite">
        <View style={styles.mlPanelHeader}>
          <ActivityIndicator color={colors.coral} accessibilityLabel="Analizando WSSV" />
          <View style={styles.mlPanelCopy}>
            <Text style={styles.mlPanelTitle}>Analizando la fotografía</Text>
          </View>
        </View>
        <Text style={styles.mlPanelText}>Revisando patrones visuales de la muestra.</Text>
      </View>
    );
  }

  if (analysis.status === 'error') {
    return (
      <View style={styles.mlPanel} accessibilityLiveRegion="polite">
        <Text style={styles.mlPanelTitle}>Análisis no disponible</Text>
        <Text style={styles.mlPanelText}>Puedes continuar con la evaluación visual de la muestra.</Text>
      </View>
    );
  }

  const { result } = analysis;
  const presentation = getWssvPresentation(result, colors);
  const classLabels: Record<string, string> = {
    sano: 'Sano',
    'Branquias Negras': 'Branquias Negras',
    WSSV: 'WSSV',
    'WSSV y Branquias Negras': 'WSSV + BG',
  };
  return (
    <View style={styles.mlPanel} accessibilityLiveRegion="polite">
      <View style={styles.mlPanelHeader}>
        <View style={[styles.mlSignal, { backgroundColor: presentation.color }]} />
        <View style={styles.mlPanelCopy}>
          <Text style={styles.mlPanelTitle} selectable>{presentation.title}</Text>
        </View>
      </View>
      <Text style={styles.mlPanelText} selectable>{presentation.description}</Text>
      <View style={styles.mlStats}>
        {Object.entries(result.classProbabilities).map(([cls, prob]) => (
          <Text key={cls} style={[styles.mlStat, cls === result.dominantClass ? { borderColor: presentation.color, color: presentation.color } : null]} selectable>
            {classLabels[cls] ?? cls} {formatPercentage(prob)}
          </Text>
        ))}
      </View>
    </View>
  );
}

function EvidenceNotice({
  inferenceReason,
  provenance = 'MANUAL',
}: {
  inferenceReason?: string;
  provenance?: 'MANUAL' | 'MODEL_UNVALIDATED';
}) {
  const { styles } = useTheme();
  const isModel = provenance === 'MODEL_UNVALIDATED';
  return (
    <View style={styles.evidenceNotice}>
      <Text style={styles.evidenceNoticeTitle}>
        {isModel ? 'ANÁLISIS VISUAL' : 'EVALUACIÓN MANUAL'}
      </Text>
      <Text style={styles.evidenceNoticeText}>
        {inferenceReason ??
          'Registra las observaciones de la muestra para completar esta inspección.'}
      </Text>
    </View>
  );
}

function ReadOnlyNotice() {
  const { styles } = useTheme();
  return (
    <View style={styles.readOnlyNotice}>
      <Text style={styles.readOnlyCode}>MODO CONSULTA / IMPORTADOR</Text>
      <Text style={styles.readOnlyTitle}>Escritura restringida por rol</Text>
      <Text style={styles.bodyText}>
        Puedes consultar lotes, inspecciones, laboratorio, sanidad, estados, reportes y anclajes.
        La captura, sincronización, escritura sanitaria y emisión requieren un perfil Supervisor o Administrador.
      </Text>
    </View>
  );
}

function LabSimulationForm({
  disabled,
  isSubmitting,
  reduceMotion,
  onGenerate,
}: {
  disabled: boolean;
  isSubmitting: boolean;
  reduceMotion: boolean;
  onGenerate: (input: LabSimulationInput) => void;
}) {
  const { styles } = useTheme();
  const [metabisulfitePpm, setMetabisulfitePpm] = useState('42.6');
  const [wssvDetected, setWssvDetected] = useState(false);
  const parsedPpm = Number(metabisulfitePpm);
  const isValid =
    metabisulfitePpm.trim() !== '' &&
    Number.isFinite(parsedPpm) &&
    parsedPpm >= 0 &&
    parsedPpm <= 1000;

  return (
    <View style={styles.unanchoredPanel}>
      <Text style={styles.recordTitle}>Preparar resultado ficticio</Text>
      <Text style={styles.helpText} selectable>
        Edita los valores antes de emitir. El resultado quedará inmutable y rotulado como
        sandbox sin validez regulatoria ni comercial.
      </Text>
      <FormField
        label="Metabisulfito (mg/kg)"
        value={metabisulfitePpm}
        onChangeText={setMetabisulfitePpm}
        keyboardType="numeric"
      />
      <SwitchField
        label="WSSV detectado"
        description="Activa esta opción para simular un resultado qPCR positivo."
        value={wssvDetected}
        onValueChange={setWssvDetected}
      />
      {!isValid ? (
        <Text style={styles.warningText} selectable>
          Ingresa un valor entre 0 y 1000 mg/kg.
        </Text>
      ) : null}
      <ActionButton
        label="Emitir resultado ficticio"
        onPress={() => onGenerate({ metabisulfitePpm: parsedPpm, wssvDetected })}
        isPending={isSubmitting}
        disabled={disabled || !isValid}
        variant="secondary"
        reduceMotion={reduceMotion}
      />
    </View>
  );
}

function ManifestTable({ rows }: { rows: Array<[string, string]> }) {
  const { styles } = useTheme();
  return (
    <View style={styles.manifestTable}>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.manifestRow}>
          <Text style={styles.manifestLabel}>{label}</Text>
          <Text style={styles.manifestValue}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

function LotTraceView({
  trace,
  structuredEvidenceNotice,
  isTablet,
  canWrite,
  isPending,
  simulatingLabId,
  reduceMotion,
  reportAction,
  onSimulateLaboratory,
  onOpenPublicReport,
  onOpenReportPdf,
  onOpenExplorer,
  onRetryAnchor,
}: {
  trace: LotTrace;
  structuredEvidenceNotice: string | null;
  isTablet: boolean;
  canWrite: boolean;
  isPending: boolean;
  simulatingLabId: string | null;
  reduceMotion: boolean;
  reportAction: { id: string; kind: ReportActionKind } | null;
  onSimulateLaboratory: (inspectionId: string, input: LabSimulationInput) => void;
  onOpenPublicReport: (reportId: string, qrData: string) => void;
  onOpenReportPdf: (reportId: string) => void;
  onOpenExplorer: (reportId: string, txUrl: string | null) => void;
  onRetryAnchor: (reportId: string) => void;
}) {
  const { colors, styles } = useTheme();
  const laboratoryEvidence = trace.inspections.flatMap((inspection) =>
    inspection.laboratoryEvidence
      ? [{ inspectionId: inspection.id, evidence: inspection.laboratoryEvidence }]
      : [],
  );

  return (
    <>
      <Card code="FICHA / LOTE" title={`${trace.batchCode} / ${trace.company.name}`}>
        <Text style={styles.helpText}>
          Vista operativa en vivo. Cada reporte conserva por separado su snapshot inmutable.
        </Text>
        <View style={[styles.factGrid, isTablet ? styles.factGridTablet : null]}>
          <FactTile label="Empresa" value={`${trace.company.name} / RUC ${trace.company.taxId}`} isTablet={isTablet} />
          <FactTile label="Especie" value={formatSpecies(trace.species)} isTablet={isTablet} />
          <FactTile label="Peso" value={`${trace.weightKg.toLocaleString('es-EC')} kg`} isTablet={isTablet} />
          <FactTile label="Estado" value={formatLotStatus(trace.status)} isTablet={isTablet} />
          <FactTile label="Finca de origen" value={trace.originFarm ?? 'No registrada'} isTablet={isTablet} />
          <FactTile label="Cosecha" value={formatDateOnly(trace.harvestDate)} isTablet={isTablet} />
          <FactTile label="Contenedor" value={trace.containerId ?? 'No asignado'} isTablet={isTablet} />
          <FactTile label="Puerto destino" value={trace.destinationPort ?? 'No asignado'} isTablet={isTablet} />
        </View>
        <InfoRow label="Notas" value={trace.notes ?? 'Sin notas registradas'} />
      </Card>

      <Card code="HISTORIAL" title={`Inspecciones (${trace.inspections.length})`}>
        {trace.inspections.length === 0 ? (
          <Text style={styles.emptyText}>Este lote aún no tiene inspecciones.</Text>
        ) : (
          trace.inspections.map((inspection) => (
            <View key={inspection.id} style={styles.traceEntry}>
              <View style={styles.recordHeading}>
                <View style={styles.recordHeadingCopy}>
                  <Text style={styles.recordTitle} selectable>{formatDate(inspection.conductedAt)}</Text>
                  <Text style={styles.traceMeta} selectable>
                    {formatInspectionSource(inspection.source)} / {formatInspectionStatus(inspection.status)}
                  </Text>
                </View>
                <StatusBadge
                  label={inspection.laboratoryEvidence?.environment === 'SANDBOX'
                    ? 'Sandbox ficticio'
                    : hasSignedAnalyticalEvidence(inspection)
                      ? 'Laboratorio firmado'
                      : 'Sin analítica firmada'}
                  tone={hasSignedAnalyticalEvidence(inspection) ? 'green' : 'yellow'}
                />
              </View>
              <InfoRow label="Inspección" value={inspection.id} selectable mono />
              <InfoRow label="Confianza de fuente" value={formatEvidenceTrust(inspection)} />
              <InfoRow
                label="Metabisulfito de cribado"
                value={formatMetabisulfiteRange(inspection)}
              />
              <InfoRow
                label="WSSV de cribado"
                value={formatBooleanResult(inspection.wssvDetected, 'Detectado', 'No detectado')}
              />
              <InfoRow
                label="Confianza / lesiones"
                value={`${formatNullableNumber(inspection.wssvConfidence)} / ${formatNullableNumber(inspection.wssvLesionCount)}`}
              />
              <InfoRow
                label="Resultado de laboratorio"
                value={inspection.labConfirmed
                  ? `${inspection.laboratoryEvidence?.environment === 'SANDBOX'
                    ? 'Sandbox ficticio no certificable'
                    : formatLabResultSource(inspection.labResultSource)} / ${inspection.labReportRef ?? 'sin referencia'}`
                  : 'Sin confirmación de laboratorio'}
              />
              {inspection.labConfirmed ? (
                <InfoRow
                  label="Analitos resumidos"
                  value={`Metabisulfito: ${formatPpm(inspection.labMetabisulfite)} / WSSV: ${formatBooleanResult(inspection.labWssvResult, 'Detectado', 'No detectado')}`}
                />
              ) : null}
              {canWrite &&
              !inspection.laboratoryEvidence &&
              inspection.labResultSource !== 'SIGNED_WEBHOOK' ? (
                <LabSimulationForm
                  disabled={isPending}
                  isSubmitting={simulatingLabId === inspection.id}
                  reduceMotion={reduceMotion}
                  onGenerate={(input) => onSimulateLaboratory(inspection.id, input)}
                />
              ) : null}
            </View>
          ))
        )}
      </Card>

      <Card code="LAB / ESTRUCTURADO" title={`Evidencia de laboratorio (${laboratoryEvidence.length})`}>
        {structuredEvidenceNotice ? (
          <Text style={styles.warningText} selectable>{structuredEvidenceNotice}</Text>
        ) : null}
        {laboratoryEvidence.length === 0 ? (
          <Text style={styles.emptyText}>
            No hay evidencia estructurada firmada asociada a las inspecciones del lote.
          </Text>
        ) : (
          laboratoryEvidence.map(({ inspectionId, evidence }) => (
            <View key={evidence.id} style={styles.traceEntry}>
              <StatusBadge
                label={evidence.environment === 'PRODUCTION' ? 'Evidencia productiva firmada' : 'Evidencia ficticia de sandbox'}
                tone={evidence.environment === 'PRODUCTION' ? 'green' : 'yellow'}
              />
              <InfoRow label="Inspección" value={inspectionId} selectable mono />
              <InfoRow
                label="Laboratorio"
                value={`${evidence.laboratoryName} / ${evidence.laboratoryCountryCode}`}
              />
              <InfoRow
                label="Acreditación"
                value={formatAccreditation(evidence)}
              />
              <InfoRow label="Certificado" value={evidence.certificateRef} selectable />
              <InfoRow label="SHA-256 del certificado" value={evidence.certificateSha256} selectable mono />
              <InfoRow label="Certificado emitido" value={formatDate(evidence.certificateIssuedAt)} />
              {evidence.analyses.map((analysis) => (
                <View key={analysis.id} style={styles.analysisEntry}>
                  <Text style={styles.analysisTitle} selectable>{formatLabel(analysis.analyte)}</Text>
                  <InfoRow label="Resultado" value={formatAnalysisResult(analysis)} />
                  <InfoRow
                    label="Muestra"
                    value={`${analysis.sampleId} / ${formatLabel(analysis.samplePart)}${analysis.samplePartDetail ? ` / ${analysis.samplePartDetail}` : ''}`}
                    selectable
                  />
                  <InfoRow
                    label="Método"
                    value={`${formatLabel(analysis.methodType)} / ${analysis.methodCode} / ${analysis.methodName}${analysis.methodVersion ? ` / ${analysis.methodVersion}` : ''}`}
                  />
                  <InfoRow
                    label="Recolectada / recibida"
                    value={`${formatDate(analysis.sampleCollectedAt)} / ${formatDate(analysis.sampleReceivedAt)}`}
                  />
                  <InfoRow label="Analizado" value={formatDate(analysis.analyzedAt)} />
                  <InfoRow
                    label="Límites / incertidumbre"
                    value={`LOD ${formatNullableNumber(analysis.limitOfDetection)} / LOQ ${formatNullableNumber(analysis.limitOfQuantification)} / ± ${formatNullableNumber(analysis.uncertainty)}`}
                  />
                </View>
              ))}
            </View>
          ))
        )}
      </Card>

      <View style={[styles.dossierTwinGrid, isTablet ? styles.dossierTwinGridTablet : null]}>
        <View style={styles.dossierTwinItem}>
          <Card code="ESTADOS" title={`Semáforos de mercado (${trace.lotMarketStatuses.length})`}>
            {trace.lotMarketStatuses.length === 0 ? (
              <Text style={styles.emptyText}>No hay estados de mercado calculados para este lote.</Text>
            ) : (
              trace.lotMarketStatuses.map((status) => {
                const tone = getTrafficTone(colors, status.trafficLight);
                return (
                  <View key={status.id} style={styles.resultRow}>
                    <View style={styles.resultCopy}>
                      <Text style={styles.resultMarket} selectable>{formatMarket(status.market)}</Text>
                      <Text style={styles.resultReason} selectable>{status.reason ?? 'Sin razón adicional.'}</Text>
                      <Text style={styles.traceMeta} selectable>Actualizado {formatDate(status.updatedAt)}</Text>
                    </View>
                    <View style={[styles.statusPill, { borderColor: tone, backgroundColor: `${tone}1F` }]}>
                      <View style={[styles.statusDot, { backgroundColor: tone }]} />
                      <Text style={[styles.resultStatus, { color: tone }]}>{formatTrafficLight(status.trafficLight)}</Text>
                    </View>
                  </View>
                );
              })
            )}
          </Card>
        </View>

        <View style={styles.dossierTwinItem}>
          <Card code="SANIDAD" title={`Registros sanitarios (${trace.workerHealthRecords.length})`}>
            {trace.workerHealthRecords.length === 0 ? (
              <Text style={styles.emptyText}>No hay registros sanitarios vinculados a este lote.</Text>
            ) : (
              trace.workerHealthRecords.map((record) => (
                <View key={record.id} style={styles.traceEntry}>
                  <View style={styles.recordHeading}>
                    <Text style={styles.recordTitle} selectable>{record.worker.name}</Text>
                    <StatusBadge label={record.isFitForWork ? 'Apto' : 'No apto'} tone={record.isFitForWork ? 'green' : 'red'} />
                  </View>
                  <InfoRow label="Operario" value={`${record.worker.name} / ${record.worker.email}`} />
                  <InfoRow label="Registrado" value={formatDate(record.recordedAt)} />
                  <InfoRow label="Temperatura" value={record.temperature === null ? 'No registrada' : `${record.temperature} °C`} />
                  <InfoRow label="Síntomas" value={record.hasSymptoms ? record.symptoms ?? 'Declarados sin descripción' : 'No'} />
                  <InfoRow label="Heridas en manos" value={record.hasHandWounds ? record.handWoundsDesc ?? 'Declaradas sin descripción' : 'No'} />
                  <InfoRow label="Registrado por" value={`${record.recordedBy.name} / ${record.recordedBy.email}`} />
                </View>
              ))
            )}
          </Card>
        </View>
      </View>

      <Card code="REPORTES / ANCLAJES" title={`Snapshots históricos (${trace.reports.length})`}>
        {trace.reports.length === 0 ? (
          <Text style={styles.emptyText}>Este lote aún no tiene reportes.</Text>
        ) : (
          trace.reports.map((report) => {
            const publicUrl = publicReportUrlFromQrData(report.qrData);
            const anchor = report.blockchainAnchor;
            return (
              <View key={report.id} style={styles.traceEntry}>
                <View style={styles.recordHeading}>
                  <View style={styles.recordHeadingCopy}>
                    <Text style={styles.recordTitle} selectable>{formatDate(report.generatedAt)}</Text>
                    <Text style={styles.traceMeta} selectable>{report.id}</Text>
                  </View>
                  <StatusBadge
                    label={report.supersededAt ? 'Supersedido' : 'Vigente'}
                    tone={report.supersededAt ? 'yellow' : 'green'}
                  />
                </View>
                {report.supersededAt ? (
                  <InfoRow label="Supersedido" value={formatDate(report.supersededAt)} />
                ) : null}
                <InfoRow label="Hash del snapshot" value={report.hash} selectable mono />
                <InfoRow label="Hash del PDF" value={report.pdfHash ?? 'No disponible'} selectable mono />
                <View style={styles.reportActionRow}>
                  <View style={styles.reportActionButton}>
                    <ActionButton
                      label="Abrir reporte público"
                      onPress={() => onOpenPublicReport(report.id, report.qrData)}
                      isPending={reportAction?.id === report.id && reportAction.kind === 'public'}
                      disabled={isPending || !publicUrl}
                      variant="secondary"
                      compact
                      reduceMotion={reduceMotion}
                    />
                  </View>
                  <View style={styles.reportActionButton}>
                    <ActionButton
                      label="Abrir PDF"
                      onPress={() => onOpenReportPdf(report.id)}
                      isPending={reportAction?.id === report.id && reportAction.kind === 'pdf'}
                      disabled={isPending || !report.reportUrl || !report.pdfHash}
                      variant="secondary"
                      compact
                      reduceMotion={reduceMotion}
                    />
                  </View>
                </View>
                {anchor ? (
                  <View style={styles.analysisEntry}>
                    <View style={styles.recordHeading}>
                      <Text style={styles.analysisTitle} selectable>ANCLAJE / {anchor.method}</Text>
                      <StatusBadge label={anchor.confirmedAt ? 'Confirmado' : 'Pendiente'} tone={anchor.confirmedAt ? 'green' : 'yellow'} />
                    </View>
                    <InfoRow label="Hash de contenido" value={anchor.contentHash} selectable mono />
                    <InfoRow label="Anclado" value={formatDate(anchor.anchoredAt)} />
                    <InfoRow
                      label={anchor.method === 'POLYGON' ? 'Transacción' : 'Firma'}
                      value={anchor.method === 'POLYGON'
                        ? anchor.txHash ?? 'No disponible'
                        : anchor.signature ?? 'No disponible'}
                      selectable
                      mono
                    />
                    {anchor.txUrl ? (
                      <ActionButton
                        label="Abrir explorador"
                        onPress={() => onOpenExplorer(report.id, anchor.txUrl)}
                        isPending={reportAction?.id === report.id && reportAction.kind === 'explorer'}
                        disabled={isPending}
                        variant="secondary"
                        compact
                        reduceMotion={reduceMotion}
                      />
                    ) : null}
                  </View>
                ) : (
                  <View style={styles.unanchoredPanel}>
                    <StatusBadge label="Anclaje pendiente" tone="yellow" />
                    <Text style={styles.helpText}>Este snapshot existe y no será reemplazado al reintentar.</Text>
                    {canWrite && !report.supersededAt ? (
                      <ActionButton
                        label="Reintentar anclaje existente"
                        onPress={() => onRetryAnchor(report.id)}
                        isPending={reportAction?.id === report.id && reportAction.kind === 'anchor'}
                        disabled={isPending}
                        variant="secondary"
                        compact
                        reduceMotion={reduceMotion}
                      />
                    ) : null}
                  </View>
                )}
              </View>
            );
          })
        )}
      </Card>
    </>
  );
}

function InspectionResult({ inspection }: { inspection: InspectionResponse }) {
  const { colors, styles } = useTheme();
  return (
    <Card code="RESULTADO" title="Semáforo por mercado">
      <EvidenceNotice />
      {inspection.marketStatuses.map((status) => {
        const tone = getTrafficTone(colors, status.trafficLight);
        return (
          <View key={status.market} style={styles.resultRow}>
            <View style={styles.resultCopy}>
              <Text style={styles.resultMarket} selectable>{formatMarket(status.market)}</Text>
              <Text style={styles.resultReason} selectable>
                {status.reason ?? 'El servidor no proporcionó una razón adicional.'}
              </Text>
            </View>
            <View style={[styles.statusPill, { borderColor: tone, backgroundColor: `${tone}1F` }]}>
              <View style={[styles.statusDot, { backgroundColor: tone }]} />
              <Text style={[styles.resultStatus, { color: tone }]}>{formatTrafficLight(status.trafficLight)}</Text>
            </View>
          </View>
        );
      })}
    </Card>
  );
}

function InfoRow({
  label,
  value,
  selectable = true,
  mono = false,
}: {
  label: string;
  value: string;
  selectable?: boolean;
  mono?: boolean;
}) {
  const { styles } = useTheme();
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, mono ? styles.monoText : null]} selectable={selectable}>
        {value}
      </Text>
    </View>
  );
}

function getTrafficTone(colors: ThemeColors, status: string) {
  const normalized = status.toUpperCase();
  if (normalized === 'GREEN' || normalized === 'VERDE') return colors.trafficGreen;
  if (normalized === 'YELLOW' || normalized === 'AMARILLO') return colors.trafficYellow;
  if (normalized === 'RED' || normalized === 'ROJO') return colors.trafficRed;
  return colors.trafficUnknown;
}

function statusToneColor(colors: ThemeColors, tone: StatusTone) {
  if (tone === 'green') return colors.trafficGreen;
  if (tone === 'yellow') return colors.trafficYellow;
  if (tone === 'red') return colors.trafficRed;
  return colors.trafficUnknown;
}

function lotStatusTone(status: string): StatusTone {
  if (status === 'REJECTED') return 'red';
  if (status === 'EXPORTED' || status === 'REPORTED') return 'green';
  if (status === 'INSPECTED') return 'yellow';
  return 'neutral';
}

function formatRole(role: Role) {
  if (role === 'ADMIN') return 'Administrador';
  if (role === 'SUPERVISOR') return 'Supervisor';
  return 'Importador';
}

function formatSpecies(species: string) {
  if (species === 'VANNAMEI') return 'Litopenaeus vannamei';
  if (species === 'MONODON') return 'Penaeus monodon';
  if (species === 'OTHER') return 'Otra especie';
  return formatLabel(species);
}

function formatLotStatus(status: string) {
  const labels: Record<string, string> = {
    PENDING: 'Pendiente',
    INSPECTED: 'Inspeccionado',
    REPORTED: 'Reportado',
    EXPORTED: 'Exportado',
    REJECTED: 'Rechazado',
  };
  return labels[status] ?? formatLabel(status);
}

function formatMarket(market: string) {
  if (market === 'EU') return 'Unión Europea';
  if (market === 'USA') return 'Estados Unidos';
  if (market === 'CHINA') return 'China';
  if (market === 'JAPAN') return 'Japón';
  return formatLabel(market);
}

function formatTrafficLight(status: string) {
  if (status === 'GREEN' || status === 'VERDE') return 'Verde';
  if (status === 'YELLOW' || status === 'AMARILLO') return 'Amarillo';
  if (status === 'RED' || status === 'ROJO') return 'Rojo';
  return formatLabel(status);
}

function formatInspectionStatus(status: string) {
  const labels: Record<string, string> = {
    COMPLETED: 'Completada',
    FAILED: 'Fallida',
    PENDING_LAB_CONFIRMATION: 'Pendiente de laboratorio',
  };
  return labels[status] ?? formatLabel(status);
}

function formatInspectionSource(source: string) {
  if (source === 'MODEL_VALIDATED') return 'Modelo validado';
  if (source === 'MODEL_UNVALIDATED') return 'Análisis visual';
  if (source === 'MANUAL') return 'Entrada manual';
  return formatLabel(source);
}

function formatLabResultSource(source: string | null) {
  if (source === 'SIGNED_WEBHOOK') return 'Webhook de laboratorio firmado';
  if (source === 'UNVERIFIED_MANUAL') return 'Registro manual de laboratorio';
  return 'Fuente de laboratorio pendiente';
}

function hasSignedAnalyticalEvidence(inspection: TraceInspection) {
  return (
    inspection.labResultSource === 'SIGNED_WEBHOOK' &&
    inspection.laboratoryEvidence?.environment === 'PRODUCTION' &&
    inspection.laboratoryEvidence.accreditationBody !== null &&
    inspection.laboratoryEvidence.accreditationNumber !== null &&
    (inspection.labMetabisulfite !== null ||
      inspection.labWssvResult !== null ||
      (inspection.laboratoryEvidence?.analyses.length ?? 0) > 0)
  );
}

function formatEvidenceTrust(inspection: TraceInspection) {
  if (inspection.laboratoryEvidence?.environment === 'SANDBOX') {
    return 'Evidencia ficticia de sandbox no certificable';
  }
  if (hasSignedAnalyticalEvidence(inspection)) return 'Evidencia analítica firmada';
  if (inspection.source === 'MODEL_VALIDATED') return 'Resultado de modelo validado';
  if (inspection.source === 'MODEL_UNVALIDATED') return 'Análisis visual pendiente de laboratorio';
  return 'Observación manual registrada';
}

function formatApprovalStatus(status: string) {
  if (status === 'APPROVED') return 'Aprobada';
  if (status === 'UNAPPROVED') return 'No aprobada';
  return formatLabel(status);
}

function formatRegulatoryVersion(version: string) {
  return version === 'UNVERIFIED_DEFAULT' ? 'Predeterminada' : version;
}

function formatWssvTolerance(tolerance: string | null) {
  if (!tolerance) return 'No definida';
  if (tolerance === 'ZERO_TOLERANCE') return 'Tolerancia cero';
  return formatLabel(tolerance);
}

function formatLabel(value: string) {
  return value
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function publicReportUrlFromQrData(qrData: string) {
  try {
    const payload = JSON.parse(qrData) as { url?: unknown; hash?: unknown };
    if (typeof payload.url === 'string') {
      const candidates = payload.url
        .split(',')
        .map((value) => safeExternalUrl(value.trim()))
        .filter((value): value is string => value !== null);
      const productionUrl = candidates.find((value) => {
        const parsed = new URL(value);
        return parsed.protocol === 'https:' && parsed.hostname !== 'localhost';
      });
      if (productionUrl) return productionUrl;
      if (candidates[0]) return candidates[0];
    }
    return typeof payload.hash === 'string' && /^[a-f0-9]{64}$/i.test(payload.hash)
      ? `https://pristino-dashboard.vercel.app/public/report/${payload.hash}`
      : null;
  } catch {
    return null;
  }
}

function safeExternalUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

async function openExternalUrl(value: string | null | undefined, unavailableMessage: string) {
  const url = safeExternalUrl(value);
  if (!url) throw new Error(unavailableMessage);
  await Linking.openURL(url);
}

function canRoleWrite(role: Role) {
  return role === 'ADMIN' || role === 'SUPERVISOR';
}

function formatDate(value: string | null) {
  if (!value) return 'No disponible';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('es-EC');
}

function formatDateOnly(value: string | null) {
  if (!value) return 'No registrada';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('es-EC');
}

function formatNullableNumber(value: number | null) {
  return value === null ? 'N/D' : String(value);
}

function formatPpm(value: number | null) {
  return value === null ? 'N/D' : `${value} ppm`;
}

function formatBooleanResult(value: boolean | null, trueLabel: string, falseLabel: string) {
  if (value === null) return 'N/D';
  return value ? trueLabel : falseLabel;
}

function getWssvPresentation(result: WssvInferenceResult, colors: ThemeColors) {
  if (result.verdict === 'WSSV_CANDIDATE') {
    return {
      color: colors.trafficRed,
      title: 'Resultado compatible con WSSV',
      description: 'La imagen presenta patrones compatibles. Continúa con la confirmación de laboratorio.',
    };
  }
  if (result.verdict === 'HEALTHY_CANDIDATE') {
    if (result.dominantClass === 'Branquias Negras') {
      return {
        color: colors.trafficYellow,
        title: 'Revisión de branquias recomendada',
        description: 'El modelo detectó apariencia de branquias oscuras. Se recomienda una revisión visual adicional.',
      };
    }
    return {
      color: colors.trafficGreen,
      title: 'Resultado visual favorable',
      description: 'La imagen se clasificó como saludable. Mantén el protocolo de revisión del lote.',
    };
  }
  return {
    color: colors.trafficYellow,
    title: 'Vuelve a tomar la fotografía',
    description: 'Mejora la luz, el enfoque y el encuadre para obtener una lectura más clara.',
  };
}

function formatInferenceConfidence(confidence: number) {
  return String(Math.round(confidence * 10_000) / 10_000);
}

function formatPercentage(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function formatMetabisulfiteRange(inspection: TraceInspection) {
  if (inspection.metabisulfiteEstimated === null) return 'No medido';
  return `${inspection.metabisulfiteEstimated} ppm (${formatNullableNumber(inspection.metabisulfiteMin)}–${formatNullableNumber(inspection.metabisulfiteMax)} ppm)`;
}

function formatAccreditation(evidence: LaboratoryEvidence) {
  const fields = [
    evidence.accreditationBody,
    evidence.accreditationNumber,
    evidence.accreditationScope,
  ].filter((value): value is string => Boolean(value));
  return fields.length > 0 ? fields.join(' / ') : 'No declarada';
}

function formatAnalysisResult(analysis: LaboratoryAnalysis) {
  if (analysis.numericResult !== null) {
    const unit = analysis.concentrationUnit ? ` ${analysis.concentrationUnit}` : '';
    const basis = analysis.concentrationBasis ? ` / ${analysis.concentrationBasis}` : '';
    return `${analysis.numericResult}${unit}${basis}`;
  }
  if (analysis.booleanResult !== null) {
    const target = analysis.targetGene ? ` / gen ${analysis.targetGene}` : '';
    const cycle = analysis.cycleThreshold !== null ? ` / Ct ${analysis.cycleThreshold}` : '';
    return `${analysis.booleanResult ? 'DETECTADO' : 'NO DETECTADO'}${target}${cycle}`;
  }
  return 'Sin resultado declarado';
}

function buildInspectionPayload(
  form: typeof defaultInspectionForm,
  clientRequestId: string,
): InspectionPayload {
  if (form.metabisulfiteMeasured === null || form.wssvAssessed === null) {
    throw new Error('Declara explícitamente si hubo medición de metabisulfito y evaluación WSSV.');
  }

  const usesWssvModel =
    form.wssvAssessed && form.wssvProvenance === 'MODEL_UNVALIDATED';
  const payload: InspectionPayload = {
    clientRequestId,
    source: usesWssvModel ? 'MODEL_UNVALIDATED' : 'MANUAL',
  };
  if (form.metabisulfiteMeasured) {
    const inputs = [
      form.metabisulfiteEstimated,
      form.metabisulfiteMin,
      form.metabisulfiteMax,
    ];
    if (inputs.some((value) => value.trim() === '')) {
      throw new Error('Completa la medición y el intervalo de metabisulfito.');
    }
    const [estimated, minimum, maximum] = inputs.map(Number);
    if (![estimated, minimum, maximum].every(Number.isFinite)) {
      throw new Error('Los valores de metabisulfito deben ser numéricos.');
    }
    if ([estimated, minimum, maximum].some((value) => value < 0)) {
      throw new Error('Los valores de metabisulfito no pueden ser negativos.');
    }
    if (minimum > estimated || estimated > maximum) {
      throw new Error('El intervalo debe cumplir mínimo ≤ estimado ≤ máximo.');
    }
    payload.metabisulfiteEstimated = estimated;
    payload.metabisulfiteMin = minimum;
    payload.metabisulfiteMax = maximum;
  }

  if (form.wssvAssessed) {
    if (form.wssvDetected === null) {
      throw new Error('Declara explícitamente el resultado de la evaluación visual WSSV.');
    }
    if (form.wssvConfidence.trim() === '' || (!usesWssvModel && form.wssvLesionCount.trim() === '')) {
      throw new Error('Completa la confianza y la cantidad de lesiones observadas.');
    }
    const confidence = Number(form.wssvConfidence);
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      throw new Error('La confianza WSSV declarada debe estar entre 0 y 1.');
    }
    payload.wssvDetected = form.wssvDetected;
    payload.wssvConfidence = confidence;
    if (form.wssvLesionCount.trim() !== '') {
      const lesionCount = Number(form.wssvLesionCount);
      if (!Number.isInteger(lesionCount) || lesionCount < 0) {
        throw new Error('La cantidad de lesiones debe ser un entero no negativo.');
      }
      payload.wssvLesionCount = lesionCount;
    }
    if (usesWssvModel) {
      if (!form.wssvModelVersion) {
        throw new Error('El resultado WSSV no identifica la versión del modelo utilizado.');
      }
      payload.wssvModelVersion = form.wssvModelVersion;
    }
  }

  return payload;
}

function normalizeInspectionDeclarations(
  form: typeof defaultInspectionForm,
): typeof defaultInspectionForm {
  const metabisulfiteMeasured = form.metabisulfiteMeasured ?? false;
  const wssvAssessed = form.wssvAssessed ?? false;

  return {
    ...form,
    metabisulfiteMeasured,
    metabisulfiteEstimated: metabisulfiteMeasured ? form.metabisulfiteEstimated : '',
    metabisulfiteMin: metabisulfiteMeasured ? form.metabisulfiteMin : '',
    metabisulfiteMax: metabisulfiteMeasured ? form.metabisulfiteMax : '',
    wssvAssessed,
    wssvDetected: wssvAssessed ? form.wssvDetected : null,
    wssvConfidence: wssvAssessed ? form.wssvConfidence : '',
    wssvLesionCount: wssvAssessed ? form.wssvLesionCount : '',
    wssvProvenance: wssvAssessed ? form.wssvProvenance : 'MANUAL',
    wssvModelVersion: wssvAssessed ? form.wssvModelVersion : null,
  };
}

function getQueueScope(user: User, apiOrigin: string): QueueScope {
  return { apiOrigin, userId: user.id, companyId: user.companyId };
}

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? normalizeApiErrorMessage(error.message)
    : 'Error no reconocido durante la sincronización.';
}

function normalizeApiErrorMessage(message: string, status?: number) {
  const normalized = message.trim().toLowerCase().replace(/[.!]+$/, '');
  const translations: Record<string, string> = {
    'invalid credentials': 'Credenciales incorrectas. Verifica el correo y la contraseña e intenta nuevamente.',
    unauthorized: 'No fue posible validar tu sesión. Inicia sesión nuevamente.',
    'forbidden resource': 'Tu cuenta no tiene permiso para realizar esta acción.',
    'internal server error': 'El servicio tuvo un problema temporal. Intenta nuevamente en unos momentos.',
  };

  if (translations[normalized]) return translations[normalized];
  if (!message.trim() && status === 401) {
    return 'Credenciales incorrectas. Verifica el correo y la contraseña e intenta nuevamente.';
  }

  return message.trim() || 'La solicitud no pudo completarse.';
}

class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

async function apiRequest<T>(
  apiUrl: string,
  path: string,
  token: string | null,
  method = 'GET',
  body?: unknown,
  expectedOrigin?: string,
  onSessionChange?: (session: AuthResponse | null) => void,
): Promise<T> {
  assertApiOrigin(apiUrl, expectedOrigin);
  const activeToken = token
    ? (await getStoredAccessToken(apiUrl, expectedOrigin as string)) ?? token
    : null;
  let response = await fetchWithTimeout(`${apiUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (response.status === 401 && activeToken) {
    const refreshed = await refreshMobileSessionOnce(apiUrl, expectedOrigin as string);

    if (refreshed) {
      onSessionChange?.(refreshed);
      response = await fetchWithTimeout(`${apiUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${refreshed.accessToken}`,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } else {
      onSessionChange?.(null);
    }
  }

  if (!response.ok) {
    const errorPayload = (await response.json().catch(() => null)) as
      | { message?: string | string[] }
      | null;

    if (Array.isArray(errorPayload?.message)) {
      throw new ApiRequestError(
        normalizeApiErrorMessage(errorPayload.message.join(' '), response.status),
        response.status,
      );
    }

    throw new ApiRequestError(
      normalizeApiErrorMessage(errorPayload?.message ?? '', response.status),
      response.status,
    );
  }

  return (await response.json()) as T;
}

function refreshMobileSessionOnce(apiUrl: string, expectedOrigin: string) {
  const existing = mobileRefreshPromises.get(expectedOrigin);
  if (existing) return existing;

  const promise = refreshMobileSession(apiUrl, expectedOrigin).finally(() => {
    if (mobileRefreshPromises.get(expectedOrigin) === promise) {
      mobileRefreshPromises.delete(expectedOrigin);
    }
  });
  mobileRefreshPromises.set(expectedOrigin, promise);
  return promise;
}

async function refreshMobileSession(apiUrl: string, expectedOrigin: string) {
  assertApiOrigin(apiUrl, expectedOrigin);
  const storedSession = await readStoredSession();
  if (
    !storedSession ||
    storedSession.apiOrigin !== expectedOrigin ||
    storedSession.apiUrl !== apiUrl ||
    !hasExactApiOrigin(storedSession.apiUrl, expectedOrigin)
  ) {
    return null;
  }

  const response = await fetchWithTimeout(`${storedSession.apiUrl}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: storedSession.refreshToken }),
  });

  if (!response.ok) {
    await clearStoredSession(expectedOrigin);
    return null;
  }

  const refreshed = (await response.json()) as AuthResponse;
  await persistStoredSession(storedSession.apiUrl, expectedOrigin, refreshed);
  return refreshed;
}

async function uploadPhoto(
  apiUrl: string,
  path: string,
  token: string,
  uri: string,
  expectedOrigin: string,
  onSessionChange?: (session: AuthResponse | null) => void,
) {
  assertApiOrigin(apiUrl, expectedOrigin);
  const uploadName = `inspection-${Date.now()}.jpg`;
  const send = async (accessToken: string) => {
    const formData = new FormData();
    const photoFile = await createPhotoUploadPart(uri);
    formData.append('file', photoFile, uploadName);
    return fetchWithTimeout(`${apiUrl}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: formData,
    }, photoUploadTimeoutMs);
  };

  const activeToken = (await getStoredAccessToken(apiUrl, expectedOrigin)) ?? token;
  let response = await send(activeToken);
  if (response.status === 401) {
    const refreshed = await refreshMobileSessionOnce(apiUrl, expectedOrigin);
    onSessionChange?.(refreshed);
    if (refreshed) response = await send(refreshed.accessToken);
  }

  if (!response.ok) {
    const errorPayload = (await response.json().catch(() => null)) as
      | { message?: string | string[] }
      | null;
    const message = Array.isArray(errorPayload?.message)
      ? errorPayload.message.join(' ')
      : errorPayload?.message;
    throw new Error(normalizeApiErrorMessage(message ?? 'No se pudo subir la foto.', response.status));
  }

  return (await response.json()) as { id: string };
}

async function fetchWithTimeout(
  url: string,
  options: Parameters<typeof fetch>[1],
  timeoutMs = apiRequestTimeoutMs,
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (requestError) {
    if (requestError instanceof Error && requestError.name === 'AbortError') {
      throw new Error('La conexión tardó demasiado. Verifica internet e intenta nuevamente.');
    }
    throw requestError;
  } finally {
    clearTimeout(timeout);
  }
}

function assertApiOrigin(apiUrl: string, expectedOrigin?: string) {
  if (!expectedOrigin || !hasExactApiOrigin(apiUrl, expectedOrigin)) {
    throw new Error('La solicitud fue bloqueada porque el origen del API no coincide con la sesión.');
  }
}

async function getStoredAccessToken(apiUrl: string, expectedOrigin: string) {
  const storedSession = await readStoredSession();
  if (
    storedSession?.apiOrigin !== expectedOrigin ||
    storedSession.apiUrl !== apiUrl ||
    !hasExactApiOrigin(storedSession.apiUrl, expectedOrigin)
  ) {
    return null;
  }
  return storedSession.accessToken;
}

async function persistStoredSession(
  apiUrl: string,
  apiOrigin: string,
  session: AuthResponse,
) {
  assertApiOrigin(apiUrl, apiOrigin);
  const storedSession: StoredSession = {
    apiUrl,
    apiOrigin,
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
  };
  await SecureStore.setItemAsync(sessionKey, JSON.stringify(storedSession));
}

async function readStoredSession(): Promise<StoredSession | null> {
  const rawSession = await SecureStore.getItemAsync(sessionKey);
  if (!rawSession) return null;

  try {
    const session = JSON.parse(rawSession) as Partial<StoredSession>;
    if (
      typeof session.apiUrl !== 'string' ||
      typeof session.apiOrigin !== 'string' ||
      typeof session.accessToken !== 'string' ||
      typeof session.refreshToken !== 'string' ||
      !hasExactApiOrigin(session.apiUrl, session.apiOrigin)
    ) {
      throw new Error('Sesión almacenada inválida.');
    }
    return session as StoredSession;
  } catch {
    await SecureStore.deleteItemAsync(sessionKey);
    return null;
  }
}

async function restoreStoredSession(configuration: typeof apiConfiguration) {
  await Promise.all([
    SecureStore.deleteItemAsync(legacyAccessTokenKey),
    SecureStore.deleteItemAsync(legacyRefreshTokenKey),
  ]);
  if (!configuration.apiOrigin) return null;

  const storedSession = await readStoredSession();
  if (!storedSession) return null;
  if (
    storedSession.apiOrigin !== configuration.apiOrigin ||
    storedSession.apiUrl !== configuration.apiUrl
  ) {
    await clearStoredSession(storedSession.apiOrigin);
    return null;
  }
  return storedSession;
}

async function clearStoredSession(expectedOrigin?: string) {
  if (expectedOrigin) {
    const storedSession = await readStoredSession();
    if (storedSession && storedSession.apiOrigin !== expectedOrigin) return;
  }
  await SecureStore.deleteItemAsync(sessionKey);
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.harborDeep },
  keyboardView: { flex: 1 },
  appShell: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 76 },
  content: { width: '100%', alignSelf: 'center', gap: 14 },
  contentTablet: { maxWidth: 1080, paddingHorizontal: 20 },
  header: { paddingTop: 2, gap: 10 },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  seal: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A2923',
    overflow: 'hidden',
  },
  sealLogo: { width: '100%', height: '100%' },
  headerCopy: { flex: 1, minWidth: 100 },
  kicker: { color: colors.kelp, fontSize: 11, lineHeight: 16, fontWeight: '800', letterSpacing: 0.7 },
  title: { color: colors.salt, fontSize: 27, lineHeight: 31, fontWeight: '800', letterSpacing: -0.45 },
  subtitle: { color: colors.saltMuted, fontSize: 13, lineHeight: 18 },
  themeToggle: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 12,
    backgroundColor: colors.petrol,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  themeTogglePressed: { backgroundColor: colors.petrolPressed, borderColor: colors.coral },
  queueBadge: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.coral,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  queueBadgeText: { color: colors.ink, fontSize: 12, lineHeight: 16, fontWeight: '900', textAlign: 'center' },
  syncContent: { gap: 12 },
  syncCount: { color: colors.saltMuted, fontSize: 15, lineHeight: 23 },
  authLayout: { width: '100%', alignItems: 'center', paddingTop: 8 },
  authPrimary: { width: '100%', maxWidth: 560 },
  stackLayout: { flexDirection: 'column' },
  card: {
    backgroundColor: colors.petrol,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 18,
  },
  cardCompact: { padding: 15 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  cardCode: { color: colors.coral, fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.65 },
  cardHeadingRule: { width: 16, height: 1, backgroundColor: colors.lineStrong },
  cardTitle: { flex: 1, color: colors.salt, fontSize: 19, lineHeight: 25, fontWeight: '700' },
  cardBody: { marginTop: 16, gap: 13 },
  bodyText: { color: colors.saltMuted, fontSize: 15, lineHeight: 23 },
  helpText: { color: colors.kelp, fontSize: 14, lineHeight: 21 },
  demoAccess: {
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 14,
    backgroundColor: colors.harborDeep,
    padding: 12,
    gap: 10,
  },
  demoAccessHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  demoAccessTitleGroup: { flex: 1, gap: 2 },
  demoAccessEyebrow: {
    color: colors.coral,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  demoAccessTitle: { color: colors.salt, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  demoBadge: {
    borderWidth: 1,
    borderColor: colors.kelpDeep,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  demoBadgeText: {
    color: colors.kelp,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  demoAccountList: { gap: 8 },
  demoAccount: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 11,
    backgroundColor: colors.petrol,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 3,
  },
  demoAccountPressed: { borderColor: colors.coral, backgroundColor: colors.petrolRaised },
  demoAccountHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  demoAccountIdentity: { flex: 1 },
  demoAccountRole: { color: colors.salt, fontSize: 13, lineHeight: 18, fontWeight: '800' },
  demoAccountScope: { color: colors.kelp, fontSize: 11, lineHeight: 15 },
  demoUseBadge: {
    borderRadius: 999,
    backgroundColor: colors.harbor,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  demoUseBadgeText: {
    color: colors.coral,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  demoCredential: {
    color: colors.saltMuted,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  demoAccessNote: { color: colors.kelp, fontSize: 11, lineHeight: 16 },
  adminNotice: {
    borderLeftWidth: 2,
    borderLeftColor: colors.kelpDeep,
    paddingLeft: 12,
    paddingVertical: 4,
    gap: 4,
  },
  adminNoticeTitle: { color: colors.saltMuted, fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.7 },
  serviceNotice: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.trafficRed,
    borderRadius: 12,
    backgroundColor: colors.harbor,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  serviceNoticeText: { flex: 1, color: colors.saltMuted, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  fieldGroup: { gap: 7 },
  fieldLabel: { color: colors.saltMuted, fontSize: 13, lineHeight: 19, fontWeight: '700' },
  workerOptions: { gap: 8 },
  workerOption: {
    minHeight: 58,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 12,
    backgroundColor: colors.harborDeep,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3,
  },
  workerOptionActive: { borderColor: colors.coral, backgroundColor: colors.petrolRaised },
  workerName: { color: colors.salt, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  workerEmail: { color: colors.kelp, fontSize: 13, lineHeight: 18 },
  inlineNotice: { gap: 9, borderLeftWidth: 2, borderLeftColor: colors.coral, paddingLeft: 11 },
  input: {
    minHeight: 48,
    backgroundColor: colors.harborDeep,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 11,
    color: colors.salt,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 16,
  },
  inputMultiline: { minHeight: 92 },
  fieldGrid: { flexDirection: 'row', gap: 12 },
  flexField: { flex: 1, minWidth: 0 },
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCompact: { minHeight: 48, paddingHorizontal: 13, paddingVertical: 8 },
  buttonPrimary: { backgroundColor: colors.coral, borderColor: colors.coral },
  buttonSecondary: { backgroundColor: colors.petrolRaised, borderColor: colors.lineStrong },
  buttonQuiet: { backgroundColor: 'transparent', borderColor: colors.line },
  buttonDisabled: { opacity: 0.42 },
  buttonText: { fontSize: 14, lineHeight: 19, fontWeight: '700', textAlign: 'center' },
  buttonTextPrimary: { color: colors.ink },
  buttonTextSecondary: { color: colors.salt },
  buttonPendingContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  sessionMeta: { flexDirection: 'row', gap: 16, alignItems: 'center', flexWrap: 'wrap' },
  sessionIdentity: { flex: 1, minWidth: 200, gap: 3 },
  sessionCompany: { color: colors.saltMuted, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  sessionEmail: { color: colors.kelp, fontSize: 13, lineHeight: 18 },
  sessionActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  modeNavigation: {
    flexDirection: 'row',
    gap: 4,
    backgroundColor: colors.petrol,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 7,
    paddingBottom: 7,
    paddingHorizontal: 8,
    boxShadow: '0 -8px 24px rgba(7, 20, 16, 0.08)',
  },
  modeButton: {
    flex: 1,
    minHeight: 56,
    borderRadius: 14,
    paddingVertical: 5,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  modeButtonActive: { backgroundColor: colors.petrolRaised },
  modeIconShell: { width: 32, height: 25, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
  modeIconShellActive: { backgroundColor: colors.harbor },
  modeLabel: { color: colors.saltMuted, fontSize: 10, lineHeight: 14, fontWeight: '700', textAlign: 'center' },
  modeLabelActive: { color: colors.coral },
  modeStack: { gap: 14 },
  modeHeading: { paddingHorizontal: 2, paddingVertical: 8, gap: 5 },
  modeTitle: { color: colors.salt, fontSize: 27, lineHeight: 33, fontWeight: '800', letterSpacing: -0.4 },
  modeDescription: { color: colors.saltMuted, fontSize: 15, lineHeight: 23, maxWidth: 680 },
  overviewHero: {
    gap: 16,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    backgroundColor: colors.harbor,
    padding: 18,
  },
  overviewHeroTablet: { flexDirection: 'row', alignItems: 'stretch' },
  overviewHeroCopy: { flex: 1.6, minWidth: 0, gap: 6, justifyContent: 'center' },
  overviewTitle: { color: colors.salt, fontSize: 29, lineHeight: 35, fontWeight: '800', letterSpacing: -0.5 },
  custodyStamp: {
    flex: 0.8,
    minWidth: 240,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 14,
    backgroundColor: colors.petrol,
    padding: 16,
    gap: 8,
    justifyContent: 'center',
  },
  custodyCompany: { color: colors.salt, fontSize: 18, lineHeight: 24, fontWeight: '800' },
  custodyMeta: { color: colors.kelp, fontSize: 12, lineHeight: 18 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metricGridTablet: { flexDirection: 'row', flexWrap: 'wrap' },
  metricCard: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 145,
    minHeight: 110,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: colors.petrol,
    padding: 14,
    gap: 8,
    justifyContent: 'space-between',
  },
  metricCardTablet: { flexBasis: '31%', minWidth: 240 },
  metricHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  metricIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 11,
    backgroundColor: colors.harbor,
  },
  metricMarker: { width: 26, height: 3, borderRadius: 2 },
  metricLabel: { color: colors.kelp, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  metricValue: { color: colors.salt, fontSize: 30, lineHeight: 35, fontWeight: '800', fontVariant: ['tabular-nums'] },
  activeLotSummary: { gap: 14 },
  activeLotSummaryTablet: { flexDirection: 'row', alignItems: 'flex-start' },
  activeLotPrimary: { flex: 1, minWidth: 220, gap: 5 },
  activeLotFacts: { flex: 1.5, minWidth: 0, gap: 9 },
  activeLotCompany: { color: colors.salt, fontSize: 19, lineHeight: 25, fontWeight: '800' },
  activeLotSpecies: { color: colors.saltMuted, fontSize: 14, lineHeight: 20, fontStyle: 'italic' },
  quickActionGrid: { gap: 10 },
  quickActionGridTablet: { flexDirection: 'row' },
  quickAction: {
    flex: 1,
    minHeight: 142,
    minWidth: 0,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 14,
    backgroundColor: colors.petrol,
    padding: 15,
    gap: 6,
  },
  quickActionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quickActionIcon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 12,
    backgroundColor: colors.harbor,
  },
  quickActionCode: { color: colors.coral, fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.6 },
  quickActionTitle: { color: colors.salt, fontSize: 17, lineHeight: 23, fontWeight: '800' },
  quickActionDescription: { flex: 1, color: colors.kelp, fontSize: 14, lineHeight: 20 },
  quickActionLink: { color: colors.coral, fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.35 },
  quickActionLinkRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  workflowRail: {
    flexDirection: 'row',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: colors.petrol,
    padding: 4,
  },
  workflowStep: {
    flex: 1,
    minHeight: 54,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 10,
    paddingHorizontal: 5,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  workflowStepActive: { borderColor: colors.lineStrong, backgroundColor: colors.petrolRaised },
  workflowStepDisabled: { opacity: 0.38 },
  workflowNumber: { color: colors.kelp, fontSize: 10, lineHeight: 13, fontWeight: '800', letterSpacing: 0.45 },
  workflowNumberActive: { color: colors.coral },
  workflowLabel: { color: colors.saltMuted, fontSize: 11, lineHeight: 16, fontWeight: '700' },
  workflowLabelActive: { color: colors.salt },
  pressedOpacity: { opacity: 0.72 },
  lotCard: {
    minHeight: 108,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: colors.petrol,
    padding: 14,
    gap: 7,
  },
  lotCardActive: { borderColor: colors.coral, backgroundColor: colors.petrolRaised },
  lotCardPressed: { backgroundColor: colors.petrolPressed },
  lotPickerGrid: { gap: 10 },
  lotPickerGridTablet: { flexDirection: 'row', flexWrap: 'wrap' },
  lotPickerItem: { width: '100%' },
  lotPickerItemTablet: { flexBasis: '48%', flexGrow: 1, minWidth: 300 },
  lotHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lotTitle: { flex: 1, color: colors.salt, fontSize: 18, lineHeight: 22, fontWeight: '800', letterSpacing: 0.4 },
  lotCompany: { color: colors.saltMuted, fontSize: 14, lineHeight: 19 },
  selectionBox: { borderWidth: 1, borderColor: colors.lineStrong, borderRadius: 14, paddingHorizontal: 9, paddingVertical: 5 },
  selectionBoxActive: { borderColor: colors.coral },
  selectionBoxText: { color: colors.saltMuted, fontSize: 10, lineHeight: 14, fontWeight: '800', letterSpacing: 0.45 },
  lotDataRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  lotMeta: { color: colors.kelp, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  lotCountRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 3 },
  lotCount: { color: colors.saltMuted, fontSize: 11, lineHeight: 15, fontWeight: '700', letterSpacing: 0.25, fontVariant: ['tabular-nums'] },
  destination: { color: colors.saltMuted, fontSize: 11, lineHeight: 16, letterSpacing: 0.35 },
  selectedLotStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingBottom: 10,
  },
  selectedLotLabel: { color: colors.kelp, fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.55 },
  selectedLotValue: { flexShrink: 1, color: colors.salt, fontSize: 15, fontWeight: '800', textAlign: 'right' },
  cameraWrapper: { gap: 12 },
  cameraFrame: { width: '100%', maxWidth: 720, alignSelf: 'center', aspectRatio: 4 / 3, position: 'relative', overflow: 'hidden', borderRadius: 14, borderWidth: 1, borderColor: colors.lineStrong },
  camera: { flex: 1 },
  cameraGuide: { position: 'absolute', top: '5%', left: '16%', width: '68%', aspectRatio: 1, borderWidth: 1, borderColor: colors.saltMuted },
  cameraModal: { flex: 1, backgroundColor: colors.harborDeep },
  cameraFullscreen: { ...StyleSheet.absoluteFill },
  cameraReviewImage: { ...StyleSheet.absoluteFill, resizeMode: 'cover' },
  cameraContrastLayer: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(5, 20, 20, 0.2)' },
  cameraGuideFullscreen: {
    position: 'absolute',
    top: '21%',
    left: '9%',
    width: '82%',
    aspectRatio: 1,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.86)',
    borderStyle: 'dashed',
  },
  cameraTopBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18 },
  cameraLiveBadge: {
    position: 'absolute',
    bottom: 110,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  cameraLiveBadgeText: {
    color: '#FFFFFF',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  cameraCloseButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(5, 20, 20, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  cameraTopCopy: { flex: 1, gap: 2 },
  cameraTopTitle: { color: colors.salt, fontSize: 17, lineHeight: 22, fontWeight: '800' },
  cameraTopText: { color: 'rgba(255, 255, 255, 0.84)', fontSize: 12, lineHeight: 17, fontWeight: '600' },
  cameraBottomDock: { marginTop: 'auto', paddingHorizontal: 22, alignItems: 'center' },
  cameraShutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(5, 20, 20, 0.36)',
  },
  cameraShutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.salt },
  cameraReviewActions: { width: '100%', flexDirection: 'row', gap: 10 },
  cameraActionButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
  },
  cameraSecondaryAction: { borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.65)', backgroundColor: 'rgba(5, 20, 20, 0.56)' },
  cameraPrimaryAction: { backgroundColor: colors.coral },
  cameraSecondaryActionText: { color: colors.salt, fontSize: 13, lineHeight: 18, fontWeight: '800' },
  cameraPrimaryActionText: { color: colors.harborDeep, fontSize: 13, lineHeight: 18, fontWeight: '800' },
  photoActionsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  photoProof: { gap: 12 },
  previewImage: { width: '100%', maxWidth: 720, alignSelf: 'center', aspectRatio: 4 / 3, borderRadius: 14, backgroundColor: colors.harborDeep, resizeMode: 'cover' },
  mlPanel: {
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 14,
    backgroundColor: colors.petrolRaised,
    padding: 14,
    gap: 8,
  },
  mlPanelHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mlPanelCopy: { flex: 1, minWidth: 0, gap: 2 },
  mlPanelCode: { color: colors.coral, fontSize: 10, lineHeight: 14, fontWeight: '800', letterSpacing: 0.55 },
  mlPanelTitle: { color: colors.salt, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  mlPanelText: { color: colors.saltMuted, fontSize: 13, lineHeight: 19 },
  mlSignal: { width: 10, height: 10, borderRadius: 5 },
  mlStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mlStat: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    color: colors.kelp,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontVariant: ['tabular-nums'],
  },
  confirmationRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  confirmationMark: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.kelp },
  confirmationText: { flex: 1, color: colors.saltMuted, fontSize: 11, lineHeight: 16, fontWeight: '800', letterSpacing: 0.4 },
  switchRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingVertical: 7,
  },
  switchCopy: { flex: 1, minWidth: 0 },
  switchLabel: { color: colors.salt, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  switchDescription: { color: colors.kelp, fontSize: 14, lineHeight: 20, marginTop: 2 },
  declarationField: {
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingVertical: 7,
    gap: 5,
  },
  declarationOptions: { flexDirection: 'row', gap: 8, marginTop: 5 },
  declarationOption: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  declarationOptionActive: { borderColor: colors.coral, backgroundColor: colors.petrolRaised },
  declarationOptionDisabled: { opacity: 0.35 },
  declarationOptionText: { color: colors.saltMuted, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  declarationOptionTextActive: { color: colors.salt },
  declarationRequired: { color: colors.coral, fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.45 },
  evidenceNotice: {
    backgroundColor: colors.harbor,
    borderLeftWidth: 3,
    borderLeftColor: colors.kelp,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  evidenceNoticeTitle: { color: colors.saltMuted, fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.5 },
  evidenceNoticeText: { color: colors.kelp, fontSize: 14, lineHeight: 21 },
  evidenceNoticeVersion: { color: colors.saltMuted, fontSize: 11, lineHeight: 16, fontWeight: '700' },
  readOnlyNotice: { backgroundColor: colors.petrol, borderWidth: 1, borderColor: colors.kelpDeep, borderRadius: 14, padding: 16, gap: 6 },
  readOnlyCode: { color: colors.kelp, fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.6 },
  readOnlyTitle: { color: colors.salt, fontSize: 18, lineHeight: 24, fontWeight: '700' },
  manifestTable: { borderTopWidth: 1, borderTopColor: colors.lineStrong },
  manifestRow: { flexDirection: 'row', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 10 },
  manifestLabel: { flex: 1, color: colors.kelp, fontSize: 12, lineHeight: 18, fontWeight: '700' },
  manifestValue: { flex: 1.2, color: colors.salt, fontSize: 14, lineHeight: 20, fontWeight: '700', textAlign: 'right' },
  resultRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 11 },
  resultCopy: { flex: 1, minWidth: 0, gap: 3 },
  resultMarket: { color: colors.salt, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  resultReason: { color: colors.saltMuted, fontSize: 14, lineHeight: 20 },
  traceMeta: { color: colors.kelp, fontSize: 12, lineHeight: 17 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 16, paddingHorizontal: 9, paddingVertical: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  resultStatus: { fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.35 },
  marketRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 10 },
  marketGrid: { gap: 10 },
  marketGridTablet: { flexDirection: 'row', flexWrap: 'wrap' },
  marketRuleCard: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: colors.harbor,
    padding: 14,
    gap: 10,
  },
  marketRuleCardTablet: { flexBasis: '48%', flexGrow: 1, minWidth: 320 },
  marketRuleHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  marketCopy: { flex: 1, minWidth: 0 },
  marketLabel: { color: colors.salt, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  marketName: { color: colors.kelp, fontSize: 14, lineHeight: 20 },
  marketValue: { color: colors.saltMuted, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  marketNotes: { color: colors.saltMuted, fontSize: 14, lineHeight: 20, fontStyle: 'italic' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  statusBadge: {
    minHeight: 28,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusBadgeText: { fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.2 },
  factGrid: { gap: 9 },
  factGridTablet: { flexDirection: 'row', flexWrap: 'wrap' },
  factTile: {
    minHeight: 82,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.harbor,
    padding: 12,
    gap: 7,
    justifyContent: 'space-between',
  },
  factTileTablet: { flexBasis: '23%', flexGrow: 1, minWidth: 190 },
  factValue: { color: colors.salt, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  infoRow: { borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 10, gap: 5 },
  infoLabel: { color: colors.kelp, fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.55 },
  infoValue: { color: colors.salt, fontSize: 14, lineHeight: 21, flexWrap: 'wrap' },
  traceEntry: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.harbor,
    padding: 14,
    gap: 10,
  },
  recordHeading: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  recordHeadingCopy: { flex: 1, minWidth: 190, gap: 3 },
  recordTitle: { color: colors.salt, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  dossierTwinGrid: { gap: 16 },
  dossierTwinGridTablet: { flexDirection: 'row', alignItems: 'flex-start' },
  dossierTwinItem: { flex: 1, minWidth: 0 },
  reportActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  reportActionButton: { flexGrow: 1, flexBasis: 180, minWidth: 160 },
  unanchoredPanel: {
    borderWidth: 1,
    borderColor: colors.trafficYellow,
    borderRadius: 12,
    backgroundColor: colors.harbor,
    padding: 12,
    gap: 9,
  },
  inlineWarning: {
    borderWidth: 1,
    borderColor: colors.trafficYellow,
    borderRadius: 10,
    backgroundColor: colors.harbor,
    padding: 12,
  },
  analysisEntry: {
    borderLeftWidth: 2,
    borderLeftColor: colors.kelpDeep,
    paddingLeft: 11,
    gap: 9,
  },
  analysisTitle: { color: colors.coral, fontSize: 11, lineHeight: 16, fontWeight: '800', letterSpacing: 0.5 },
  warningText: { color: colors.coral, fontSize: 14, lineHeight: 20 },
  monoText: { fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }), fontSize: 12 },
  qrFrame: { alignSelf: 'center', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: 14, backgroundColor: colors.harbor, padding: 12 },
  qrImage: { width: 176, height: 176, backgroundColor: '#FFFFFF' },
  qrCaption: { color: colors.kelp, fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.45 },
  emptyText: { color: colors.kelp, fontSize: 14, lineHeight: 21 },
  toastLayer: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 1000,
    alignItems: 'center',
  },
  toast: {
    width: '100%',
    maxWidth: 560,
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    backgroundColor: colors.petrolRaised,
    paddingHorizontal: 11,
    paddingVertical: 9,
    boxShadow: '0 10px 30px rgba(7, 20, 16, 0.22)',
  },
  toastIcon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 12,
    backgroundColor: colors.harbor,
  },
  toastText: { flex: 1, color: colors.salt, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  toastDismiss: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  footer: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14, gap: 3 },
  footerMark: { color: colors.kelp, fontSize: 11, lineHeight: 15, fontWeight: '800', letterSpacing: 0.5 },
  footerText: { color: colors.saltMuted, fontSize: 14, lineHeight: 20 },
  });
}
