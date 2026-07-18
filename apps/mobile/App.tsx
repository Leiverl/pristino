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
  removePendingInspection,
  setPendingPhotoId,
} from './src/offline-queue';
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

const defaultApiUrl = 'https://pristino-production.up.railway.app';
const accessTokenKey = 'pristino_access_token';
const refreshTokenKey = 'pristino_refresh_token';
const inspectionStages: Array<{ id: InspectionStage; short: string; label: string }> = [
  { id: 'lot', short: '01', label: 'Lote' },
  { id: 'photo', short: '02', label: 'Foto' },
  { id: 'findings', short: '03', label: 'Hallazgos' },
  { id: 'review', short: '04', label: 'Revisión' },
];
const defaultHealthRecordForm = {
  workerId: '',
  temperature: '36.5',
  hasSymptoms: false,
  symptoms: '',
  hasHandWounds: false,
  handWoundsDesc: '',
  isFitForWork: true,
};
let mobileRefreshPromise: Promise<AuthResponse | null> | null = null;

export default function App() {
  const inferenceAvailability = getInferenceAvailability();
  const cameraRef = useRef<CameraView | null>(null);
  const busyRef = useRef(false);
  const inspectionRequestIdRef = useRef(Crypto.randomUUID());
  const draftPhotoIdRef = useRef<string | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [isPending, setIsPending] = useState(false);
  const { width } = useWindowDimensions();
  const isCompact = width < 600;

  const [reduceMotion, setReduceMotion] = useState(true);
  const [apiUrl, setApiUrl] = useState(defaultApiUrl);
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [activeMode, setActiveMode] = useState<AuthenticatedMode>('inspection');
  const [inspectionStage, setInspectionStage] = useState<InspectionStage>('lot');
  const [lots, setLots] = useState<Lot[]>([]);
  const [marketRules, setMarketRules] = useState<MarketRule[]>([]);
  const [selectedLotId, setSelectedLotId] = useState<string>('');
  const [capturedPhotoUri, setCapturedPhotoUri] = useState<string | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [lastInspection, setLastInspection] = useState<InspectionResponse | null>(null);
  const [lastReport, setLastReport] = useState<ReportResponse | null>(null);
  const [lastAnchor, setLastAnchor] = useState<AnchorResponse | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [inspectionForm, setInspectionForm] = useState({
    metabisulfiteEstimated: '95',
    metabisulfiteMin: '80',
    metabisulfiteMax: '110',
    wssvDetected: false,
    wssvConfidence: '0.12',
    wssvLesionCount: '0',
  });
  const [healthRecordForm, setHealthRecordForm] = useState(defaultHealthRecordForm);

  useEffect(() => {
    void initializeOfflineQueue().then(refreshPendingCount);
    void SecureStore.getItemAsync(accessTokenKey).then((storedToken) => {
      if (storedToken) {
        setToken(storedToken);
      }
    });

    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion,
    );
    return () => subscription.remove();
  }, []);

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
    setMe(null);
    setLots([]);
    setMarketRules([]);
    setSelectedLotId('');
    resetLotArtifacts();
  }

  async function request<T>(
    path: string,
    currentToken: string | null,
    method = 'GET',
    body?: unknown,
  ) {
    const storedToken = currentToken
      ? await SecureStore.getItemAsync(accessTokenKey)
      : null;
    return apiRequest<T>(
      apiUrl,
      path,
      storedToken ?? currentToken,
      method,
      body,
      applyRefreshedSession,
    );
  }

  async function loadDashboard(currentToken: string) {
    setError(null);

    try {
      const [profile, lotsResponse, rulesResponse] = await Promise.all([
        request<User>('/auth/me', currentToken),
        request<Lot[]>('/lots', currentToken),
        request<MarketRule[]>('/market-rules', currentToken),
      ]);

      setMe(profile);
      setLots(lotsResponse);
      setMarketRules(rulesResponse);
      setSelectedLotId((current) =>
        lotsResponse.some((lot) => lot.id === current) ? current : lotsResponse[0]?.id || '',
      );
    } catch (loadError) {
      handleError(loadError);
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

  function resetLotArtifacts() {
    setCapturedPhotoUri(null);
    setShowCamera(false);
    setLastInspection(null);
    setLastReport(null);
    setLastAnchor(null);
    setHealthRecordForm(defaultHealthRecordForm);
    inspectionRequestIdRef.current = Crypto.randomUUID();
    draftPhotoIdRef.current = null;
  }

  function handleSelectLot(lotId: string) {
    if (isPending) return;
    if (lotId !== selectedLotId) {
      resetLotArtifacts();
    }
    clearMessages();
    setSelectedLotId(lotId);
    setInspectionStage('photo');
  }

  function handleModeChange(mode: AuthenticatedMode) {
    if (isPending) return;
    setShowCamera(false);
    setActiveMode(mode);
  }

  function resetSession() {
    const storedRefreshToken = SecureStore.getItemAsync(refreshTokenKey);
    void storedRefreshToken.then((refreshToken) => {
      if (refreshToken) {
        void apiRequest(apiUrl, '/auth/logout', null, 'POST', { refreshToken }).catch(
          () => undefined,
        );
      }
      return Promise.all([
        SecureStore.deleteItemAsync(accessTokenKey),
        SecureStore.deleteItemAsync(refreshTokenKey),
      ]);
    });
    setToken(null);
    setMe(null);
    setLots([]);
    setMarketRules([]);
    resetLotArtifacts();
    setSelectedLotId('');
    setActiveMode('inspection');
    setInspectionStage('lot');
  }

  function handleAuth() {
    clearMessages();

    runAction(async () => {
      try {
        const response = await request<AuthResponse>(
          '/auth/login',
          null,
          'POST',
          loginForm,
        );

        await Promise.all([
          SecureStore.setItemAsync(accessTokenKey, response.accessToken),
          SecureStore.setItemAsync(refreshTokenKey, response.refreshToken),
        ]);
        setToken(response.accessToken);
        setMe(response.user);
        await loadDashboard(response.accessToken);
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

          const findingInputs = [
            inspectionForm.metabisulfiteEstimated,
            inspectionForm.metabisulfiteMin,
            inspectionForm.metabisulfiteMax,
            inspectionForm.wssvConfidence,
            inspectionForm.wssvLesionCount,
          ];
          if (findingInputs.some((value) => value.trim() === '')) {
            throw new Error('Completa todos los hallazgos numéricos antes de registrar.');
          }
          const numericFindings = findingInputs.map(Number);
          if (numericFindings.some((value) => !Number.isFinite(value))) {
            throw new Error('Revisa los hallazgos: todos los campos numéricos deben ser válidos.');
          }
          if (numericFindings.slice(0, 3).some((value) => value < 0)) {
            throw new Error('Los valores de metabisulfito no pueden ser negativos.');
          }
          if (numericFindings[1] > numericFindings[0] || numericFindings[0] > numericFindings[2]) {
            throw new Error('El intervalo debe cumplir mínimo ≤ estimado ≤ máximo.');
          }
          if (numericFindings[3] < 0 || numericFindings[3] > 1) {
            throw new Error('La confianza WSSV declarada debe estar entre 0 y 1.');
          }
          if (!Number.isInteger(numericFindings[4]) || numericFindings[4] < 0) {
            throw new Error('La cantidad de lesiones debe ser un entero no negativo.');
          }

          const inspectionPayload = {
            clientRequestId: inspectionRequestIdRef.current,
            source: 'MANUAL' as const,
            metabisulfiteEstimated: numericFindings[0],
            metabisulfiteMin: numericFindings[1],
            metabisulfiteMax: numericFindings[2],
            wssvDetected: inspectionForm.wssvDetected,
            wssvConfidence: numericFindings[3],
            wssvLesionCount: numericFindings[4],
          };
          const network = await Network.getNetworkStateAsync();

          if (!network.isConnected || !network.isInternetReachable) {
            await enqueueInspection({
              lotId: selectedLotId,
              photoUri: capturedPhotoUri,
              photoId: draftPhotoIdRef.current,
              payload: inspectionPayload,
            });
            await refreshPendingCount();
            inspectionRequestIdRef.current = Crypto.randomUUID();
            draftPhotoIdRef.current = null;
            setCapturedPhotoUri(null);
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
          inspectionRequestIdRef.current = Crypto.randomUUID();
          draftPhotoIdRef.current = null;
          setCapturedPhotoUri(null);
          setInspectionStage('lot');
          setLastReport(null);
          setLastAnchor(null);
          setSuccess('Inspección manual registrada. El semáforo fue recalculado por el servidor.');
          await loadDashboard(token);
      } catch (inspectionError) {
        handleError(inspectionError);
      }
    });
  }

  function handleSyncPending() {
    clearMessages();

    runAction(async () => {
      try {
          if (!token) {
            throw new Error('Debes iniciar sesión.');
          }
          if (me?.role === 'IMPORTER') {
            throw new Error('El rol Importador no puede sincronizar registros de escritura.');
          }

          const network = await Network.getNetworkStateAsync();
          if (!network.isConnected || !network.isInternetReachable) {
            throw new Error('Aún no hay conexión a internet. La cola local permanece intacta.');
          }

          const pending = await getPendingInspections();
          for (const item of pending) {
            let photoId = item.photoId;
            if (!photoId) {
              const photo = await uploadPhoto(
                apiUrl,
                `/lots/${item.lotId}/photos/upload`,
                token,
                item.photoUri,
                applyRefreshedSession,
              );
              photoId = photo.id;
              await setPendingPhotoId(item.id, photoId);
            }
            await request('/inspections', token, 'POST', {
              lotId: item.lotId,
              photoId,
              ...item.payload,
            });
            await removePendingInspection(item.id);
          }

          await refreshPendingCount();
          await loadDashboard(token);
          setLastInspection(null);
          setLastReport(null);
          setLastAnchor(null);
          setSuccess(`${pending.length} inspecciones sincronizadas con el servidor.`);
      } catch (syncError) {
        handleError(syncError);
      }
    });
  }

  async function refreshPendingCount() {
    const pending = await getPendingInspections();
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
            throw new Error('Ingresa el ID del operario.');
          }

          const temperature = Number(healthRecordForm.temperature);
          if (!Number.isFinite(temperature)) {
            throw new Error('Ingresa una temperatura válida.');
          }

          await request(
            `/lots/${selectedLotId}/health-records`,
            token,
            'POST',
            {
              workerId: healthRecordForm.workerId,
              temperature,
              hasSymptoms: healthRecordForm.hasSymptoms,
              symptoms: healthRecordForm.symptoms || undefined,
              hasHandWounds: healthRecordForm.hasHandWounds,
              handWoundsDesc: healthRecordForm.handWoundsDesc || undefined,
              isFitForWork: healthRecordForm.isFitForWork,
            },
          );

          setLastReport(null);
          setLastAnchor(null);
          setSuccess('Registro sanitario agregado. Genera un nuevo reporte para incluir este cambio.');
      } catch (recordError) {
        handleError(recordError);
      }
    });
  }

  const selectedLot = lots.find((lot) => lot.id === selectedLotId) ?? null;
  const canWrite = me?.role === 'ADMIN' || me?.role === 'SUPERVISOR';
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
                  <Card code="ENTORNO" title="Conexión activa">
                    <FormField
                      label="URL base del API"
                      value={apiUrl}
                      onChangeText={setApiUrl}
                      autoCapitalize="none"
                      keyboardType="url"
                      autoComplete="url"
                      returnKeyType="done"
                    />
                    <Text style={styles.helpText}>
                      Verifica el entorno antes de iniciar una operación. Las escrituras se enviarán a
                      este servidor.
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
                  onLogout={resetSession}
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
                          <SwitchField
                            label="WSSV observado"
                            description="Declaración manual; no equivale a confirmación de laboratorio."
                            value={inspectionForm.wssvDetected}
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
                          <ActionButton
                            label="Revisar registro"
                            onPress={() => setInspectionStage('review')}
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
                              ['Metabisulfito', `${inspectionForm.metabisulfiteEstimated} ppm`],
                              [
                                'Intervalo declarado',
                                `${inspectionForm.metabisulfiteMin}–${inspectionForm.metabisulfiteMax} ppm`,
                              ],
                              ['WSSV observado', inspectionForm.wssvDetected ? 'SÍ' : 'NO'],
                              ['Lesiones', inspectionForm.wssvLesionCount],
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
                          <FormField
                            label="ID del operario"
                            value={healthRecordForm.workerId}
                            onChangeText={(value) =>
                              setHealthRecordForm((current) => ({ ...current, workerId: value }))
                            }
                            autoCapitalize="none"
                          />
                          <FormField
                            label="Temperatura (°C)"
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
                          <SwitchField
                            label="Apto para el trabajo"
                            value={healthRecordForm.isFitForWork}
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
            {apiUrl}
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
        Puedes consultar los lotes y criterios cargados en esta sesión. La captura, sincronización,
        sanidad y emisión de reportes requieren un perfil Supervisor o Administrador.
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

async function apiRequest<T>(
  apiUrl: string,
  path: string,
  token: string | null,
  method = 'GET',
  body?: unknown,
  onSessionChange?: (session: AuthResponse | null) => void,
): Promise<T> {
  let response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (response.status === 401 && token) {
    mobileRefreshPromise ??= refreshMobileSession(apiUrl);
    const refreshed = await mobileRefreshPromise.finally(() => {
      mobileRefreshPromise = null;
    });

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
      throw new Error(errorPayload.message.join(' '));
    }

    throw new Error(errorPayload?.message ?? 'La solicitud no pudo completarse.');
  }

  return (await response.json()) as T;
}

async function refreshMobileSession(apiUrl: string) {
  const refreshToken = await SecureStore.getItemAsync(refreshTokenKey);
  if (!refreshToken) {
    await SecureStore.deleteItemAsync(accessTokenKey);
    return null;
  }

  const response = await fetch(`${apiUrl}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });

  if (!response.ok) {
    await Promise.all([
      SecureStore.deleteItemAsync(accessTokenKey),
      SecureStore.deleteItemAsync(refreshTokenKey),
    ]);
    return null;
  }

  const refreshed = (await response.json()) as AuthResponse;
  await Promise.all([
    SecureStore.setItemAsync(accessTokenKey, refreshed.accessToken),
    SecureStore.setItemAsync(refreshTokenKey, refreshed.refreshToken),
  ]);
  return refreshed;
}

async function uploadPhoto(
  apiUrl: string,
  path: string,
  token: string,
  uri: string,
  onSessionChange?: (session: AuthResponse | null) => void,
) {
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

  const storedToken = await SecureStore.getItemAsync(accessTokenKey);
  let response = await send(storedToken ?? token);
  if (response.status === 401) {
    mobileRefreshPromise ??= refreshMobileSession(apiUrl);
    const refreshed = await mobileRefreshPromise.finally(() => {
      mobileRefreshPromise = null;
    });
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
