import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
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
import { hasExactApiOrigin, resolveApiConfiguration } from './src/api-config';
import { getInferenceAvailability } from './src/ml/inference';

type Role = 'ADMIN' | 'SUPERVISOR' | 'IMPORTER';
type AuthenticatedMode = 'inspection' | 'health' | 'evidence';
type InspectionStage = 'lot' | 'photo' | 'findings' | 'review';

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
  } | null;
};

type Lot = {
  id: string;
  batchCode: string;
  weightKg: number;
  species: string;
  status: string;
  destinationPort: string | null;
  company: {
    id: string;
    name: string;
  };
};

type MarketRule = {
  id: string;
  market: string;
  name: string;
  maxMetabisulfitePpm: number | null;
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
  qrImageUrl: string | null;
  publicReportUrl?: string;
};

type AnchorResponse = {
  id: string;
  method: string;
  signature: string | null;
  txHash: string | null;
  txUrl: string | null;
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

const colors = {
  harbor: '#031F24',
  harborDeep: '#02171B',
  petrol: '#062E33',
  petrolRaised: '#083A3F',
  petrolPressed: '#0B474B',
  line: '#235158',
  lineStrong: '#3A6868',
  salt: '#F2EBDD',
  saltMuted: '#D4D4C5',
  kelp: '#86A18E',
  kelpDeep: '#587665',
  coral: '#E8876A',
  coralPressed: '#D9785E',
  ink: '#112A2C',
  trafficGreen: '#5FA37C',
  trafficYellow: '#D5AE4F',
  trafficRed: '#D86262',
  trafficUnknown: '#9BA6A0',
};

const apiConfiguration = resolveApiConfiguration(
  process.env.EXPO_PUBLIC_API_URL,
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
};
const mobileRefreshPromises = new Map<string, Promise<AuthResponse | null>>();

export default function App() {
  const inferenceAvailability = getInferenceAvailability();
  const cameraRef = useRef<CameraView | null>(null);
  const busyRef = useRef(false);
  const inspectionRequestIdRef = useRef(Crypto.randomUUID());
  const draftPhotoIdRef = useRef<string | null>(null);
  const traceRequestRef = useRef(0);
  const usersRequestRef = useRef(0);
  const [permission, requestPermission] = useCameraPermissions();
  const [isPending, setIsPending] = useState(false);
  const { width } = useWindowDimensions();
  const isCompact = width < 600;

  const [reduceMotion, setReduceMotion] = useState(true);
  const apiUrl = apiConfiguration.apiUrl;
  const [token, setToken] = useState<string | null>(null);
  const [sessionOrigin, setSessionOrigin] = useState<string | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [activeMode, setActiveMode] = useState<AuthenticatedMode>('inspection');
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
  const [showCamera, setShowCamera] = useState(false);
  const [lastInspection, setLastInspection] = useState<InspectionResponse | null>(null);
  const [lastReport, setLastReport] = useState<ReportResponse | null>(null);
  const [lastAnchor, setLastAnchor] = useState<AnchorResponse | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [error, setError] = useState<string | null>(apiConfiguration.error);
  const [success, setSuccess] = useState<string | null>(null);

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

  function runAction(action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setIsPending(true);
    void action().finally(() => {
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
      throw new Error(apiConfiguration.error ?? 'La configuración del API no es válida.');
    }
    if (currentToken && authenticatedOrigin !== apiConfiguration.apiOrigin) {
      throw new Error('La sesión no pertenece al origen configurado del API.');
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
    setError(null);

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
      setError(value.message);
      return;
    }

    setError('Ocurrió un error inesperado. Intenta nuevamente.');
  }

  function clearMessages() {
    setError(null);
    setSuccess(null);
  }

  function resetInspectionDraft() {
    setCapturedPhotoUri(null);
    setShowCamera(false);
    setInspectionForm(defaultInspectionForm);
    inspectionRequestIdRef.current = Crypto.randomUUID();
    draftPhotoIdRef.current = null;
  }

  function resetLotArtifacts() {
    resetInspectionDraft();
    setLastInspection(null);
    setLastReport(null);
    setLastAnchor(null);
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
    }
    clearMessages();
    setSelectedLotId(lotId);
    setInspectionStage('photo');
    void loadLotTrace(lotId);
  }

  function handleModeChange(mode: AuthenticatedMode) {
    if (isPending) return;
    setShowCamera(false);
    setActiveMode(mode);
    if (mode === 'evidence' && selectedLotId) {
      void loadLotTrace(selectedLotId);
    }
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
    setActiveMode('inspection');
    setInspectionStage('lot');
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
      }
    });
  }

  function handleAuth() {
    clearMessages();

    runAction(async () => {
      try {
        if (!apiConfiguration.apiOrigin) {
          throw new Error(apiConfiguration.error ?? 'La configuración del API no es válida.');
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
        setLoginForm((current) => ({ ...current, password: '' }));
        await loadDashboard(response.accessToken, apiConfiguration.apiOrigin);
        setSuccess('Sesión iniciada. Credenciales guardadas en el almacén seguro.');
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

        const result = await cameraRef.current.takePictureAsync({ quality: 0.6 });
        draftPhotoIdRef.current = null;
        setCapturedPhotoUri(result.uri);
        setShowCamera(false);
        setSuccess('Foto capturada. Confirma que el lote y la muestra sean legibles.');
      } catch (captureError) {
        handleError(captureError);
      }
    });
  }

  function handleReviewInspection() {
    clearMessages();
    try {
      buildInspectionPayload(inspectionForm, inspectionRequestIdRef.current);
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
            setSuccess('Sin conexión. La inspección quedó en la cola local para sincronización.');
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
          setSuccess('Inspección manual registrada. El semáforo fue recalculado por el servidor.');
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
          setSuccess(`${synchronized} inspecciones sincronizadas; ${failed} pendientes de reintento.`);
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

          const report = await request<ReportResponse>(
            `/lots/${selectedLotId}/report`,
            token,
            'POST',
          );

          setLastReport(report);
          setLastAnchor(null);
          setSuccess('Reporte creado. Se está registrando el anclaje configurado.');

          try {
            const anchor = await request<AnchorResponse>(
              `/reports/${report.id}/anchor`,
              token,
              'POST',
            );
            setLastAnchor(anchor);
            setSuccess(`Reporte y anclaje creados. Método registrado: ${anchor.method}.`);
          } catch (anchorError) {
            const detail =
              anchorError instanceof Error ? anchorError.message : 'respuesta no reconocida';
            setError(
              `El reporte fue creado y permanece disponible, pero el anclaje falló: ${detail}`,
            );
            setSuccess(null);
          }

          await loadDashboard(token);
          await loadLotTrace(selectedLotId, token);
      } catch (reportError) {
        handleError(reportError);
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
          setSuccess('Registro sanitario agregado. Genera un nuevo reporte para incluir este cambio.');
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
  const stageIndex = inspectionStages.findIndex((stage) => stage.id === inspectionStage);

  function isStageEnabled(stage: InspectionStage) {
    const nextIndex = inspectionStages.findIndex((item) => item.id === stage);
    if (nextIndex === 0) return true;
    if (nextIndex === 1) return Boolean(selectedLot);
    return Boolean(selectedLot && capturedPhotoUri);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.content, width >= 720 ? styles.contentTablet : null]}>
            <AppHeader apiUrl={apiUrl} pendingCount={pendingCount} />

            {error || success ? (
              <MotionPanel key={error ?? success} reduceMotion={reduceMotion}>
                <View
                  style={[styles.message, error ? styles.messageError : styles.messageSuccess]}
                  accessibilityLiveRegion={error ? 'assertive' : 'polite'}
                  accessibilityRole={error ? 'alert' : undefined}
                >
                  <Text style={styles.messageCode}>{error ? 'ATENCIÓN' : 'REGISTRO'}</Text>
                  <Text style={styles.messageText}>{error ?? success}</Text>
                </View>
              </MotionPanel>
            ) : null}

            {!token || !me ? (
              <View style={[styles.authLayout, isCompact ? styles.stackLayout : null]}>
                <View style={styles.authPrimary}>
                  <Card code="ACCESO" title="Ingreso de personal autorizado">
                    <Text style={styles.bodyText}>
                      Usa las credenciales asignadas por tu organización. La sesión se conserva en el
                      almacén seguro del dispositivo.
                    </Text>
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
                      <Text style={styles.adminNoticeTitle}>ALTAS CONTROLADAS</Text>
                      <Text style={styles.helpText}>
                        Las cuentas son creadas por un administrador autorizado. Esta aplicación no
                        registra usuarios ni solicita secretos de arranque.
                      </Text>
                    </View>
                  </Card>
                </View>

                <View style={styles.authSecondary}>
                  <Card
                    code="ENTORNO"
                    title={apiConfiguration.apiOrigin ? 'Conexión configurada' : 'Configuración requerida'}
                  >
                    <InfoRow
                      label="URL base del API"
                      value={apiUrl || 'EXPO_PUBLIC_API_URL no definida'}
                      selectable={Boolean(apiUrl)}
                    />
                    <Text style={styles.helpText}>
                      La URL se fija al compilar mediante EXPO_PUBLIC_API_URL. Una sesión nunca se
                      reutiliza en un origen diferente.
                    </Text>
                  </Card>
                </View>
              </View>
            ) : (
              <>
                <SessionBar
                  me={me}
                  pendingCount={pendingCount}
                  onSync={handleSyncPending}
                  onLogout={handleLogout}
                  isPending={isPending}
                  canWrite={canWrite}
                  reduceMotion={reduceMotion}
                />

                <ModeNavigation
                  activeMode={activeMode}
                  onChange={handleModeChange}
                  reduceMotion={reduceMotion}
                />

                <MotionPanel key={activeMode} reduceMotion={reduceMotion}>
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
                        <Card code="01 / LOTE" title="Selecciona el lote de trabajo">
                          {lots.length === 0 ? (
                            <Text style={styles.emptyText}>
                              No hay lotes disponibles. Deben crearse desde el panel administrativo.
                            </Text>
                          ) : (
                            lots.map((lot) => (
                              <LotCard
                                key={lot.id}
                                lot={lot}
                                selected={selectedLotId === lot.id}
                                onPress={() => handleSelectLot(lot.id)}
                              />
                            ))
                          )}
                          {canWrite && selectedLot ? (
                            <ActionButton
                              label="Continuar a captura"
                              onPress={() => setInspectionStage('photo')}
                              reduceMotion={reduceMotion}
                            />
                          ) : null}
                        </Card>
                      ) : null}

                      {canWrite && inspectionStage === 'photo' ? (
                        <Card code="02 / EVIDENCIA" title="Captura y confirma la fotografía">
                          <SelectedLotStrip lot={selectedLot} />
                          <Text style={styles.helpText}>
                            La cámara solo documenta la muestra. No ejecuta ni simula inferencia.
                          </Text>
                          {!permission ? (
                            <ActivityIndicator color={colors.coral} accessibilityLabel="Consultando permiso de cámara" />
                          ) : permission.granted ? (
                            <>
                              <ActionButton
                                label={showCamera ? 'Cerrar cámara' : capturedPhotoUri ? 'Repetir captura' : 'Abrir cámara'}
                                onPress={() => setShowCamera((current) => !current)}
                                disabled={isPending}
                                variant="secondary"
                                reduceMotion={reduceMotion}
                                accessibilityState={{ expanded: showCamera }}
                              />
                              {showCamera ? (
                                <View style={styles.cameraWrapper}>
                                  <View style={styles.cameraFrame}>
                                    <CameraView ref={cameraRef} style={styles.camera} facing="back" />
                                    <View pointerEvents="none" style={styles.cameraGuide} />
                                  </View>
                                  <ActionButton
                                    label="Capturar fotografía"
                                    onPress={handleCapturePhoto}
                                    isPending={isPending}
                                    reduceMotion={reduceMotion}
                                  />
                                </View>
                              ) : null}
                            </>
                          ) : (
                            <ActionButton
                              label="Permitir acceso a cámara"
                              onPress={() => void requestPermission()}
                              reduceMotion={reduceMotion}
                            />
                          )}

                          {capturedPhotoUri && !showCamera ? (
                            <View style={styles.photoProof}>
                              <Image
                                source={{ uri: capturedPhotoUri }}
                                style={styles.previewImage}
                                accessibilityRole="image"
                                accessibilityLabel={`Fotografía capturada para el lote ${selectedLot?.batchCode ?? ''}`}
                              />
                              <View style={styles.confirmationRow}>
                                <View style={styles.confirmationMark} />
                                <Text style={styles.confirmationText}>CAPTURA LOCAL LISTA PARA CONFIRMACIÓN</Text>
                              </View>
                              <ActionButton
                                label="Confirmar foto y continuar"
                                onPress={() => setInspectionStage('findings')}
                                reduceMotion={reduceMotion}
                              />
                            </View>
                          ) : null}
                        </Card>
                      ) : null}

                      {canWrite && inspectionStage === 'findings' ? (
                        <Card code="03 / MANUAL" title="Registra los hallazgos">
                          <SelectedLotStrip lot={selectedLot} />
                          <EvidenceNotice inferenceReason={inferenceAvailability.reason} />
                          <DeclarationField
                            label="Medición manual de metabisulfito"
                            description="Declara si hubo una medición; no se asumirá un valor por defecto."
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
                          <DeclarationField
                            label="Evaluación visual de WSSV"
                            description="Declara si se realizó la evaluación manual de la muestra."
                            value={inspectionForm.wssvAssessed}
                            trueLabel="Evaluado"
                            falseLabel="No evaluado"
                            onValueChange={(value) =>
                              setInspectionForm((current) => ({
                                ...current,
                                wssvAssessed: value,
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
                                description="Esta observación manual no equivale a confirmación de laboratorio."
                                value={inspectionForm.wssvDetected}
                                trueLabel="Detectado"
                                falseLabel="No detectado"
                                onValueChange={(value) =>
                                  setInspectionForm((current) => ({
                                    ...current,
                                    wssvDetected: value,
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
                                      }))
                                    }
                                    keyboardType="numeric"
                                  />
                                </View>
                              </View>
                            </>
                          ) : null}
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
                              ['Fuente', 'MANUAL · NO VERIFICADA'],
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
                                'WSSV observado',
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
                                'Lesiones',
                                inspectionForm.wssvAssessed === null
                                  ? 'SIN DECLARAR'
                                  : inspectionForm.wssvAssessed
                                    ? inspectionForm.wssvLesionCount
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
                        title="Evidencia y reporte"
                        description="Consulta criterios, resultados y comprobantes sin confundir observación manual con validación."
                      />
                      <Card code="LOTE / TRAZA" title="Selecciona el expediente">
                        {lots.length === 0 ? (
                          <Text style={styles.emptyText}>No hay lotes disponibles para consulta.</Text>
                        ) : (
                          lots.map((lot) => (
                            <LotCard
                              key={lot.id}
                              lot={lot}
                              selected={selectedLotId === lot.id}
                              onPress={() => handleSelectLot(lot.id)}
                            />
                          ))
                        )}
                      </Card>
                      <Card code="MERCADOS" title="Criterios configurados">
                        {marketRules.length === 0 ? (
                          <Text style={styles.emptyText}>No hay reglas de mercado disponibles.</Text>
                        ) : (
                          marketRules.map((rule) => (
                            <View key={rule.id} style={styles.marketRow}>
                              <View style={styles.marketCopy}>
                                <Text style={styles.marketLabel}>{rule.market}</Text>
                                <Text style={styles.marketName}>{rule.name}</Text>
                              </View>
                              <Text style={styles.marketValue}>
                                {rule.maxMetabisulfitePpm ?? 'N/D'} ppm
                              </Text>
                            </View>
                          ))
                        )}
                        <Text style={styles.helpText}>
                          Estos valores reflejan la configuración recibida del servidor; no constituyen
                          por sí solos verificación regulatoria ni analítica.
                        </Text>
                      </Card>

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
                        />
                      ) : null}

                      <Card code="REPORTE" title="Snapshot verificable">
                        <SelectedLotStrip lot={selectedLot} />
                        {canWrite ? (
                          <ActionButton
                            label="Generar reporte del lote"
                            onPress={handleGenerateReport}
                            isPending={isPending}
                            reduceMotion={reduceMotion}
                          />
                        ) : (
                          <Text style={styles.helpText}>
                            Tu rol permite consultar evidencia, pero no generar nuevos reportes.
                          </Text>
                        )}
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
                            {lastReport.qrImageUrl ? (
                              <View style={styles.qrFrame}>
                                <Image
                                  source={{ uri: lastReport.qrImageUrl }}
                                  style={styles.qrImage}
                                  accessibilityRole="image"
                                  accessibilityLabel="Código QR del reporte público"
                                />
                                <Text style={styles.qrCaption}>ENLACE PÚBLICO DEL SNAPSHOT</Text>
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
                              <InfoRow label="Explorador" value={lastAnchor.txUrl} selectable />
                            ) : null}
                          </Card>
                        </MotionPanel>
                      ) : null}
                    </View>
                  ) : null}
                </MotionPanel>
              </>
            )}

            <View style={styles.footer}>
              <Text style={styles.footerMark}>PRISTINO / INSTRUMENTO DE CAMPO</Text>
              <Text style={styles.footerText}>La evidencia manual permanece identificada como no verificada.</Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function AppHeader({ apiUrl, pendingCount }: { apiUrl: string; pendingCount: number }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerTop}>
        <View style={styles.seal} accessible accessibilityLabel="Pristino, control de inspección">
          <Text style={styles.sealText}>PR</Text>
        </View>
        <View style={styles.headerCopy}>
          <Text style={styles.kicker}>CONTROL DE INSPECCIÓN / CAMPO</Text>
          <Text style={styles.title}>Pristino</Text>
          <Text style={styles.subtitle}>Manifiesto sanitario de camarón</Text>
        </View>
      </View>
      <View style={styles.manifestRule} />
      <View style={styles.environmentBar}>
        <View style={styles.environmentCell}>
          <Text style={styles.environmentLabel}>ENTORNO ACTIVO</Text>
          <Text style={styles.environmentValue} selectable>
            {apiUrl || 'NO CONFIGURADO'}
          </Text>
        </View>
        <View style={styles.queueCell}>
          <Text style={styles.environmentLabel}>COLA LOCAL</Text>
          <Text style={styles.queueValue}>{String(pendingCount).padStart(2, '0')}</Text>
        </View>
      </View>
    </View>
  );
}

function SessionBar({
  me,
  pendingCount,
  onSync,
  onLogout,
  isPending,
  canWrite,
  reduceMotion,
}: {
  me: User;
  pendingCount: number;
  onSync: () => void;
  onLogout: () => void;
  isPending: boolean;
  canWrite: boolean;
  reduceMotion: boolean;
}) {
  return (
    <Card code={`SESIÓN / ${me.role}`} title={me.name} compact>
      <View style={styles.sessionMeta}>
        <View style={styles.sessionIdentity}>
          <Text style={styles.sessionCompany}>{me.company?.name ?? 'Sin empresa asignada'}</Text>
          <Text style={styles.sessionEmail} selectable>{me.email}</Text>
        </View>
        <View style={styles.sessionActions}>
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
          ) : null}
          <ActionButton
            label="Cerrar sesión"
            onPress={onLogout}
            disabled={isPending}
            variant="quiet"
            compact
            reduceMotion={reduceMotion}
          />
        </View>
      </View>
    </Card>
  );
}

function ModeNavigation({
  activeMode,
  onChange,
  reduceMotion,
}: {
  activeMode: AuthenticatedMode;
  onChange: (mode: AuthenticatedMode) => void;
  reduceMotion: boolean;
}) {
  const modes: Array<{ id: AuthenticatedMode; code: string; label: string }> = [
    { id: 'inspection', code: '01', label: 'Inspección' },
    { id: 'health', code: '02', label: 'Sanidad' },
    { id: 'evidence', code: '03', label: 'Evidencia' },
  ];

  return (
    <View style={styles.modeNavigation} accessibilityRole="tablist">
      {modes.map((mode) => (
        <ScalePressable
          key={mode.id}
          style={[styles.modeButton, activeMode === mode.id ? styles.modeButtonActive : null]}
          onPress={() => onChange(mode.id)}
          reduceMotion={reduceMotion}
          accessibilityRole="tab"
          accessibilityLabel={mode.label}
          accessibilityState={{ selected: activeMode === mode.id }}
        >
          <Text style={styles.modeCode}>{mode.code}</Text>
          <Text style={[styles.modeLabel, activeMode === mode.id ? styles.modeLabelActive : null]}>
            {mode.label}
          </Text>
        </ScalePressable>
      ))}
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
  return (
    <View style={styles.modeHeading}>
      <Text style={styles.kicker}>{eyebrow}</Text>
      <Text style={styles.modeTitle} accessibilityRole="header">{title}</Text>
      <Text style={styles.modeDescription}>{description}</Text>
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
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchCopy}>
        <Text style={styles.switchLabel}>{label}</Text>
        {description ? <Text style={styles.switchDescription}>{description}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: colors.lineStrong, true: colors.kelpDeep }}
        thumbColor={value ? colors.salt : colors.saltMuted}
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
  onPress,
  isPending = false,
  disabled = false,
  variant = 'primary',
  compact = false,
  reduceMotion,
  accessibilityState,
}: {
  label: string;
  onPress: () => void;
  isPending?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'quiet';
  compact?: boolean;
  reduceMotion: boolean;
  accessibilityState?: { expanded?: boolean };
}) {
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
      accessibilityLabel={label}
      accessibilityState={{ ...accessibilityState, disabled: isDisabled, busy: isPending }}
    >
      {isPending ? (
        <ActivityIndicator
          color={variant === 'primary' ? colors.ink : colors.salt}
          accessibilityLabel="Operación en curso"
        />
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
  return (
    <Pressable
      style={({ pressed }) => [
        styles.lotCard,
        selected ? styles.lotCardActive : null,
        pressed ? styles.lotCardPressed : null,
      ]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={`Lote ${lot.batchCode}, ${lot.company.name}, ${lot.weightKg} kilogramos, ${lot.status}`}
      accessibilityState={{ selected }}
    >
      <View style={styles.lotHeader}>
        <Text style={styles.lotTitle}>{lot.batchCode}</Text>
        <View style={[styles.selectionBox, selected ? styles.selectionBoxActive : null]}>
          <Text style={styles.selectionBoxText}>{selected ? 'ACTIVO' : 'ELEGIR'}</Text>
        </View>
      </View>
      <Text style={styles.lotCompany}>{lot.company.name}</Text>
      <View style={styles.lotDataRow}>
        <Text style={styles.lotMeta}>{lot.weightKg.toLocaleString('es-EC')} KG</Text>
        <Text style={styles.lotMeta}>{lot.species}</Text>
        <Text style={styles.lotMeta}>{lot.status}</Text>
      </View>
      {lot.destinationPort ? (
        <Text style={styles.destination}>DESTINO / {lot.destinationPort}</Text>
      ) : null}
    </Pressable>
  );
}

function SelectedLotStrip({ lot }: { lot: Lot | null }) {
  return (
    <View style={styles.selectedLotStrip}>
      <Text style={styles.selectedLotLabel}>LOTE ACTIVO</Text>
      <Text style={styles.selectedLotValue}>{lot?.batchCode ?? 'NO SELECCIONADO'}</Text>
    </View>
  );
}

function EvidenceNotice({ inferenceReason }: { inferenceReason?: string }) {
  return (
    <View style={styles.evidenceNotice}>
      <Text style={styles.evidenceNoticeTitle}>FUENTE / MANUAL NO VERIFICADA</Text>
      <Text style={styles.evidenceNoticeText}>
        {inferenceReason ??
          'La inferencia automatizada no se utiliza en este flujo. Registra únicamente observaciones manuales.'}
      </Text>
    </View>
  );
}

function ReadOnlyNotice() {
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

function ManifestTable({ rows }: { rows: Array<[string, string]> }) {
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
}: {
  trace: LotTrace;
  structuredEvidenceNotice: string | null;
}) {
  const laboratoryEvidence = trace.inspections.flatMap((inspection) =>
    inspection.laboratoryEvidence
      ? [{ inspectionId: inspection.id, evidence: inspection.laboratoryEvidence }]
      : [],
  );

  return (
    <>
      <Card code="HISTORIAL" title={`Inspecciones (${trace.inspections.length})`}>
        {trace.inspections.length === 0 ? (
          <Text style={styles.emptyText}>Este lote aún no tiene inspecciones.</Text>
        ) : (
          trace.inspections.map((inspection) => (
            <View key={inspection.id} style={styles.traceEntry}>
              <InfoRow label="Inspección" value={inspection.id} selectable mono />
              <InfoRow label="Realizada" value={formatDate(inspection.conductedAt)} />
              <InfoRow label="Estado / fuente" value={`${inspection.status} / ${inspection.source}`} />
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
                  ? `${inspection.labResultSource ?? 'FUENTE NO INDICADA'} / ${inspection.labReportRef ?? 'sin referencia'}`
                  : 'Sin confirmación de laboratorio'}
              />
              {inspection.labConfirmed ? (
                <InfoRow
                  label="Analitos resumidos"
                  value={`Metabisulfito: ${formatPpm(inspection.labMetabisulfite)} / WSSV: ${formatBooleanResult(inspection.labWssvResult, 'Detectado', 'No detectado')}`}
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
                  <Text style={styles.analysisTitle}>{analysis.analyte}</Text>
                  <InfoRow label="Resultado" value={formatAnalysisResult(analysis)} />
                  <InfoRow
                    label="Muestra"
                    value={`${analysis.sampleId} / ${analysis.samplePart}${analysis.samplePartDetail ? ` / ${analysis.samplePartDetail}` : ''}`}
                    selectable
                  />
                  <InfoRow
                    label="Método"
                    value={`${analysis.methodType} / ${analysis.methodCode} / ${analysis.methodName}${analysis.methodVersion ? ` / ${analysis.methodVersion}` : ''}`}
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

      <Card code="ESTADOS" title={`Semáforos de mercado (${trace.lotMarketStatuses.length})`}>
        {trace.lotMarketStatuses.length === 0 ? (
          <Text style={styles.emptyText}>No hay estados de mercado calculados para este lote.</Text>
        ) : (
          trace.lotMarketStatuses.map((status) => {
            const tone = getTrafficTone(status.trafficLight);
            return (
              <View key={status.id} style={styles.resultRow}>
                <View style={styles.resultCopy}>
                  <Text style={styles.resultMarket}>{status.market}</Text>
                  <Text style={styles.resultReason}>{status.reason ?? 'Sin razón adicional.'}</Text>
                  <Text style={styles.traceMeta}>Actualizado {formatDate(status.updatedAt)}</Text>
                </View>
                <View style={[styles.statusPill, { borderColor: tone, backgroundColor: `${tone}1F` }]}>
                  <View style={[styles.statusDot, { backgroundColor: tone }]} />
                  <Text style={[styles.resultStatus, { color: tone }]}>{status.trafficLight}</Text>
                </View>
              </View>
            );
          })
        )}
      </Card>

      <Card code="SANIDAD" title={`Registros sanitarios (${trace.workerHealthRecords.length})`}>
        {trace.workerHealthRecords.length === 0 ? (
          <Text style={styles.emptyText}>No hay registros sanitarios vinculados a este lote.</Text>
        ) : (
          trace.workerHealthRecords.map((record) => (
            <View key={record.id} style={styles.traceEntry}>
              <InfoRow label="Operario" value={`${record.worker.name} / ${record.worker.email}`} selectable />
              <InfoRow label="Registrado" value={formatDate(record.recordedAt)} />
              <InfoRow label="Temperatura" value={record.temperature === null ? 'No registrada' : `${record.temperature} °C`} />
              <InfoRow label="Síntomas" value={record.hasSymptoms ? record.symptoms ?? 'Declarados sin descripción' : 'No'} />
              <InfoRow label="Heridas en manos" value={record.hasHandWounds ? record.handWoundsDesc ?? 'Declaradas sin descripción' : 'No'} />
              <InfoRow label="Aptitud" value={record.isFitForWork ? 'APTO' : 'NO APTO'} />
              <InfoRow label="Registrado por" value={`${record.recordedBy.name} / ${record.recordedBy.email}`} />
            </View>
          ))
        )}
      </Card>

      <Card code="REPORTES / ANCLAJES" title={`Snapshots históricos (${trace.reports.length})`}>
        {trace.reports.length === 0 ? (
          <Text style={styles.emptyText}>Este lote aún no tiene reportes.</Text>
        ) : (
          trace.reports.map((report) => (
            <View key={report.id} style={styles.traceEntry}>
              <InfoRow label="Reporte" value={report.id} selectable mono />
              <InfoRow label="Generado" value={formatDate(report.generatedAt)} />
              <InfoRow label="Estado" value={report.supersededAt ? `SUPERSEDIDO / ${formatDate(report.supersededAt)}` : 'VIGENTE'} />
              <InfoRow label="Hash del snapshot" value={report.hash} selectable mono />
              <InfoRow label="Hash del PDF" value={report.pdfHash ?? 'No disponible'} selectable mono />
              {report.blockchainAnchor ? (
                <View style={styles.analysisEntry}>
                  <Text style={styles.analysisTitle}>ANCLAJE / {report.blockchainAnchor.method}</Text>
                  <InfoRow label="Hash de contenido" value={report.blockchainAnchor.contentHash} selectable mono />
                  <InfoRow label="Anclado" value={formatDate(report.blockchainAnchor.anchoredAt)} />
                  <InfoRow
                    label={report.blockchainAnchor.method === 'POLYGON' ? 'Transacción' : 'Firma'}
                    value={report.blockchainAnchor.method === 'POLYGON'
                      ? report.blockchainAnchor.txHash ?? 'No disponible'
                      : report.blockchainAnchor.signature ?? 'No disponible'}
                    selectable
                    mono
                  />
                  {report.blockchainAnchor.txUrl ? (
                    <InfoRow label="Explorador" value={report.blockchainAnchor.txUrl} selectable />
                  ) : null}
                </View>
              ) : (
                <Text style={styles.emptyText}>Sin anclaje asociado.</Text>
              )}
            </View>
          ))
        )}
      </Card>
    </>
  );
}

function InspectionResult({ inspection }: { inspection: InspectionResponse }) {
  return (
    <Card code="RESULTADO" title="Semáforo por mercado">
      <EvidenceNotice />
      {inspection.marketStatuses.map((status) => {
        const tone = getTrafficTone(status.trafficLight);
        return (
          <View key={status.market} style={styles.resultRow}>
            <View style={styles.resultCopy}>
              <Text style={styles.resultMarket}>{status.market}</Text>
              <Text style={styles.resultReason}>
                {status.reason ?? 'El servidor no proporcionó una razón adicional.'}
              </Text>
            </View>
            <View style={[styles.statusPill, { borderColor: tone, backgroundColor: `${tone}1F` }]}>
              <View style={[styles.statusDot, { backgroundColor: tone }]} />
              <Text style={[styles.resultStatus, { color: tone }]}>{status.trafficLight}</Text>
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
  selectable = false,
  mono = false,
}: {
  label: string;
  value: string;
  selectable?: boolean;
  mono?: boolean;
}) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, mono ? styles.monoText : null]} selectable={selectable}>
        {value}
      </Text>
    </View>
  );
}

function getTrafficTone(status: string) {
  const normalized = status.toUpperCase();
  if (normalized === 'GREEN' || normalized === 'VERDE') return colors.trafficGreen;
  if (normalized === 'YELLOW' || normalized === 'AMARILLO') return colors.trafficYellow;
  if (normalized === 'RED' || normalized === 'ROJO') return colors.trafficRed;
  return colors.trafficUnknown;
}

function canRoleWrite(role: Role) {
  return role === 'ADMIN' || role === 'SUPERVISOR';
}

function formatDate(value: string | null) {
  if (!value) return 'No disponible';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('es-EC');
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

  const payload: InspectionPayload = { clientRequestId, source: 'MANUAL' };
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
    if (form.wssvConfidence.trim() === '' || form.wssvLesionCount.trim() === '') {
      throw new Error('Completa la confianza y la cantidad de lesiones observadas.');
    }
    const confidence = Number(form.wssvConfidence);
    const lesionCount = Number(form.wssvLesionCount);
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      throw new Error('La confianza WSSV declarada debe estar entre 0 y 1.');
    }
    if (!Number.isInteger(lesionCount) || lesionCount < 0) {
      throw new Error('La cantidad de lesiones debe ser un entero no negativo.');
    }
    payload.wssvDetected = form.wssvDetected;
    payload.wssvConfidence = confidence;
    payload.wssvLesionCount = lesionCount;
  }

  return payload;
}

function getQueueScope(user: User, apiOrigin: string): QueueScope {
  return { apiOrigin, userId: user.id, companyId: user.companyId };
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Error no reconocido durante la sincronización.';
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
  let response = await fetch(`${apiUrl}${path}`, {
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
      response = await fetch(`${apiUrl}${path}`, {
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
      throw new ApiRequestError(errorPayload.message.join(' '), response.status);
    }

    throw new ApiRequestError(
      errorPayload?.message ?? 'La solicitud no pudo completarse.',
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

  const response = await fetch(`${storedSession.apiUrl}/auth/refresh`, {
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
  const send = (accessToken: string) => {
    const formData = new FormData();
    formData.append(
      'file',
      {
        uri,
        name: `inspection-${Date.now()}.jpg`,
        type: 'image/jpeg',
      } as unknown as Blob,
    );
    return fetch(`${apiUrl}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: formData,
    });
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
    throw new Error(message ?? 'No se pudo subir la foto.');
  }

  return (await response.json()) as { id: string };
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

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.harborDeep },
  keyboardView: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48 },
  content: { width: '100%', alignSelf: 'center', gap: 16 },
  contentTablet: { maxWidth: 920, paddingHorizontal: 20 },
  header: { paddingTop: 4, gap: 14 },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  seal: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2,
    borderColor: colors.coral,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.petrol,
  },
  sealText: { color: colors.salt, fontSize: 19, fontWeight: '900', letterSpacing: 1.5 },
  headerCopy: { flex: 1, minWidth: 0 },
  kicker: { color: colors.kelp, fontSize: 11, fontWeight: '800', letterSpacing: 1.45 },
  title: { color: colors.salt, fontSize: 34, lineHeight: 38, fontWeight: '800', letterSpacing: -0.8 },
  subtitle: { color: colors.saltMuted, fontSize: 14, lineHeight: 20 },
  manifestRule: { height: 1, backgroundColor: colors.lineStrong },
  environmentBar: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.petrol,
  },
  environmentCell: { flex: 1, minWidth: 0, paddingHorizontal: 12, paddingVertical: 10 },
  queueCell: {
    width: 88,
    borderLeftWidth: 1,
    borderLeftColor: colors.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: 'flex-end',
  },
  environmentLabel: { color: colors.kelp, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  environmentValue: { color: colors.saltMuted, fontSize: 12, lineHeight: 18, marginTop: 3 },
  queueValue: {
    color: colors.salt,
    fontSize: 17,
    lineHeight: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  authLayout: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  authPrimary: { flex: 1.25, minWidth: 0 },
  authSecondary: { flex: 0.75, minWidth: 0 },
  stackLayout: { flexDirection: 'column' },
  card: {
    backgroundColor: colors.petrol,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    padding: 16,
  },
  cardCompact: { padding: 14 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardCode: { color: colors.coral, fontSize: 10, fontWeight: '900', letterSpacing: 1.35 },
  cardHeadingRule: { width: 20, height: 1, backgroundColor: colors.lineStrong },
  cardTitle: { flex: 1, color: colors.salt, fontSize: 18, lineHeight: 24, fontWeight: '700' },
  cardBody: { marginTop: 15, gap: 12 },
  bodyText: { color: colors.saltMuted, fontSize: 15, lineHeight: 22 },
  helpText: { color: colors.kelp, fontSize: 13, lineHeight: 20 },
  adminNotice: {
    borderLeftWidth: 2,
    borderLeftColor: colors.kelpDeep,
    paddingLeft: 12,
    paddingVertical: 4,
    gap: 4,
  },
  adminNoticeTitle: { color: colors.saltMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1.3 },
  fieldGroup: { gap: 6 },
  fieldLabel: { color: colors.saltMuted, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  workerOptions: { gap: 7 },
  workerOption: {
    minHeight: 58,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 5,
    backgroundColor: colors.harborDeep,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 2,
  },
  workerOptionActive: { borderColor: colors.coral, backgroundColor: colors.petrolRaised },
  workerName: { color: colors.salt, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  workerEmail: { color: colors.kelp, fontSize: 12, lineHeight: 17 },
  inlineNotice: { gap: 9, borderLeftWidth: 2, borderLeftColor: colors.coral, paddingLeft: 11 },
  input: {
    minHeight: 48,
    backgroundColor: colors.harborDeep,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 5,
    color: colors.salt,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 16,
  },
  inputMultiline: { minHeight: 92 },
  fieldGrid: { flexDirection: 'row', gap: 12 },
  flexField: { flex: 1, minWidth: 0 },
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 5,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCompact: { minHeight: 44, paddingHorizontal: 13, paddingVertical: 8 },
  buttonPrimary: { backgroundColor: colors.coral, borderColor: colors.coral },
  buttonSecondary: { backgroundColor: colors.petrolRaised, borderColor: colors.lineStrong },
  buttonQuiet: { backgroundColor: 'transparent', borderColor: colors.line },
  buttonDisabled: { opacity: 0.42 },
  buttonText: { fontSize: 14, lineHeight: 18, fontWeight: '800', letterSpacing: 0.25, textAlign: 'center' },
  buttonTextPrimary: { color: colors.ink },
  buttonTextSecondary: { color: colors.salt },
  sessionMeta: { flexDirection: 'row', gap: 16, alignItems: 'center', flexWrap: 'wrap' },
  sessionIdentity: { flex: 1, minWidth: 200, gap: 3 },
  sessionCompany: { color: colors.saltMuted, fontSize: 14, fontWeight: '600' },
  sessionEmail: { color: colors.kelp, fontSize: 12 },
  sessionActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  modeNavigation: { flexDirection: 'row', gap: 8 },
  modeButton: {
    flex: 1,
    minHeight: 56,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.harborDeep,
    borderRadius: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  modeButtonActive: { borderColor: colors.coral, backgroundColor: colors.petrol },
  modeCode: { color: colors.kelp, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  modeLabel: { color: colors.saltMuted, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  modeLabelActive: { color: colors.salt },
  modeStack: { gap: 16 },
  modeHeading: { paddingVertical: 6, gap: 4 },
  modeTitle: { color: colors.salt, fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.35 },
  modeDescription: { color: colors.saltMuted, fontSize: 15, lineHeight: 22, maxWidth: 680 },
  workflowRail: { flexDirection: 'row', gap: 6 },
  workflowStep: {
    flex: 1,
    minHeight: 54,
    borderTopWidth: 2,
    borderTopColor: colors.line,
    paddingHorizontal: 5,
    paddingTop: 7,
    justifyContent: 'center',
  },
  workflowStepActive: { borderTopColor: colors.coral, backgroundColor: colors.petrol },
  workflowStepDisabled: { opacity: 0.38 },
  workflowNumber: { color: colors.kelp, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  workflowNumberActive: { color: colors.coral },
  workflowLabel: { color: colors.saltMuted, fontSize: 11, lineHeight: 15, fontWeight: '700' },
  workflowLabelActive: { color: colors.salt },
  pressedOpacity: { opacity: 0.72 },
  lotCard: {
    minHeight: 108,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 5,
    backgroundColor: colors.harborDeep,
    padding: 13,
    gap: 6,
  },
  lotCardActive: { borderColor: colors.coral, backgroundColor: colors.petrolRaised },
  lotCardPressed: { backgroundColor: colors.petrolPressed },
  lotHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lotTitle: { flex: 1, color: colors.salt, fontSize: 18, lineHeight: 22, fontWeight: '800', letterSpacing: 0.4 },
  lotCompany: { color: colors.saltMuted, fontSize: 14, lineHeight: 19 },
  selectionBox: { borderWidth: 1, borderColor: colors.lineStrong, borderRadius: 3, paddingHorizontal: 7, paddingVertical: 5 },
  selectionBoxActive: { borderColor: colors.coral },
  selectionBoxText: { color: colors.saltMuted, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  lotDataRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  lotMeta: { color: colors.kelp, fontSize: 11, lineHeight: 16, fontWeight: '700', textTransform: 'uppercase' },
  destination: { color: colors.saltMuted, fontSize: 10, lineHeight: 15, letterSpacing: 0.75 },
  selectedLotStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingBottom: 10,
  },
  selectedLotLabel: { color: colors.kelp, fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  selectedLotValue: { flexShrink: 1, color: colors.salt, fontSize: 15, fontWeight: '800', textAlign: 'right' },
  cameraWrapper: { gap: 12 },
  cameraFrame: { position: 'relative', overflow: 'hidden', borderRadius: 5, borderWidth: 1, borderColor: colors.lineStrong },
  camera: { height: 320 },
  cameraGuide: { position: 'absolute', top: 24, right: 24, bottom: 24, left: 24, borderWidth: 1, borderColor: colors.saltMuted },
  photoProof: { gap: 12 },
  previewImage: { width: '100%', height: 240, borderRadius: 5, backgroundColor: colors.harborDeep },
  confirmationRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  confirmationMark: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.kelp },
  confirmationText: { flex: 1, color: colors.saltMuted, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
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
  switchLabel: { color: colors.salt, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  switchDescription: { color: colors.kelp, fontSize: 12, lineHeight: 18, marginTop: 2 },
  declarationField: {
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingVertical: 7,
    gap: 5,
  },
  declarationOptions: { flexDirection: 'row', gap: 8, marginTop: 5 },
  declarationOption: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  declarationOptionActive: { borderColor: colors.coral, backgroundColor: colors.petrolRaised },
  declarationOptionDisabled: { opacity: 0.35 },
  declarationOptionText: { color: colors.saltMuted, fontSize: 13, fontWeight: '700' },
  declarationOptionTextActive: { color: colors.salt },
  declarationRequired: { color: colors.coral, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  evidenceNotice: {
    backgroundColor: colors.harborDeep,
    borderLeftWidth: 3,
    borderLeftColor: colors.kelp,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  evidenceNoticeTitle: { color: colors.saltMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  evidenceNoticeText: { color: colors.kelp, fontSize: 13, lineHeight: 19 },
  readOnlyNotice: { backgroundColor: colors.petrol, borderWidth: 1, borderColor: colors.kelpDeep, borderRadius: 5, padding: 16, gap: 6 },
  readOnlyCode: { color: colors.kelp, fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  readOnlyTitle: { color: colors.salt, fontSize: 18, lineHeight: 24, fontWeight: '700' },
  manifestTable: { borderTopWidth: 1, borderTopColor: colors.lineStrong },
  manifestRow: { flexDirection: 'row', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 10 },
  manifestLabel: { flex: 1, color: colors.kelp, fontSize: 11, lineHeight: 17, fontWeight: '700', textTransform: 'uppercase' },
  manifestValue: { flex: 1.2, color: colors.salt, fontSize: 12, lineHeight: 17, fontWeight: '700', textAlign: 'right' },
  resultRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: 11 },
  resultCopy: { flex: 1, minWidth: 0, gap: 3 },
  resultMarket: { color: colors.salt, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  resultReason: { color: colors.saltMuted, fontSize: 13, lineHeight: 19 },
  traceMeta: { color: colors.kelp, fontSize: 11, lineHeight: 16 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 3, paddingHorizontal: 8, paddingVertical: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  resultStatus: { fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  marketRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 10 },
  marketCopy: { flex: 1, minWidth: 0 },
  marketLabel: { color: colors.salt, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  marketName: { color: colors.kelp, fontSize: 12, lineHeight: 18 },
  marketValue: { color: colors.saltMuted, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  infoRow: { borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 10, gap: 5 },
  infoLabel: { color: colors.kelp, fontSize: 10, fontWeight: '800', letterSpacing: 1.1, textTransform: 'uppercase' },
  infoValue: { color: colors.salt, fontSize: 14, lineHeight: 21, flexWrap: 'wrap' },
  traceEntry: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 5,
    backgroundColor: colors.harborDeep,
    padding: 12,
    gap: 10,
  },
  analysisEntry: {
    borderLeftWidth: 2,
    borderLeftColor: colors.kelpDeep,
    paddingLeft: 11,
    gap: 9,
  },
  analysisTitle: { color: colors.coral, fontSize: 11, lineHeight: 16, fontWeight: '900', letterSpacing: 1 },
  warningText: { color: colors.coral, fontSize: 13, lineHeight: 19 },
  monoText: { fontFamily: Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' }), fontSize: 12 },
  qrFrame: { alignSelf: 'center', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.harborDeep, padding: 12 },
  qrImage: { width: 176, height: 176, backgroundColor: '#FFFFFF' },
  qrCaption: { color: colors.kelp, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  emptyText: { color: colors.kelp, fontSize: 14, lineHeight: 21 },
  message: { borderWidth: 1, borderRadius: 5, paddingHorizontal: 13, paddingVertical: 11, gap: 3 },
  messageError: { backgroundColor: colors.petrol, borderColor: colors.coral },
  messageSuccess: { backgroundColor: colors.petrol, borderColor: colors.kelpDeep },
  messageCode: { color: colors.kelp, fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  messageText: { color: colors.salt, fontSize: 14, lineHeight: 20 },
  footer: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 14, gap: 3 },
  footerMark: { color: colors.kelp, fontSize: 9, fontWeight: '900', letterSpacing: 1.1 },
  footerText: { color: colors.saltMuted, fontSize: 12, lineHeight: 18 },
});
