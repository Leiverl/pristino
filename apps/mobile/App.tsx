import { StatusBar } from 'expo-status-bar';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useRef, useState, useTransition } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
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
};

const defaultApiUrl = 'https://pristino-production.up.railway.app';
const accessTokenKey = 'pristino_access_token';
const refreshTokenKey = 'pristino_refresh_token';
let mobileRefreshPromise: Promise<AuthResponse | null> | null = null;

export default function App() {
  const inferenceAvailability = getInferenceAvailability();
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [isPending, startTransition] = useTransition();

  const [apiUrl, setApiUrl] = useState(defaultApiUrl);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<User | null>(null);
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
  const [registerForm, setRegisterForm] = useState({
    email: '',
    password: '',
    name: '',
    role: 'SUPERVISOR' as Role,
  });
  const [inspectionForm, setInspectionForm] = useState({
    metabisulfiteEstimated: '95',
    metabisulfiteMin: '80',
    metabisulfiteMax: '110',
    wssvDetected: false,
    wssvConfidence: '0.12',
    wssvLesionCount: '0',
  });
  const [healthRecordForm, setHealthRecordForm] = useState({
    workerId: '',
    temperature: '36.5',
    hasSymptoms: false,
    symptoms: '',
    hasHandWounds: false,
    handWoundsDesc: '',
    isFitForWork: true,
  });

  useEffect(() => {
    void initializeOfflineQueue().then(refreshPendingCount);
    void SecureStore.getItemAsync(accessTokenKey).then((storedToken) => {
      if (storedToken) {
        setToken(storedToken);
      }
    });
  }, []);

  useEffect(() => {
    if (!token) {
      return;
    }

    startTransition(() => {
      void loadDashboard(token);
    });
  }, [token]);

  async function loadDashboard(currentToken: string) {
    setError(null);

    try {
      const [profile, lotsResponse, rulesResponse] = await Promise.all([
        apiRequest<User>(apiUrl, '/auth/me', currentToken),
        apiRequest<Lot[]>(apiUrl, '/lots', currentToken),
        apiRequest<MarketRule[]>(apiUrl, '/market-rules', currentToken),
      ]);

      setMe(profile);
      setLots(lotsResponse);
      setMarketRules(rulesResponse);
      setSelectedLotId((current) => current || lotsResponse[0]?.id || '');
    } catch (loadError) {
      handleError(loadError);
    }
  }

  function handleError(value: unknown) {
    if (value instanceof Error) {
      setError(value.message);
      return;
    }

    setError('Ocurrio un error inesperado.');
  }

  function clearMessages() {
    setError(null);
    setSuccess(null);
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
    setCapturedPhotoUri(null);
    setLastInspection(null);
    setLastReport(null);
    setLastAnchor(null);
    setSelectedLotId('');
  }

  function handleAuth() {
    clearMessages();

    startTransition(() => {
      void (async () => {
        try {
          const payload =
            authMode === 'login'
              ? loginForm
              : {
                  ...registerForm,
                };

          const response = await apiRequest<AuthResponse>(
            apiUrl,
            authMode === 'login' ? '/auth/login' : '/auth/register',
            null,
            'POST',
            payload,
          );

          await Promise.all([
            SecureStore.setItemAsync(accessTokenKey, response.accessToken),
            SecureStore.setItemAsync(refreshTokenKey, response.refreshToken),
          ]);
          setToken(response.accessToken);
          setSuccess(
            authMode === 'login'
              ? 'Sesion iniciada correctamente.'
              : 'Cuenta creada correctamente.',
          );
        } catch (authError) {
          handleError(authError);
        }
      })();
    });
  }

  function handleCapturePhoto() {
    clearMessages();

    startTransition(() => {
      void (async () => {
        try {
          if (!cameraRef.current) {
            throw new Error('La camara no esta lista todavia.');
          }

          const result = await cameraRef.current.takePictureAsync({
            quality: 0.6,
          });

          setCapturedPhotoUri(result.uri);
          setShowCamera(false);
          setSuccess('Foto capturada.');
        } catch (captureError) {
          handleError(captureError);
        }
      })();
    });
  }

  function handleSubmitInspection() {
    clearMessages();

    startTransition(() => {
      void (async () => {
        try {
          if (!token) {
            throw new Error('Debes iniciar sesion.');
          }

          if (!selectedLotId) {
            throw new Error('Selecciona un lote.');
          }

          if (!capturedPhotoUri) {
            throw new Error('Captura una foto primero.');
          }

          const inspectionPayload = {
            clientRequestId: Crypto.randomUUID(),
            source: 'MANUAL' as const,
            metabisulfiteEstimated: Number(inspectionForm.metabisulfiteEstimated),
            metabisulfiteMin: Number(inspectionForm.metabisulfiteMin),
            metabisulfiteMax: Number(inspectionForm.metabisulfiteMax),
            wssvDetected: inspectionForm.wssvDetected,
            wssvConfidence: Number(inspectionForm.wssvConfidence),
            wssvLesionCount: Number(inspectionForm.wssvLesionCount),
          };
          const network = await Network.getNetworkStateAsync();

          if (!network.isConnected || !network.isInternetReachable) {
            await enqueueInspection({
              lotId: selectedLotId,
              photoUri: capturedPhotoUri,
              payload: inspectionPayload,
            });
            await refreshPendingCount();
            setSuccess('Sin conexion: inspeccion guardada para sincronizar despues.');
            return;
          }

          const photo = await uploadPhoto(
            apiUrl,
            `/lots/${selectedLotId}/photos/upload`,
            token,
            capturedPhotoUri,
          );

          const inspection = await apiRequest<InspectionResponse>(
            apiUrl,
            '/inspections',
            token,
            'POST',
            {
              lotId: selectedLotId,
              photoId: photo.id,
              ...inspectionPayload,
            },
          );

          setLastInspection(inspection);
          setLastReport(null);
          setSuccess('Inspeccion registrada y semaforo recalculado.');
          await loadDashboard(token);
        } catch (inspectionError) {
          handleError(inspectionError);
        }
      })();
    });
  }

  function handleSyncPending() {
    clearMessages();

    startTransition(() => {
      void (async () => {
        try {
          if (!token) {
            throw new Error('Debes iniciar sesion.');
          }

          const network = await Network.getNetworkStateAsync();
          if (!network.isConnected || !network.isInternetReachable) {
            throw new Error('Todavia no hay conexion a internet.');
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
              );
              photoId = photo.id;
              await setPendingPhotoId(item.id, photoId);
            }
            await apiRequest(apiUrl, '/inspections', token, 'POST', {
              lotId: item.lotId,
              photoId,
              ...item.payload,
            });
            await removePendingInspection(item.id);
          }

          await refreshPendingCount();
          await loadDashboard(token);
          setSuccess(`${pending.length} inspecciones sincronizadas.`);
        } catch (syncError) {
          handleError(syncError);
        }
      })();
    });
  }

  async function refreshPendingCount() {
    const pending = await getPendingInspections();
    setPendingCount(pending.length);
  }

  function handleGenerateReport() {
    clearMessages();

    startTransition(() => {
      void (async () => {
        try {
          if (!token) {
            throw new Error('Debes iniciar sesion.');
          }

          if (!selectedLotId) {
            throw new Error('Selecciona un lote.');
          }

          const report = await apiRequest<ReportResponse>(
            apiUrl,
            `/lots/${selectedLotId}/report`,
            token,
            'POST',
          );

          const anchor = await apiRequest<AnchorResponse>(
            apiUrl,
            `/reports/${report.id}/anchor`,
            token,
            'POST',
          );

          setLastReport(report);
          setLastAnchor(anchor);
          setSuccess('Reporte generado, QR listo y anclaje PoESig creado.');
          await loadDashboard(token);
        } catch (reportError) {
          handleError(reportError);
        }
      })();
    });
  }

  function handleCreateHealthRecord() {
    clearMessages();

    startTransition(() => {
      void (async () => {
        try {
          if (!token) {
            throw new Error('Debes iniciar sesion.');
          }

          if (!selectedLotId) {
            throw new Error('Selecciona un lote.');
          }

          if (!healthRecordForm.workerId) {
            throw new Error('Ingresa el workerId del operario.');
          }

          await apiRequest(
            apiUrl,
            `/lots/${selectedLotId}/health-records`,
            token,
            'POST',
            {
              workerId: healthRecordForm.workerId,
              temperature: Number(healthRecordForm.temperature),
              hasSymptoms: healthRecordForm.hasSymptoms,
              symptoms: healthRecordForm.symptoms || undefined,
              hasHandWounds: healthRecordForm.hasHandWounds,
              handWoundsDesc: healthRecordForm.handWoundsDesc || undefined,
              isFitForWork: healthRecordForm.isFitForWork,
            },
          );

          setSuccess('Registro sanitario agregado al lote.');
        } catch (recordError) {
          handleError(recordError);
        }
      })();
    });
  }

  const selectedLot = lots.find((lot) => lot.id === selectedLotId) ?? null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.badge}>Pristino Check</Text>
        <Text style={styles.title}>Control de planta desde mobile</Text>
        <Text style={styles.description}>
          Login, captura, inspeccion y reporte del lote desde una sola pantalla.
        </Text>

        <Card title="Conexion API">
          <FormField label="Base URL del API" value={apiUrl} onChangeText={setApiUrl} autoCapitalize="none" />
        </Card>

        {!token || !me ? (
          <Card title="Autenticacion">
            <View style={styles.segmentedControl}>
              <SegmentButton active={authMode === 'login'} label="Entrar" onPress={() => setAuthMode('login')} />
              <SegmentButton active={authMode === 'register'} label="Crear cuenta" onPress={() => setAuthMode('register')} />
            </View>

            {authMode === 'register' ? (
              <>
                <FormField
                  label="Nombre"
                  value={registerForm.name}
                  onChangeText={(value) => setRegisterForm((current) => ({ ...current, name: value }))}
                />
                <FormField
                  label="Email"
                  value={registerForm.email}
                  onChangeText={(value) => setRegisterForm((current) => ({ ...current, email: value }))}
                  autoCapitalize="none"
                />
                <FormField
                  label="Password"
                  value={registerForm.password}
                  onChangeText={(value) =>
                    setRegisterForm((current) => ({ ...current, password: value }))
                  }
                  secureTextEntry
                />
              </>
            ) : (
              <>
                <FormField
                  label="Email"
                  value={loginForm.email}
                  onChangeText={(value) => setLoginForm((current) => ({ ...current, email: value }))}
                  autoCapitalize="none"
                />
                <FormField
                  label="Password"
                  value={loginForm.password}
                  onChangeText={(value) => setLoginForm((current) => ({ ...current, password: value }))}
                  secureTextEntry
                />
              </>
            )}

            <PrimaryButton
              label={authMode === 'login' ? 'Iniciar sesion' : 'Crear cuenta'}
              onPress={handleAuth}
              isPending={isPending}
            />
          </Card>
        ) : (
          <>
            <Card title="Sesion activa">
              <InfoRow label="Usuario" value={`${me.name} (${me.role})`} />
              <InfoRow label="Email" value={me.email} />
              <InfoRow label="Empresa" value={me.company?.name ?? 'Sin empresa asignada'} />
              <PrimaryButton label="Cerrar sesion" onPress={resetSession} variant="secondary" />
              <InfoRow label="Pendientes offline" value={String(pendingCount)} />
              <PrimaryButton
                label="Sincronizar pendientes"
                onPress={handleSyncPending}
                isPending={isPending}
                variant="secondary"
              />
            </Card>

            <Card title="Mercados">
              {marketRules.map((rule) => (
                <View key={rule.id} style={styles.marketRow}>
                  <Text style={styles.marketLabel}>{rule.market}</Text>
                  <Text style={styles.marketValue}>
                    {rule.maxMetabisulfitePpm ?? 'N/A'} ppm
                  </Text>
                </View>
              ))}
            </Card>

            <Card title="Lotes disponibles">
              {lots.length === 0 ? (
                <Text style={styles.emptyText}>No hay lotes todavia. Crea lotes desde el dashboard web.</Text>
              ) : (
                lots.map((lot) => (
                  <Pressable
                    key={lot.id}
                    style={[
                      styles.lotCard,
                      selectedLotId === lot.id ? styles.lotCardActive : null,
                    ]}
                    onPress={() => setSelectedLotId(lot.id)}
                  >
                    <Text style={styles.lotTitle}>{lot.batchCode}</Text>
                    <Text style={styles.lotMeta}>{lot.company.name}</Text>
                    <Text style={styles.lotMeta}>
                      {lot.weightKg} kg · {lot.species} · {lot.status}
                    </Text>
                  </Pressable>
                ))
              )}
            </Card>

            <Card title="Captura de foto">
              {!permission ? (
                <ActivityIndicator color="#22d3ee" />
              ) : permission.granted ? (
                <>
                  <PrimaryButton
                    label={showCamera ? 'Ocultar camara' : 'Abrir camara'}
                    onPress={() => setShowCamera((current) => !current)}
                    variant="secondary"
                  />

                  {showCamera ? (
                    <View style={styles.cameraWrapper}>
                      <CameraView ref={cameraRef} style={styles.camera} facing="back" />
                      <PrimaryButton label="Capturar" onPress={handleCapturePhoto} isPending={isPending} />
                    </View>
                  ) : null}
                </>
              ) : (
                <PrimaryButton label="Permitir camara" onPress={() => void requestPermission()} />
              )}

              {capturedPhotoUri ? (
                <Image source={{ uri: capturedPhotoUri }} style={styles.previewImage} />
              ) : null}
            </Card>

            <Card title="Inspeccion del lote">
              <InfoRow label="Lote seleccionado" value={selectedLot?.batchCode ?? 'Ninguno'} />
              <InfoRow
                label="Inferencia automatica"
                value={
                  inferenceAvailability.available
                    ? 'Disponible'
                    : inferenceAvailability.reason ?? 'No disponible'
                }
              />
              <FormField
                label="Metabisulfito estimado (ppm)"
                value={inspectionForm.metabisulfiteEstimated}
                onChangeText={(value) =>
                  setInspectionForm((current) => ({ ...current, metabisulfiteEstimated: value }))
                }
                keyboardType="numeric"
              />
              <View style={styles.doubleFields}>
                <View style={styles.flexField}>
                  <FormField
                    label="Min ppm"
                    value={inspectionForm.metabisulfiteMin}
                    onChangeText={(value) =>
                      setInspectionForm((current) => ({ ...current, metabisulfiteMin: value }))
                    }
                    keyboardType="numeric"
                  />
                </View>
                <View style={styles.flexField}>
                  <FormField
                    label="Max ppm"
                    value={inspectionForm.metabisulfiteMax}
                    onChangeText={(value) =>
                      setInspectionForm((current) => ({ ...current, metabisulfiteMax: value }))
                    }
                    keyboardType="numeric"
                  />
                </View>
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>WSSV detectado</Text>
                <Switch
                  value={inspectionForm.wssvDetected}
                  onValueChange={(value) =>
                    setInspectionForm((current) => ({ ...current, wssvDetected: value }))
                  }
                />
              </View>
              <View style={styles.doubleFields}>
                <View style={styles.flexField}>
                  <FormField
                    label="Confianza WSSV"
                    value={inspectionForm.wssvConfidence}
                    onChangeText={(value) =>
                      setInspectionForm((current) => ({ ...current, wssvConfidence: value }))
                    }
                    keyboardType="numeric"
                  />
                </View>
                <View style={styles.flexField}>
                  <FormField
                    label="Lesiones"
                    value={inspectionForm.wssvLesionCount}
                    onChangeText={(value) =>
                      setInspectionForm((current) => ({ ...current, wssvLesionCount: value }))
                    }
                    keyboardType="numeric"
                  />
                </View>
              </View>

              <PrimaryButton label="Registrar inspeccion" onPress={handleSubmitInspection} isPending={isPending} />
              <PrimaryButton label="Generar reporte" onPress={handleGenerateReport} isPending={isPending} variant="secondary" />
            </Card>

            <Card title="Trazabilidad sanitaria">
              <FormField
                label="Worker ID"
                value={healthRecordForm.workerId}
                onChangeText={(value) =>
                  setHealthRecordForm((current) => ({ ...current, workerId: value }))
                }
              />
              <FormField
                label="Temperatura"
                value={healthRecordForm.temperature}
                onChangeText={(value) =>
                  setHealthRecordForm((current) => ({ ...current, temperature: value }))
                }
                keyboardType="numeric"
              />
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Tiene sintomas</Text>
                <Switch
                  value={healthRecordForm.hasSymptoms}
                  onValueChange={(value) =>
                    setHealthRecordForm((current) => ({ ...current, hasSymptoms: value }))
                  }
                />
              </View>
              <FormField
                label="Sintomas"
                value={healthRecordForm.symptoms}
                onChangeText={(value) =>
                  setHealthRecordForm((current) => ({ ...current, symptoms: value }))
                }
              />
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Heridas en manos</Text>
                <Switch
                  value={healthRecordForm.hasHandWounds}
                  onValueChange={(value) =>
                    setHealthRecordForm((current) => ({ ...current, hasHandWounds: value }))
                  }
                />
              </View>
              <FormField
                label="Detalle heridas"
                value={healthRecordForm.handWoundsDesc}
                onChangeText={(value) =>
                  setHealthRecordForm((current) => ({ ...current, handWoundsDesc: value }))
                }
              />
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Apto para trabajo</Text>
                <Switch
                  value={healthRecordForm.isFitForWork}
                  onValueChange={(value) =>
                    setHealthRecordForm((current) => ({ ...current, isFitForWork: value }))
                  }
                />
              </View>
              <PrimaryButton label="Guardar registro sanitario" onPress={handleCreateHealthRecord} isPending={isPending} />
            </Card>

            {lastInspection ? (
              <Card title="Resultado de inspeccion">
                {lastInspection.marketStatuses.map((status) => (
                  <View key={status.market} style={styles.resultRow}>
                    <Text style={styles.resultMarket}>{status.market}</Text>
                    <Text style={styles.resultStatus}>{status.trafficLight}</Text>
                  </View>
                ))}
              </Card>
            ) : null}

            {lastReport ? (
              <Card title="Ultimo reporte">
                <InfoRow label="Reporte" value={lastReport.id} />
                <InfoRow label="Hash" value={lastReport.hash.slice(0, 20)} />
                <InfoRow label="URL publica" value={lastReport.publicReportUrl ?? 'No disponible'} />
                {lastReport.qrImageUrl ? (
                  <Image source={{ uri: lastReport.qrImageUrl }} style={styles.qrImage} />
                ) : null}
              </Card>
            ) : null}

            {lastAnchor ? (
              <Card title="Anclaje blockchain">
                <InfoRow label="Anchor ID" value={lastAnchor.id} />
                <InfoRow label="Metodo" value={lastAnchor.method} />
                <InfoRow label="Firma" value={lastAnchor.signature?.slice(0, 20) ?? 'N/A'} />
              </Card>
            ) : null}
          </>
        )}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {success ? <Text style={styles.successText}>{success}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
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
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  keyboardType?: 'default' | 'numeric' | 'email-address' | 'url';
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
        placeholderTextColor="#64748b"
      />
    </View>
  );
}

function PrimaryButton({
  label,
  onPress,
  isPending,
  variant = 'primary',
}: {
  label: string;
  onPress: () => void;
  isPending?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  return (
    <Pressable
      style={[styles.button, variant === 'secondary' ? styles.buttonSecondary : styles.buttonPrimary]}
      onPress={onPress}
    >
      {isPending ? (
        <ActivityIndicator color={variant === 'secondary' ? '#e2e8f0' : '#0f172a'} />
      ) : (
        <Text style={[styles.buttonText, variant === 'secondary' ? styles.buttonTextSecondary : styles.buttonTextPrimary]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

function SegmentButton({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.segmentButton, active ? styles.segmentButtonActive : null]}
      onPress={onPress}
    >
      <Text style={[styles.segmentButtonText, active ? styles.segmentButtonTextActive : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

async function apiRequest<T>(
  apiUrl: string,
  path: string,
  token: string | null,
  method = 'GET',
  body?: unknown,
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
      response = await fetch(`${apiUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${refreshed.accessToken}`,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    }
  }

  if (!response.ok) {
    const errorPayload = (await response.json().catch(() => null)) as
      | { message?: string | string[] }
      | null;

    if (Array.isArray(errorPayload?.message)) {
      throw new Error(errorPayload.message.join(' '));
    }

    throw new Error(errorPayload?.message ?? 'Request failed.');
  }

  return (await response.json()) as T;
}

async function refreshMobileSession(apiUrl: string) {
  const refreshToken = await SecureStore.getItemAsync(refreshTokenKey);
  if (!refreshToken) {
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
) {
  const formData = new FormData();
  formData.append(
    'file',
    {
      uri,
      name: `inspection-${Date.now()}.jpg`,
      type: 'image/jpeg',
    } as unknown as Blob,
  );

  const response = await fetch(`${apiUrl}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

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
  safeArea: {
    flex: 1,
    backgroundColor: '#020617',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 40,
    gap: 16,
  },
  badge: {
    color: '#22d3ee',
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  title: {
    color: '#f8fafc',
    fontSize: 30,
    fontWeight: '800',
    marginTop: 6,
  },
  description: {
    color: '#cbd5e1',
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
  },
  card: {
    backgroundColor: '#0f172a',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#1e293b',
    padding: 18,
  },
  cardTitle: {
    color: '#f8fafc',
    fontSize: 18,
    fontWeight: '700',
  },
  cardBody: {
    marginTop: 14,
    gap: 12,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#020617',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#334155',
    color: '#f8fafc',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  button: {
    alignItems: 'center',
    borderRadius: 16,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
  },
  buttonPrimary: {
    backgroundColor: '#22d3ee',
  },
  buttonSecondary: {
    backgroundColor: '#1e293b',
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  buttonTextPrimary: {
    color: '#0f172a',
  },
  buttonTextSecondary: {
    color: '#e2e8f0',
  },
  segmentedControl: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentButton: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#1e293b',
    paddingVertical: 10,
    alignItems: 'center',
  },
  segmentButtonActive: {
    backgroundColor: '#22d3ee',
    borderColor: '#22d3ee',
  },
  segmentButtonText: {
    color: '#cbd5e1',
    fontWeight: '600',
  },
  segmentButtonTextActive: {
    color: '#0f172a',
  },
  infoRow: {
    gap: 4,
  },
  infoLabel: {
    color: '#94a3b8',
    fontSize: 12,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  infoValue: {
    color: '#f8fafc',
    fontSize: 15,
  },
  marketRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    paddingBottom: 10,
  },
  marketLabel: {
    color: '#f8fafc',
    fontWeight: '700',
  },
  marketValue: {
    color: '#cbd5e1',
  },
  lotCard: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1e293b',
    backgroundColor: '#020617',
    padding: 14,
    gap: 4,
  },
  lotCardActive: {
    borderColor: '#22d3ee',
    backgroundColor: '#082f49',
  },
  lotTitle: {
    color: '#f8fafc',
    fontSize: 16,
    fontWeight: '700',
  },
  lotMeta: {
    color: '#cbd5e1',
    fontSize: 13,
  },
  emptyText: {
    color: '#94a3b8',
    fontSize: 14,
    lineHeight: 20,
  },
  cameraWrapper: {
    gap: 12,
  },
  camera: {
    height: 280,
    borderRadius: 18,
    overflow: 'hidden',
  },
  previewImage: {
    marginTop: 8,
    height: 200,
    borderRadius: 18,
  },
  qrImage: {
    alignSelf: 'center',
    marginTop: 10,
    width: 160,
    height: 160,
    backgroundColor: '#ffffff',
    borderRadius: 16,
  },
  doubleFields: {
    flexDirection: 'row',
    gap: 12,
  },
  flexField: {
    flex: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  switchLabel: {
    color: '#e2e8f0',
    fontSize: 15,
    fontWeight: '600',
  },
  resultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
    paddingBottom: 10,
  },
  resultMarket: {
    color: '#f8fafc',
    fontWeight: '700',
  },
  resultStatus: {
    color: '#22d3ee',
    fontWeight: '700',
  },
  errorText: {
    color: '#fecaca',
    backgroundColor: '#450a0a',
    borderRadius: 16,
    padding: 12,
    lineHeight: 20,
  },
  successText: {
    color: '#bbf7d0',
    backgroundColor: '#052e16',
    borderRadius: 16,
    padding: 12,
    lineHeight: 20,
  },
});
