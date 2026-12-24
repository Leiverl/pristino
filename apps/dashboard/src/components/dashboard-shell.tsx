'use client';

import Image from 'next/image';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { apiBaseUrl } from '@/lib/api-config';

type Role = 'ADMIN' | 'SUPERVISOR' | 'IMPORTER';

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

type Company = {
  id: string;
  name: string;
  taxId: string;
  country: string;
  _count?: {
    users: number;
    lots: number;
  };
};

type Lot = {
  id: string;
  batchCode: string;
  species: string;
  weightKg: number;
  status: string;
  destinationPort: string | null;
  company: {
    id: string;
    name: string;
  };
  _count?: {
    inspections: number;
    reports: number;
    photos: number;
  };
};

type LaboratoryEvidence = {
  laboratoryName: string;
  laboratoryCountryCode: string;
  accreditationBody: string | null;
  accreditationNumber: string | null;
  certificateRef: string;
  certificateSha256: string;
  environment: 'PRODUCTION' | 'SANDBOX';
  analyses: Array<{
    analyte: string;
    sampleId: string;
    samplePart: string;
    methodCode: string;
    methodName: string;
    numericResult: number | null;
    booleanResult: boolean | null;
    concentrationUnit: string | null;
    concentrationBasis: string | null;
  }>;
};

type MarketRule = {
  id: string;
  market: string;
  name: string;
  maxMetabisulfitePpm: number | null;
  wssvRequired: boolean;
  wssvTolerance: string | null;
  notes: string | null;
  regulatoryVersion: string;
  sourceUrl: string | null;
  effectiveAt: string | null;
  approvalStatus: 'UNAPPROVED' | 'APPROVED';
  approvedAt: string | null;
  approvalSnapshotHash: string | null;
  approvedBy?: { id: string; name: string; email: string } | null;
  isActive: boolean;
};

type Inspection = {
  id: string;
  status: string;
  source: string;
  wssvDetected: boolean | null;
  metabisulfiteEstimated: number | null;
  labConfirmed: boolean | null;
  labMetabisulfite: number | null;
  labWssvResult: boolean | null;
  labReportRef: string | null;
  labResultSource: string | null;
  conductedAt: string;
  createdAt: string;
  laboratoryEvidence: LaboratoryEvidence | null;
  lot: {
    id: string;
    batchCode: string;
    company: {
      name: string;
    };
  };
};

type LotTraceInspection = Omit<Inspection, 'lot' | 'laboratoryEvidence'> & {
  laboratoryEvidence: LaboratoryEvidence | null;
};

type BlockchainAnchor = {
  id: string;
  contentHash: string;
  method: string;
  txHash: string | null;
  txUrl: string | null;
  anchoredAt: string;
  confirmedAt: string | null;
};

type LotTraceReport = {
  id: string;
  reportUrl: string | null;
  qrData: string;
  hash: string;
  pdfHash: string | null;
  supersededAt: string | null;
  generatedAt: string;
  blockchainAnchor: BlockchainAnchor | null;
};

type LotTrace = {
  id: string;
  batchCode: string;
  species: string;
  weightKg: number;
  originFarm: string | null;
  harvestDate: string | null;
  containerId: string | null;
  destinationPort: string | null;
  status: string;
  notes: string | null;
  company: Company;
  inspections: LotTraceInspection[];
  lotMarketStatuses: Array<{
    id: string;
    market: string;
    trafficLight: string;
    reason: string | null;
    updatedAt: string;
  }>;
  reports: LotTraceReport[];
  workerHealthRecords: Array<{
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
  }>;
};

type CreatedReport = {
  id: string;
  reportUrl: string | null;
  publicReportUrl: string | null;
};

type LabSimulationInput = {
  metabisulfitePpm: number;
  wssvDetected: boolean;
};

type ReportDetails = {
  reportUrl: string | null;
  publicReportUrl: string | null;
};

type AuthResponse = {
  accessToken: string;
  refreshToken: string;
  user: User;
};

type SectionTab = 'resumen' | 'lotes' | 'evidencia' | 'mercados' | 'administracion';

const TOKEN_STORAGE_KEY = 'pristino_dashboard_token';
const REFRESH_TOKEN_STORAGE_KEY = 'pristino_dashboard_refresh_token';
const SESSION_EXPIRED_EVENT = 'pristino:session-expired';
const DEMO_ACCOUNTS = [
  {
    role: 'Administrador',
    scope: 'Acceso completo',
    email: 'administrador@gmail.com',
    password: 'Admin123!',
  },
  {
    role: 'Supervisor',
    scope: 'Operación e inspecciones',
    email: 'supervisor@gmail.com',
    password: 'Supervisor123!',
  },
  {
    role: 'Importador',
    scope: 'Consulta y trazabilidad',
    email: 'importador@gmail.com',
    password: 'Importador123!',
  },
] as const;
let refreshPromise: Promise<AuthResponse | null> | null = null;

const defaultLotForm = {
  batchCode: '',
  companyId: '',
  species: 'VANNAMEI',
  weightKg: '',
  destinationPort: '',
};

export function DashboardShell() {
  const [token, setToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') {
      return null;
    }

    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  });
  const [me, setMe] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [marketRules, setMarketRules] = useState<MarketRule[]>([]);
  const [inspections, setInspections] = useState<Inspection[]>([]);
  const [selectedLotId, setSelectedLotId] = useState('');
  const [lotTrace, setLotTrace] = useState<LotTrace | null>(null);
  const [lotDetailError, setLotDetailError] = useState<string | null>(null);
  const [lotDetailSuccess, setLotDetailSuccess] = useState<string | null>(null);
  const [isLotDetailLoading, setIsLotDetailLoading] = useState(false);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [simulatingLabId, setSimulatingLabId] = useState<string | null>(null);
  const [openingReportId, setOpeningReportId] = useState<string | null>(null);
  const [reportLinks, setReportLinks] = useState<Record<string, { reportUrl: string | null; publicReportUrl: string | null }>>({});
  const lotDetailRequest = useRef(0);
  const selectedLotIdRef = useRef('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<SectionTab>('resumen');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    return (localStorage.getItem('pristino_theme') as 'light' | 'dark') || 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : '');
    localStorage.setItem('pristino_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => setSuccess(null), 4000);
    return () => clearTimeout(timer);
  }, [success]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(timer);
  }, [error]);

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [loginFormVersion, setLoginFormVersion] = useState(0);
  const [companyForm, setCompanyForm] = useState({ name: '', taxId: '', country: 'EC' });
  const [lotForm, setLotForm] = useState(defaultLotForm);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'SUPERVISOR' as Role,
    companyId: '',
  });

  const handleError = useCallback((value: unknown) => {
    if (value instanceof Error) {
      setError(value.message);
      return;
    }

    setError('Ocurrió un error inesperado.');
  }, []);

  const resetSessionState = useCallback((message: string, expired = false) => {
    lotDetailRequest.current += 1;
    selectedLotIdRef.current = '';
    clearStoredSession();
    setToken(null);
    setMe(null);
    setUsers([]);
    setCompanies([]);
    setLots([]);
    setMarketRules([]);
    setInspections([]);
    setSelectedLotId('');
    setLotTrace(null);
    setLoginForm({ email: '', password: '' });
    setLoginFormVersion((current) => current + 1);
    setLotDetailError(null);
    setLotDetailSuccess(null);
    setReportLinks({});
    setSuccess(expired ? null : message);
    setError(expired ? message : null);
  }, []);

  useEffect(() => {
    const handleSessionExpired = () => {
      resetSessionState('Tu sesión expiró. Inicia sesión nuevamente.', true);
    };

    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
  }, [resetSessionState]);

  const loadDashboard = useCallback(async (currentToken: string) => {
    setError(null);

    try {
      const [profile, usersResponse, companiesResponse, lotsResponse, rulesResponse, inspectionsResponse] =
        await Promise.all([
          apiRequest<User>('/auth/me', currentToken),
          apiRequest<User[]>('/users', currentToken),
          apiRequest<Company[]>('/companies', currentToken),
          apiRequest<Lot[]>('/lots', currentToken),
          apiRequest<MarketRule[]>('/market-rules', currentToken),
          apiRequest<Inspection[]>('/inspections', currentToken),
        ]);

      setMe(profile);
      setUsers(usersResponse);
      setCompanies(companiesResponse);
      setLots(lotsResponse);
      setMarketRules(rulesResponse);
      setInspections(inspectionsResponse);

      setLotForm((current) => ({
        ...current,
        companyId: current.companyId || companiesResponse[0]?.id || '',
      }));
      setUserForm((current) => ({
        ...current,
        companyId: current.companyId || companiesResponse[0]?.id || '',
      }));
    } catch (loadError) {
      handleError(loadError);
    }
  }, [handleError]);

  useEffect(() => {
    if (!token) {
      return;
    }

    startTransition(async () => {
      await loadDashboard(token);
    });
  }, [loadDashboard, token]);

  const loadLotDetail = useCallback(async (lotId: string, currentToken: string) => {
    const requestId = ++lotDetailRequest.current;
    setIsLotDetailLoading(true);
    setLotDetailError(null);
    setLotDetailSuccess(null);

    try {
      const trace = await apiRequest<LotTrace>(
        `/lots/${encodeURIComponent(lotId)}/trace`,
        currentToken,
      );
      if (lotDetailRequest.current === requestId) {
        setLotTrace(withLaboratoryEvidence(trace, inspections));
      }
    } catch (detailError) {
      if (lotDetailRequest.current === requestId) {
        setLotTrace(null);
        setLotDetailError(errorMessage(detailError));
      }
    } finally {
      if (lotDetailRequest.current === requestId) {
        setIsLotDetailLoading(false);
      }
    }
  }, [inspections]);

  function handleSelectLot(lotId: string) {
    selectedLotIdRef.current = lotId;
    setSelectedLotId(lotId);
    setLotTrace(null);
    setLotDetailError(null);
    setLotDetailSuccess(null);

    if (!lotId || !token) {
      lotDetailRequest.current += 1;
      setIsLotDetailLoading(false);
      return;
    }

    void loadLotDetail(lotId, token);
  }

  const companyOptions = useMemo(
    () => companies.map((company) => ({ label: company.name, value: company.id })),
    [companies],
  );

  async function handleAuthSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    startTransition(async () => {
      try {
        const response = await apiRequest<AuthResponse>(
          '/auth/login',
          null,
          'POST',
          loginForm,
        );

        window.localStorage.setItem(TOKEN_STORAGE_KEY, response.accessToken);
        window.localStorage.setItem(
          REFRESH_TOKEN_STORAGE_KEY,
          response.refreshToken,
        );
        setToken(response.accessToken);
        setSuccess('Sesión iniciada correctamente.');
        setLoginForm({ email: '', password: '' });
      } catch (authError) {
        handleError(authError);
      }
    });
  }

  async function handleCreateCompany(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) {
      return;
    }

    setError(null);
    setSuccess(null);

    startTransition(async () => {
      try {
        await apiRequest('/companies', token, 'POST', companyForm);
        setCompanyForm({ name: '', taxId: '', country: 'EC' });
        setSuccess('Empresa creada.');
        await loadDashboard(token);
      } catch (requestError) {
        handleError(requestError);
      }
    });
  }

  async function handleCreateLot(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) {
      return;
    }

    setError(null);
    setSuccess(null);

    startTransition(async () => {
      try {
        await apiRequest('/lots', token, 'POST', {
          ...lotForm,
          weightKg: Number(lotForm.weightKg),
        });
        setLotForm({
          ...defaultLotForm,
          companyId: lotForm.companyId,
        });
        setSuccess('Lote creado.');
        await loadDashboard(token);
      } catch (requestError) {
        handleError(requestError);
      }
    });
  }

  async function handleCreateUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;

    setError(null);
    setSuccess(null);
    startTransition(async () => {
      try {
        await apiRequest('/users', token, 'POST', {
          ...userForm,
          companyId: userForm.companyId || undefined,
        });
        setUserForm({
          name: '',
          email: '',
          password: '',
          role: 'SUPERVISOR',
          companyId: userForm.companyId,
        });
        setSuccess('Usuario creado.');
        await loadDashboard(token);
      } catch (requestError) {
        handleError(requestError);
      }
    });
  }

  async function handleUpdateRule(
    market: string,
    payload: Partial<Pick<MarketRule, 'maxMetabisulfitePpm' | 'wssvRequired' | 'isActive' | 'notes' | 'regulatoryVersion' | 'sourceUrl' | 'effectiveAt'>>,
  ) {
    if (!token) {
      return;
    }

    setError(null);
    setSuccess(null);

    startTransition(async () => {
      try {
        await apiRequest(`/market-rules/${market}`, token, 'PATCH', payload);
        setSuccess(`Regla ${market} actualizada.`);
        await loadDashboard(token);
      } catch (requestError) {
        handleError(requestError);
      }
    });
  }

  async function handleApproveRule(market: string, sourceUrl: string, rationale: string) {
    if (!token) return;
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      try {
        await apiRequest(`/market-rules/${market}/approve`, token, 'POST', {
          sourceUrls: [sourceUrl],
          rationale,
          attestation: 'I_CONFIRM_AUTHORITATIVE_REGULATORY_REVIEW',
        });
        setSuccess(`Regla ${market} aprobada con expediente auditable.`);
        await loadDashboard(token);
      } catch (requestError) {
        handleError(requestError);
      }
    });
  }

  async function handleRevokeRule(market: string, rationale: string) {
    if (!token) return;
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      try {
        await apiRequest(`/market-rules/${market}/revoke`, token, 'POST', { rationale });
        setSuccess(`Aprobación ${market} revocada.`);
        await loadDashboard(token);
      } catch (requestError) {
        handleError(requestError);
      }
    });
  }

  async function handleSimulateLaboratory(
    inspectionId: string,
    input: LabSimulationInput,
  ) {
    if (!token || simulatingLabId) return;

    setError(null);
    setSuccess(null);
    setSimulatingLabId(inspectionId);
    try {
      await apiRequest(
        `/webhooks/lab-result/sandbox/${encodeURIComponent(inspectionId)}/simulate`,
        token,
        'POST',
        input,
      );
      setSuccess('Resultado ficticio generado. Quedo marcado como sandbox no certificable.');
      await loadDashboard(token);
      if (selectedLotIdRef.current) {
        await loadLotDetail(selectedLotIdRef.current, token);
      }
    } catch (requestError) {
      handleError(requestError);
    } finally {
      setSimulatingLabId(null);
    }
  }

  async function handleGenerateReport() {
    if (!token || !selectedLotId || generatingReport) {
      return;
    }

    const reportLotId = selectedLotId;
    setGeneratingReport(true);
    setLotDetailError(null);
    setLotDetailSuccess(null);

    try {
      const report = await apiRequest<CreatedReport>(
        `/lots/${encodeURIComponent(reportLotId)}/report`,
        token,
        'POST',
      );
      setReportLinks((current) => ({
        ...current,
        [report.id]: {
          reportUrl: safeExternalUrl(report.reportUrl),
          publicReportUrl: safeExternalUrl(report.publicReportUrl),
        },
      }));
      setLots((current) => current.map((lot) =>
        lot.id === reportLotId
          ? {
              ...lot,
              status: 'REPORTED',
              _count: lot._count
                ? { ...lot._count, reports: lot._count.reports + 1 }
                : lot._count,
            }
          : lot,
      ));

      try {
        const refreshedTrace = await apiRequest<LotTrace>(
          `/lots/${encodeURIComponent(reportLotId)}/trace`,
          token,
        );
        if (selectedLotIdRef.current === reportLotId) {
          setLotTrace(withLaboratoryEvidence(refreshedTrace, inspections));
          setLotDetailSuccess('Reporte generado. Los enlaces ya están disponibles.');
        }
      } catch (refreshError) {
        if (selectedLotIdRef.current === reportLotId) {
          setLotDetailSuccess('Reporte generado. Los enlaces ya están disponibles.');
          setLotDetailError(`No se pudo actualizar el detalle: ${errorMessage(refreshError)}`);
        }
      }
    } catch (reportError) {
      if (selectedLotIdRef.current === reportLotId) {
        setLotDetailError(errorMessage(reportError));
      }
    } finally {
      setGeneratingReport(false);
    }
  }

  async function handleOpenReport(reportId: string) {
    if (!token || openingReportId) {
      return;
    }

    const reportLotId = selectedLotIdRef.current;
    const popup = window.open('about:blank', '_blank');
    if (popup) {
      popup.opener = null;
    }
    setOpeningReportId(reportId);
    setLotDetailError(null);
    setLotDetailSuccess(null);

    try {
      const report = await apiRequest<ReportDetails>(
        `/reports/${encodeURIComponent(reportId)}`,
        token,
      );
      const reportUrl = safeExternalUrl(report.reportUrl);
      if (!reportUrl) {
        throw new Error('El reporte no tiene un PDF disponible.');
      }

      setReportLinks((current) => ({
        ...current,
        [reportId]: {
          reportUrl,
          publicReportUrl:
            safeExternalUrl(report.publicReportUrl) ??
            current[reportId]?.publicReportUrl ??
            null,
        },
      }));
      if (popup) {
        popup.location.replace(reportUrl);
      } else if (selectedLotIdRef.current === reportLotId) {
        setLotDetailSuccess('PDF preparado. Use el enlace disponible en el reporte.');
      }
    } catch (reportError) {
      popup?.close();
      if (selectedLotIdRef.current === reportLotId) {
        setLotDetailError(errorMessage(reportError));
      }
    } finally {
      setOpeningReportId(null);
    }
  }

  function logout() {
    const refreshToken = window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
    if (refreshToken) {
      void apiRequest('/auth/logout', null, 'POST', { refreshToken }).catch(() => undefined);
    }
    resetSessionState('Sesión cerrada.');
  }

  if (!apiBaseUrl) {
    return (
      <main className="app-frame loading-frame">
        <section className="loading-manifest" aria-live="polite">
          <Brand linked={false} />
          <h1>Dashboard no configurado</h1>
          <StatusMessage
            error="No se pudo establecer la conexión del dashboard. Contacte al administrador del sitio."
            success={null}
          />
        </section>
      </main>
    );
  }

  if (token && !me) {
    return (
      <main className="app-frame loading-frame" aria-busy={!error}>
        <section className="loading-manifest" aria-live="polite">
          <Brand linked={false} />
          <h1>{error ? 'No fue posible cargar el panel' : 'Cargando el panel'}</h1>
          {error ? (
            <>
              <StatusMessage error={error} success={null} />
              <div className="form-grid form-grid--single form-block">
                <button className="button" type="button" onClick={() => void loadDashboard(token)}>
                  Reintentar carga
                </button>
                <button className="button button--secondary" type="button" onClick={logout}>
                  Cerrar sesión
                </button>
              </div>
            </>
          ) : (
            <div className="loading-rule" aria-hidden="true" />
          )}
        </section>
      </main>
    );
  }

  if (!token) {
    return (
      <main className="app-frame auth-frame">
        <DashboardToast error={error} success={success} onDismiss={() => {
          setError(null);
          setSuccess(null);
        }} />
        <div className="shell auth-layout">
          <section className="auth-copy">
            <Brand linked={false} />
            <h1>Custodia clara antes del embarque.</h1>
            <p className="auth-copy__intro">
              Lotes, inspecciones y evidencia de mercado ordenados en un expediente verificable,
              desde planta hasta puerto de destino.
            </p>
            <TraceRail
              items={[
                ['01', 'Lote', 'Registro'],
                ['02', 'Inspección', 'Evidencia'],
                ['03', 'Laboratorio', 'Origen'],
                ['04', 'Mercado', 'Semáforo'],
                ['05', 'Reporte', 'Sello'],
              ]}
            />
          </section>

          <section className="auth-panel" aria-labelledby="auth-title">
            <header className="auth-panel__header">
              <h2 id="auth-title">Ingreso al panel</h2>
              <p>Seleccione un perfil demo o escriba las credenciales de su organización.</p>
            </header>

            <DemoAccountSelector
              onSelect={(account) => {
                setLoginForm({ email: account.email, password: account.password });
                setLoginFormVersion((current) => current + 1);
                setSuccess(`Acceso ${account.role.toLowerCase()} cargado. Presione «Ingresar».`);
              }}
            />

            <form
              key={loginFormVersion}
              onSubmit={handleAuthSubmit}
              aria-busy={isPending}
              autoComplete="off"
            >
              <fieldset className="form-grid form-grid--single" disabled={isPending}>
                <Field
                  label="Correo electrónico"
                  name={`email-${loginFormVersion}`}
                  type="email"
                  autoComplete="email"
                  required
                  value={loginForm.email}
                  onChange={(value) => setLoginForm((current) => ({ ...current, email: value }))}
                />
                <Field
                  label="Contraseña"
                  name={`password-${loginFormVersion}`}
                  type="password"
                  autoComplete="off"
                  required
                  value={loginForm.password}
                  onChange={(value) => setLoginForm((current) => ({ ...current, password: value }))}
                />
                <button className="button" type="submit" disabled={isPending}>
                  {isPending ? 'Ingresando…' : 'Ingresar'}
                </button>
              </fieldset>
            </form>
          </section>
        </div>
      </main>
    );
  }

  if (!me) {
    return null;
  }

  const tabs: Array<{ id: SectionTab; label: string; show: boolean }> = [
    { id: 'resumen', label: 'Resumen', show: true },
    { id: 'lotes', label: 'Lotes', show: true },
    { id: 'evidencia', label: 'Evidencia', show: true },
    { id: 'mercados', label: 'Mercados', show: true },
    { id: 'administracion', label: 'Administración', show: me.role === 'ADMIN' },
  ];

  const signedInspections = inspections.filter(hasSignedAnalyticalEvidence).length;
  const reports = lots.reduce((total, lot) => total + (lot._count?.reports ?? 0), 0);
  const activeRules = marketRules.filter((rule) => rule.isActive).length;

  return (
    <div className="app-frame">
      <a className="skip-link" href="#contenido">Ir al contenido</a>
      <DashboardToast error={error} success={success} onDismiss={() => {
        setError(null);
        setSuccess(null);
      }} />
      <header className="manifest-header">
        <div className="shell manifest-header__inner">
          <Brand />
          <nav className="tab-nav" aria-label="Secciones operativas" role="tablist">
            {tabs.filter((t) => t.show).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                aria-selected={activeTab === tab.id}
                aria-controls={`panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </nav>
          <div className="header-actions">
            <button
              className="theme-toggle"
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
            >
              {theme === 'light' ? (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12.8A8.6 8.6 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
                </svg>
              ) : (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              )}
            </button>
            <div className="session-block">
              <div className="session-block__identity">
                <span className="session-block__name">{me.name}</span>
                <span className="session-block__role">{formatRole(me.role)}</span>
              </div>
              <button className="button button--secondary" type="button" onClick={logout}>
                Salir
              </button>
            </div>
          </div>
        </div>
      </header>

      <main id="contenido" className="shell dashboard-main" aria-busy={isPending}>
        <div className="tab-content">
          {activeTab === 'resumen' ? (
            <div className="tab-panel" id="panel-resumen" role="tabpanel" aria-label="Resumen">
              <section className="overview">
                <div>
                  <h1>Control de embarque, {me.name.split(' ')[0]}.</h1>
                  <p className="overview__intro">
                    Una lectura consolidada de lotes, inspecciones y reglas de mercado para
                    {me.company?.name ? ` ${me.company.name}` : ' la operación autorizada'}.
                  </p>
                  <TraceRail
                    items={[
                      ['01', 'Lotes', String(lots.length)],
                      ['02', 'Inspecciones', String(inspections.length)],
                      ['03', 'Lab. firmado', String(signedInspections)],
                      ['04', 'Reglas activas', String(activeRules)],
                      ['05', 'Reportes', String(reports)],
                    ]}
                  />
                </div>
                <aside className="overview__stamp" aria-label="Ámbito de la sesión">
                  <span className="manifest-code">Ámbito de custodia</span>
                  <strong>{me.company?.name ?? 'Acceso multiempresa'}</strong>
                  <p>
                    {formatRole(me.role)} · {me.isActive ? 'Usuario activo' : 'Usuario inactivo'}
                  </p>
                </aside>
              </section>

              <section className="stat-grid" aria-label="Resumen de registros">
                <StatCard label="Empresas visibles" value={companies.length} />
                <StatCard label="Usuarios visibles" value={users.length} />
                <StatCard label="Lotes en custodia" value={lots.length} />
                <StatCard label="Evidencias firmadas" value={signedInspections} />
              </section>
            </div>
          ) : null}
          {activeTab === 'lotes' ? (
            <div className="tab-panel" id="panel-lotes" role="tabpanel" aria-label="Lotes">
              <PanelCard title="Lotes en custodia" description="Registro de carga, origen operativo y estado actual.">
                {lots.length === 0 ? (
                  <EmptyState
                    title="No hay lotes visibles"
                    description={
                      me.role === 'IMPORTER'
                        ? 'Su empresa todavía no tiene lotes asignados.'
                        : 'Cree el primer lote para iniciar su cadena de evidencia.'
                    }
                  />
                ) : (
                  <div className="lot-index">
                    <div className="lot-selector">
                      <SelectField
                        label="Consultar detalle operativo"
                        name="selectedLot"
                        value={selectedLotId}
                        options={[
                          { label: 'Seleccione un lote', value: '' },
                          ...lots.map((lot) => ({
                            label: `${lot.batchCode} / ${lot.company.name}`,
                            value: lot.id,
                          })),
                        ]}
                        onChange={handleSelectLot}
                      />
                      <p className="record__meta" aria-live="polite">
                        {selectedLotId
                          ? 'El detalle seleccionado aparece después de la lista.'
                          : 'Seleccione un lote para consultar su trazabilidad completa.'}
                      </p>
                    </div>
                    <div className="data-table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Lote</th>
                            <th>Empresa</th>
                            <th>Peso</th>
                            <th>Puerto destino</th>
                            <th>Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {lots.map((lot) => (
                            <tr key={lot.id} className={selectedLotId === lot.id ? 'data-table__selected' : undefined}>
                              <td data-label="Lote">
                                <button
                                  className="lot-select-button"
                                  type="button"
                                  aria-pressed={selectedLotId === lot.id}
                                  onClick={() => handleSelectLot(lot.id)}
                                >
                                  {lot.batchCode}
                                </button>
                                <small>{formatSpecies(lot.species)}</small>
                              </td>
                              <td data-label="Empresa">{lot.company.name}</td>
                              <td data-label="Peso">{lot.weightKg} kg</td>
                              <td data-label="Destino">{lot.destinationPort ?? 'No asignado'}</td>
                              <td data-label="Estado"><span className="tag">{formatLabel(lot.status)}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {me.role !== 'IMPORTER' ? (
                  <form className="form-block" onSubmit={handleCreateLot}>
                    <h3 className="form-title">Registrar nuevo lote</h3>
                    <fieldset className="form-grid" disabled={isPending}>
                      <Field
                        label="Código de lote"
                        name="batchCode"
                        autoComplete="off"
                        required
                        value={lotForm.batchCode}
                        onChange={(value) => setLotForm((current) => ({ ...current, batchCode: value }))}
                      />
                      <Field
                        label="Peso (kg)"
                        name="weightKg"
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={lotForm.weightKg}
                        onChange={(value) => setLotForm((current) => ({ ...current, weightKg: value }))}
                      />
                      <SelectField
                        label="Empresa"
                        name="companyId"
                        required
                        value={lotForm.companyId}
                        options={companyOptions}
                        onChange={(value) => setLotForm((current) => ({ ...current, companyId: value }))}
                      />
                      <SelectField
                        label="Especie"
                        name="species"
                        required
                        value={lotForm.species}
                        options={[
                          { label: 'Litopenaeus vannamei', value: 'VANNAMEI' },
                          { label: 'Penaeus monodon', value: 'MONODON' },
                          { label: 'Otra', value: 'OTHER' },
                        ]}
                        onChange={(value) => setLotForm((current) => ({ ...current, species: value }))}
                      />
                      <div className="field--span-2">
                        <Field
                          label="Puerto de destino"
                          name="destinationPort"
                          autoComplete="off"
                          value={lotForm.destinationPort}
                          onChange={(value) =>
                            setLotForm((current) => ({ ...current, destinationPort: value }))
                          }
                        />
                      </div>
                      <button className="button button--span-2" type="submit" disabled={isPending}>
                        {isPending ? 'Registrando…' : 'Registrar lote'}
                      </button>
                    </fieldset>
                  </form>
                ) : null}
              </PanelCard>

              <LotTraceDetail
                trace={lotTrace}
                selectedLotId={selectedLotId}
                isLoading={isLotDetailLoading}
                error={lotDetailError}
                success={lotDetailSuccess}
                canGenerateReport={me.role === 'ADMIN' || me.role === 'SUPERVISOR'}
                isGeneratingReport={generatingReport}
                openingReportId={openingReportId}
                reportLinks={reportLinks}
                onRetry={() => {
                  if (token && selectedLotId) void loadLotDetail(selectedLotId, token);
                }}
                onGenerateReport={() => void handleGenerateReport()}
                onOpenReport={(reportId) => void handleOpenReport(reportId)}
              />
            </div>
          ) : null}

          {activeTab === 'evidencia' ? (
            <div className="tab-panel" id="panel-evidencia" role="tabpanel" aria-label="Evidencia">
              <PanelCard title="Evidencia de laboratorio" description="Proveniencia analítica por inspección; solo una firma webhook se considera verificada.">
                {inspections.length === 0 ? (
                  <EmptyState
                    title="Sin inspecciones registradas"
                    description="La evidencia aparecerá aquí cuando una inspección quede asociada a un lote."
                  />
                ) : (
                  <div className="inspection-list">
                    {inspections.map((inspection) => {
                      const isSigned = hasSignedAnalyticalEvidence(inspection);
                      const isSandbox = inspection.laboratoryEvidence?.environment === 'SANDBOX';
                      const hasSignedReference =
                        inspection.labResultSource === 'SIGNED_WEBHOOK' && !isSigned;
                      return (
                        <article key={inspection.id} className="inspection-record">
                          <div className="inspection-record__head">
                            <div>
                              <h3 className="record__title">{inspection.lot.batchCode}</h3>
                              <p className="record__meta">{inspection.lot.company.name}</p>
                            </div>
                            <span className={`status ${isSigned ? 'status--verified' : inspection.labConfirmed || hasSignedReference ? 'status--unverified' : ''}`}>
                              {isSandbox
                                ? 'Sandbox ficticio'
                                : isSigned
                                ? 'Laboratorio firmado'
                                : hasSignedReference
                                  ? 'Referencia firmada sin analítica'
                                : inspection.labConfirmed
                                  ? 'Entrada no verificada'
                                  : 'Resultado pendiente'}
                            </span>
                          </div>
                          <dl className="metric-grid">
                            <MetricCard
                              label={`${formatInspectionSource(inspection.source)} / Metabisulfito`}
                              value={inspection.metabisulfiteEstimated != null ? `${inspection.metabisulfiteEstimated} ppm` : 'No disponible'}
                            />
                            <MetricCard
                              label="Laboratorio / Metabisulfito"
                              value={inspection.labMetabisulfite != null ? `${inspection.labMetabisulfite} ppm` : 'Pendiente'}
                            />
                            <MetricCard
                              label={`${formatInspectionSource(inspection.source)} / WSSV`}
                              value={inspection.wssvDetected === null ? 'No disponible' : inspection.wssvDetected ? 'Detectado' : 'No detectado'}
                            />
                            <MetricCard
                              label="Laboratorio / WSSV"
                              value={inspection.labWssvResult === null ? 'Pendiente' : inspection.labWssvResult ? 'Detectado' : 'No detectado'}
                            />
                          </dl>
                          <p className="record__meta">Referencia: {inspection.labReportRef ?? 'Sin referencia'}</p>
                          {!inspection.laboratoryEvidence &&
                          !hasSignedReference &&
                          (me.role === 'ADMIN' || me.role === 'SUPERVISOR') ? (
                            <LabSimulationForm
                              disabled={simulatingLabId !== null}
                              isSubmitting={simulatingLabId === inspection.id}
                              onGenerate={(input) => void handleSimulateLaboratory(inspection.id, input)}
                            />
                          ) : null}
                          {inspection.laboratoryEvidence ? (
                            <div className="operational-note">
                              <p>Laboratorio: {inspection.laboratoryEvidence.laboratoryName} ({inspection.laboratoryEvidence.laboratoryCountryCode})</p>
                              <p>Entorno: {inspection.laboratoryEvidence.environment === 'PRODUCTION' ? 'Productivo' : 'SANDBOX FICTICIO - no certificable'}</p>
                              <p>
                                Acreditación declarada: {inspection.laboratoryEvidence.accreditationBody && inspection.laboratoryEvidence.accreditationNumber
                                  ? `${inspection.laboratoryEvidence.accreditationBody} / ${inspection.laboratoryEvidence.accreditationNumber}`
                                  : 'No declarada'}
                              </p>
                              {inspection.laboratoryEvidence.analyses.map((analysis) => (
                                <p key={`${analysis.analyte}-${analysis.sampleId}`}>
                                  {analysis.analyte}: {formatLaboratoryResult(analysis)} / muestra {analysis.sampleId} / {analysis.samplePart} / {analysis.methodCode} - {analysis.methodName}
                                </p>
                              ))}
                              <p>SHA-256 del certificado: {inspection.laboratoryEvidence.certificateSha256}</p>
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                )}
              </PanelCard>

              <PanelCard title="Lectura operativa" description="Criterios de interpretación para la mesa de control.">
                <ul className="operational-note">
                  <li>El cribado y la entrada manual no sustituyen evidencia analítica firmada.</li>
                  <li>Los resultados pendientes permanecen sin estado de confianza hasta recibir procedencia verificable.</li>
                  <li>Las reglas sin fuente o vigencia verificadas no deben interpretarse como autorización de embarque.</li>
                </ul>
              </PanelCard>
            </div>
          ) : null}

          {activeTab === 'mercados' ? (
            <div className="tab-panel" id="panel-mercados" role="tabpanel" aria-label="Mercados">
              <PanelCard title="Reglas de mercado" description={me.role === 'ADMIN' ? 'Edición regulatoria controlada.' : 'Consulta en modo de solo lectura.'}>
                {marketRules.length === 0 ? (
                  <EmptyState
                    title="Sin reglas disponibles"
                    description="No se encontraron reglas de mercado en el ámbito actual."
                  />
                ) : (
                  <div className="rule-list">
                    {marketRules.map((rule) => (
                      <MarketRuleCard
                        key={rule.id}
                        rule={rule}
                        onSave={handleUpdateRule}
                        onApprove={handleApproveRule}
                        onRevoke={handleRevokeRule}
                        canEdit={me.role === 'ADMIN'}
                        isBusy={isPending}
                      />
                    ))}
                  </div>
                )}
              </PanelCard>
            </div>
          ) : null}

          {activeTab === 'administracion' ? (
            <div className="tab-panel" id="panel-administracion" role="tabpanel" aria-label="Administración">
              <PanelCard title="Empresas" description="Entidades visibles dentro del ámbito de esta sesión.">
                {companies.length === 0 ? (
                  <EmptyState title="Sin empresas visibles" description="No hay empresas disponibles para esta sesión." />
                ) : (
                  <ul className="record-list">
                  {companies.map((company) => (
                    <li key={company.id} className="record">
                      <div>
                        <h3 className="record__title">{company.name}</h3>
                        <p className="record__meta">RUC {company.taxId} · {company.country}</p>
                      </div>
                      <span className="tag">{company._count?.lots ?? 0} lotes</span>
                    </li>
                  ))}
                  </ul>
                )}

                {me.role === 'ADMIN' ? (
                  <form className="form-block" onSubmit={handleCreateCompany}>
                    <h3 className="form-title">Registrar empresa</h3>
                    <fieldset className="form-grid form-grid--single" disabled={isPending}>
                      <Field label="Razón social" name="companyName" autoComplete="organization" required value={companyForm.name} onChange={(value) => setCompanyForm((current) => ({ ...current, name: value }))} />
                      <Field label="RUC" name="taxId" autoComplete="off" required value={companyForm.taxId} onChange={(value) => setCompanyForm((current) => ({ ...current, taxId: value }))} />
                      <Field label="País" name="country" autoComplete="country" required value={companyForm.country} onChange={(value) => setCompanyForm((current) => ({ ...current, country: value }))} />
                      <button className="button" type="submit" disabled={isPending}>{isPending ? 'Registrando…' : 'Registrar empresa'}</button>
                    </fieldset>
                  </form>
                ) : null}
              </PanelCard>

              <PanelCard title="Usuarios" description="Identidades y permisos operativos visibles.">
                {users.length === 0 ? (
                  <EmptyState title="Sin usuarios visibles" description="No hay usuarios disponibles para esta sesión." />
                ) : (
                  <ul className="record-list">
                  {users.map((user) => (
                    <li key={user.id} className="record">
                      <div>
                        <h3 className="record__title">{user.name}</h3>
                        <p className="record__meta">{user.email}</p>
                      </div>
                      <div className="session-block">
                        <span className="tag">{formatRole(user.role)}</span>
                        <span className="tag">{user.isActive ? 'Activo' : 'Inactivo'}</span>
                      </div>
                    </li>
                  ))}
                  </ul>
                )}
                {me.role === 'ADMIN' ? (
                  <form className="form-block" onSubmit={handleCreateUser}>
                    <h3 className="form-title">Crear usuario operativo</h3>
                    <fieldset className="form-grid" disabled={isPending}>
                      <Field label="Nombre completo" name="userName" autoComplete="name" required value={userForm.name} onChange={(value) => setUserForm((current) => ({ ...current, name: value }))} />
                      <Field label="Correo electrónico" name="userEmail" type="email" autoComplete="email" required value={userForm.email} onChange={(value) => setUserForm((current) => ({ ...current, email: value }))} />
                      <Field label="Contraseña temporal" name="temporaryPassword" type="password" autoComplete="new-password" required value={userForm.password} onChange={(value) => setUserForm((current) => ({ ...current, password: value }))} />
                      <SelectField label="Rol" name="userRole" required value={userForm.role} options={[{ label: 'Supervisor', value: 'SUPERVISOR' }, { label: 'Importador', value: 'IMPORTER' }, { label: 'Administrador', value: 'ADMIN' }]} onChange={(value) => setUserForm((current) => ({ ...current, role: value as Role }))} />
                      <SelectField label="Empresa" name="userCompany" value={userForm.companyId} options={[{ label: 'Sin empresa asignada', value: '' }, ...companyOptions]} onChange={(value) => setUserForm((current) => ({ ...current, companyId: value }))} />
                      <button className="button" type="submit" disabled={isPending}>{isPending ? 'Creando…' : 'Crear usuario'}</button>
                    </fieldset>
                  </form>
                ) : null}
              </PanelCard>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  );
}

function LotTraceDetail({
  trace,
  selectedLotId,
  isLoading,
  error,
  success,
  canGenerateReport,
  isGeneratingReport,
  openingReportId,
  reportLinks,
  onRetry,
  onGenerateReport,
  onOpenReport,
}: {
  trace: LotTrace | null;
  selectedLotId: string;
  isLoading: boolean;
  error: string | null;
  success: string | null;
  canGenerateReport: boolean;
  isGeneratingReport: boolean;
  openingReportId: string | null;
  reportLinks: Record<string, { reportUrl: string | null; publicReportUrl: string | null }>;
  onRetry: () => void;
  onGenerateReport: () => void;
  onOpenReport: (reportId: string) => void;
}) {
  if (!selectedLotId) {
    return (
      <PanelCard title="Detalle operativo del lote" description="Trazabilidad histórica y documentos del lote seleccionado.">
        <EmptyState
          title="Seleccione un lote"
          description="Use el selector o el código de la lista para abrir su detalle sin abandonar el dashboard."
        />
      </PanelCard>
    );
  }

  if (isLoading) {
    return (
      <PanelCard title="Detalle operativo del lote" description="Trazabilidad histórica y documentos del lote seleccionado.">
        <div className="detail-loading" role="status" aria-live="polite" aria-busy="true">
          <span className="detail-loading__line" aria-hidden="true" />
          Recuperando trazabilidad del lote…
        </div>
      </PanelCard>
    );
  }

  if (!trace) {
    return (
      <PanelCard title="Detalle operativo del lote" description="El resto del dashboard continúa disponible.">
        <StatusMessage error={error ?? 'No se pudo cargar el detalle del lote.'} success={null} />
        <button className="button button--secondary detail-retry" type="button" onClick={onRetry}>
          Reintentar detalle
        </button>
      </PanelCard>
    );
  }

  return (
    <PanelCard
      title={`${trace.batchCode} / ${trace.company.name}`}
      description="Snapshot operativo en vivo; los reportes listados mantienen su propia evidencia inmutable."
    >
      <div className="trace-detail" aria-live="polite">
        <StatusMessage error={error} success={success} />
        <div className="trace-detail__toolbar">
          <div>
            <p className="manifest-code">Empresa / lote</p>
            <p className="trace-detail__identity">{trace.company.name} · {trace.batchCode}</p>
          </div>
          {canGenerateReport ? (
            <button
              className="button"
              type="button"
              disabled={isGeneratingReport || trace.inspections.length === 0}
              onClick={onGenerateReport}
            >
              {isGeneratingReport ? 'Generando reporte…' : 'Generar reporte'}
            </button>
          ) : null}
        </div>

        <dl className="trace-facts">
          <MetricCard label="Empresa" value={`${trace.company.name} / RUC ${trace.company.taxId}`} />
          <MetricCard label="Especie" value={formatSpecies(trace.species)} />
          <MetricCard label="Peso" value={`${trace.weightKg} kg`} />
          <MetricCard label="Estado" value={formatLabel(trace.status)} />
          <MetricCard label="Finca de origen" value={trace.originFarm ?? 'No registrada'} />
          <MetricCard label="Cosecha" value={formatDate(trace.harvestDate)} />
          <MetricCard label="Contenedor" value={trace.containerId ?? 'No asignado'} />
          <MetricCard label="Puerto destino" value={trace.destinationPort ?? 'No asignado'} />
        </dl>

        <div className="trace-sections">
          <section className="trace-section trace-section--wide" aria-labelledby="trace-inspections-title">
            <header className="trace-section__head">
              <div>
                <p className="manifest-code">Historial</p>
                <h3 id="trace-inspections-title">Inspecciones y evidencia</h3>
              </div>
              <span className="tag">{trace.inspections.length}</span>
            </header>
            {trace.inspections.length === 0 ? (
              <EmptyState title="Sin inspecciones" description="El lote todavía no tiene inspecciones asociadas." />
            ) : (
              <div className="inspection-list">
                {trace.inspections.map((inspection) => {
                  const signedEvidence = hasSignedAnalyticalEvidence(inspection);
                  const sandboxEvidence = inspection.laboratoryEvidence?.environment === 'SANDBOX';
                  return (
                    <article className="inspection-record" key={inspection.id}>
                      <div className="inspection-record__head">
                        <div>
                          <h4 className="record__title">{formatDateTime(inspection.conductedAt)}</h4>
                          <p className="record__meta">{formatInspectionSource(inspection.source)} · {formatLabel(inspection.status)}</p>
                        </div>
                        <span className={`status ${signedEvidence ? 'status--verified' : 'status--unverified'}`}>
                          {sandboxEvidence ? 'Sandbox ficticio' : signedEvidence ? 'Laboratorio firmado' : 'Sin analítica firmada'}
                        </span>
                      </div>
                      <dl className="metric-grid">
                        <MetricCard label="Cribado WSSV" value={formatBooleanResult(inspection.wssvDetected)} />
                        <MetricCard label="Laboratorio WSSV" value={formatBooleanResult(inspection.labWssvResult)} />
                        <MetricCard label="Cribado metabisulfito" value={inspection.metabisulfiteEstimated == null ? 'No disponible' : `${inspection.metabisulfiteEstimated} ppm`} />
                        <MetricCard label="Laboratorio metabisulfito" value={inspection.labMetabisulfite == null ? 'No disponible' : `${inspection.labMetabisulfite} ppm`} />
                      </dl>
                      <p className="record__meta">Referencia de laboratorio: {inspection.labReportRef ?? 'Sin referencia'}</p>
                      {inspection.laboratoryEvidence ? (
                        <div className="laboratory-evidence">
                          <p><strong>{inspection.laboratoryEvidence.laboratoryName}</strong> / {inspection.laboratoryEvidence.laboratoryCountryCode}</p>
                          <p>Entorno: {inspection.laboratoryEvidence.environment === 'PRODUCTION' ? 'Productivo' : 'SANDBOX FICTICIO - no certificable'}</p>
                          <p>Acreditación declarada: {inspection.laboratoryEvidence.accreditationBody && inspection.laboratoryEvidence.accreditationNumber ? `${inspection.laboratoryEvidence.accreditationBody} / ${inspection.laboratoryEvidence.accreditationNumber}` : 'No declarada'}</p>
                          {inspection.laboratoryEvidence.analyses.map((analysis) => (
                            <p key={`${analysis.analyte}-${analysis.sampleId}`}>
                              {formatLabel(analysis.analyte)}: {formatLaboratoryResult(analysis)} / muestra {analysis.sampleId} / {formatLabel(analysis.samplePart)} / {analysis.methodCode} - {analysis.methodName}
                            </p>
                          ))}
                          <p className="hash-value">Certificado SHA-256: {inspection.laboratoryEvidence.certificateSha256}</p>
                        </div>
                      ) : (
                        <p className="record__meta">No hay evidencia analítica estructurada para esta inspección.</p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="trace-section" aria-labelledby="trace-market-title">
            <header className="trace-section__head">
              <div>
                <p className="manifest-code">Semáforo</p>
                <h3 id="trace-market-title">Estados de mercado</h3>
              </div>
              <span className="tag">{trace.lotMarketStatuses.length}</span>
            </header>
            {trace.lotMarketStatuses.length === 0 ? (
              <EmptyState title="Sin estados de mercado" description="No hay cálculos disponibles para este lote." />
            ) : (
              <ul className="trace-record-list">
                {trace.lotMarketStatuses.map((marketStatus) => (
                  <li key={marketStatus.id}>
                    <div className="trace-record-list__head">
                      <strong>{formatMarket(marketStatus.market)}</strong>
                      <span className={`status status--${marketStatus.trafficLight.toLowerCase()}`}>
                        {formatLabel(marketStatus.trafficLight)}
                      </span>
                    </div>
                    <p>{marketStatus.reason ?? 'Sin motivo registrado.'}</p>
                    <small>Actualizado {formatDateTime(marketStatus.updatedAt)}</small>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="trace-section" aria-labelledby="trace-health-title">
            <header className="trace-section__head">
              <div>
                <p className="manifest-code">Sanidad</p>
                <h3 id="trace-health-title">Registros sanitarios</h3>
              </div>
              <span className="tag">{trace.workerHealthRecords.length}</span>
            </header>
            {trace.workerHealthRecords.length === 0 ? (
              <EmptyState title="Sin registros sanitarios" description="No hay controles de personal asociados a este lote." />
            ) : (
              <ul className="trace-record-list">
                {trace.workerHealthRecords.map((record) => (
                  <li key={record.id}>
                    <div className="trace-record-list__head">
                      <strong>{record.worker.name}</strong>
                      <span className={`status ${record.isFitForWork ? 'status--green' : 'status--red'}`}>
                        {record.isFitForWork ? 'Apto' : 'No apto'}
                      </span>
                    </div>
                    <p>
                      Temperatura: {record.temperature == null ? 'No registrada' : `${record.temperature} °C`} · Síntomas: {record.hasSymptoms ? record.symptoms ?? 'Declarados' : 'No'} · Heridas: {record.hasHandWounds ? record.handWoundsDesc ?? 'Declaradas' : 'No'}
                    </p>
                    <small>{formatDateTime(record.recordedAt)} / registrado por {record.recordedBy.name}</small>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="trace-section trace-section--full" aria-labelledby="trace-reports-title">
            <header className="trace-section__head">
              <div>
                <p className="manifest-code">Documentos inmutables</p>
                <h3 id="trace-reports-title">Reportes y anclajes</h3>
              </div>
              <span className="tag">{trace.reports.length}</span>
            </header>
            {trace.reports.length === 0 ? (
              <EmptyState title="Sin reportes" description="Todavía no se ha generado un reporte para este lote." />
            ) : (
              <div className="report-record-list">
                {trace.reports.map((report) => {
                  const links = reportLinks[report.id];
                  const publicReportUrl = links?.publicReportUrl ?? resolvePublicReportUrl(report.qrData);
                  const reportUrl = links?.reportUrl ?? null;
                  const transactionUrl = safeExternalUrl(report.blockchainAnchor?.txUrl ?? null);
                  return (
                    <article className="report-record" key={report.id}>
                      <div className="report-record__head">
                        <div>
                          <h4>{formatDateTime(report.generatedAt)}</h4>
                          <p>{report.supersededAt ? `Reemplazado ${formatDateTime(report.supersededAt)}` : 'Reporte vigente'}</p>
                        </div>
                        <span className={`status ${report.supersededAt ? 'status--unverified' : 'status--verified'}`}>
                          {report.supersededAt ? 'Reemplazado' : 'Vigente'}
                        </span>
                      </div>
                      <dl className="report-integrity">
                        <div><dt>Snapshot SHA-256</dt><dd>{report.hash}</dd></div>
                        <div><dt>PDF SHA-256</dt><dd>{report.pdfHash ?? 'No disponible'}</dd></div>
                      </dl>
                      <div className="report-actions">
                        {publicReportUrl ? (
                          <a className="button button--secondary" href={publicReportUrl} target="_blank" rel="noreferrer">Abrir reporte público</a>
                        ) : null}
                        {reportUrl ? (
                          <a className="button button--secondary" href={reportUrl} target="_blank" rel="noreferrer">Abrir PDF</a>
                        ) : report.reportUrl ? (
                          <button className="button button--secondary" type="button" disabled={openingReportId !== null} onClick={() => onOpenReport(report.id)}>
                            {openingReportId === report.id ? 'Preparando PDF…' : 'Abrir PDF'}
                          </button>
                        ) : null}
                      </div>
                      {report.blockchainAnchor ? (
                        <div className="anchor-record">
                          <div className="trace-record-list__head">
                            <strong>Anclaje {report.blockchainAnchor.method}</strong>
                            <span className={`status ${report.blockchainAnchor.confirmedAt ? 'status--verified' : 'status--yellow'}`}>
                              {report.blockchainAnchor.confirmedAt ? 'Confirmado' : 'Pendiente'}
                            </span>
                          </div>
                          <p className="hash-value">Contenido SHA-256: {report.blockchainAnchor.contentHash}</p>
                          <p>Anclado {formatDateTime(report.blockchainAnchor.anchoredAt)}</p>
                          {transactionUrl ? <a href={transactionUrl} target="_blank" rel="noreferrer">Ver transacción {report.blockchainAnchor.txHash}</a> : null}
                        </div>
                      ) : (
                        <p className="record__meta">Reporte pendiente de anclaje.</p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </PanelCard>
  );
}

function DemoAccountSelector({
  onSelect,
}: {
  onSelect: (account: (typeof DEMO_ACCOUNTS)[number]) => void;
}) {
  return (
    <section className="demo-access" aria-labelledby="demo-access-title">
      <div className="demo-access__head">
        <div>
          <h3 id="demo-access-title">Credenciales de prueba</h3>
        </div>
        <span className="demo-access__badge">Demo</span>
      </div>
      <div className="demo-access__accounts">
        {DEMO_ACCOUNTS.map((account) => (
          <button
            key={account.email}
            className="demo-account"
            type="button"
            onClick={() => onSelect(account)}
            aria-label={`Usar acceso de ${account.role}`}
          >
            <span className="demo-account__identity">
              <strong>{account.role}</strong>
              <small>{account.scope}</small>
            </span>
            <span className="demo-account__credentials">
              <code>{account.email}</code>
              <code>{account.password}</code>
            </span>
            <span className="demo-account__action">Usar</span>
          </button>
        ))}
      </div>
      <p className="demo-access__note">
        Datos ficticios preparados exclusivamente para la presentación de Pristino.
      </p>
    </section>
  );
}

function Brand({ linked = true }: { linked?: boolean }) {
  const content = (
    <>
      <span className="brand-mark" aria-hidden="true">
        <Image
          className="brand-mark__image"
          src="/pristino-mark.png"
          alt=""
          width={72}
          height={72}
          priority
        />
      </span>
      <span>
        <span className="brand__word">Prístino</span>
        <span className="brand__descriptor">Control de exportación</span>
      </span>
    </>
  );

  if (!linked) {
    return <div className="brand">{content}</div>;
  }

  return (
    <a className="brand" href="#contenido" aria-label="Prístino, control de exportación">
      {content}
    </a>
  );
}

function TraceRail({ items }: { items: Array<[string, string, string]> }) {
  return (
    <ol className="seal-rail" aria-label="Cadena de trazabilidad">
      {items.map(([step, label, value]) => (
        <li key={`${step}-${label}`} className="seal-rail__item">
          <span className="seal-rail__step">{step}</span>
          <span className="seal-rail__label">{label}</span>
          <strong className="seal-rail__value">{value}</strong>
        </li>
      ))}
    </ol>
  );
}

function PanelCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="panel-card">
      <header className="panel-card__head">
        <div>
          <h2>{title}</h2>
          {description ? <p>{description}</p> : null}
        </div>
      </header>
      <div className="panel-card__body">{children}</div>
    </section>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <article className="stat">
      <p className="stat__label">{label}</p>
      <p className="stat__value">{value}</p>
    </article>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function LabSimulationForm({
  disabled,
  isSubmitting,
  onGenerate,
}: {
  disabled: boolean;
  isSubmitting: boolean;
  onGenerate: (input: LabSimulationInput) => void;
}) {
  const [metabisulfitePpm, setMetabisulfitePpm] = useState('42.6');
  const [wssvDetected, setWssvDetected] = useState(false);
  const parsedPpm = Number(metabisulfitePpm);
  const isValid =
    metabisulfitePpm.trim() !== '' &&
    Number.isFinite(parsedPpm) &&
    parsedPpm >= 0 &&
    parsedPpm <= 1000;

  return (
    <form
      className="operational-note form-block"
      onSubmit={(event) => {
        event.preventDefault();
        if (isValid) {
          onGenerate({ metabisulfitePpm: parsedPpm, wssvDetected });
        }
      }}
    >
      <p><strong>Preparar resultado ficticio</strong></p>
      <div className="form-grid">
        <Field
          label="Metabisulfito (mg/kg)"
          name="sandboxMetabisulfitePpm"
          type="number"
          min="0"
          step="0.1"
          disabled={disabled}
          required
          value={metabisulfitePpm}
          onChange={setMetabisulfitePpm}
        />
        <label className="check-field">
          <input
            checked={wssvDetected}
            disabled={disabled}
            type="checkbox"
            onChange={(event) => setWssvDetected(event.target.checked)}
          />
          WSSV detectado
        </label>
      </div>
      <p className="record__meta">
        Revise los valores antes de emitir. El expediente quedara inmutable y marcado como sandbox.
      </p>
      <button className="button button--ghost" type="submit" disabled={disabled || !isValid}>
        {isSubmitting ? 'Generando resultado ficticio...' : 'Emitir resultado ficticio'}
      </button>
    </form>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  );
}

function Field({
  label,
  name,
  type = 'text',
  autoComplete,
  required = false,
  disabled = false,
  min,
  step,
  value,
  onChange,
}: {
  label: string;
  name: string;
  type?: string;
  autoComplete?: string;
  required?: boolean;
  disabled?: boolean;
  min?: string;
  step?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        name={name}
        type={type}
        autoComplete={autoComplete}
        required={required}
        disabled={disabled}
        min={min}
        step={step}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function SelectField({
  label,
  name,
  value,
  options,
  required = false,
  disabled = false,
  onChange,
}: {
  label: string;
  name: string;
  value: string;
  options: Array<{ label: string; value: string }>;
  required?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select
        name={name}
        required={required}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function MarketRuleCard({
  rule,
  canEdit,
  isBusy,
  onSave,
  onApprove,
  onRevoke,
}: {
  rule: MarketRule;
  canEdit: boolean;
  isBusy: boolean;
  onSave: (
    market: string,
    payload: Partial<
      Pick<
        MarketRule,
        | 'maxMetabisulfitePpm'
        | 'wssvRequired'
        | 'isActive'
        | 'notes'
        | 'regulatoryVersion'
        | 'sourceUrl'
        | 'effectiveAt'
      >
    >,
  ) => void;
  onApprove: (market: string, sourceUrl: string, rationale: string) => void;
  onRevoke: (market: string, rationale: string) => void;
}) {
  const [ppm, setPpm] = useState(rule.maxMetabisulfitePpm?.toString() ?? '');
  const [notes, setNotes] = useState(rule.notes ?? '');
  const [regulatoryVersion, setRegulatoryVersion] = useState(rule.regulatoryVersion);
  const [sourceUrl, setSourceUrl] = useState(rule.sourceUrl ?? '');
  const [effectiveAt, setEffectiveAt] = useState(rule.effectiveAt?.slice(0, 10) ?? '');
  const [wssvRequired, setWssvRequired] = useState(rule.wssvRequired);
  const [isActive, setIsActive] = useState(rule.isActive);
  const [approvalRationale, setApprovalRationale] = useState(
    'Fuente oficial y alcance operativo revisados por administracion.',
  );

  return (
    <article className="rule-card">
      <div className="rule-card__head">
        <div>
          <p className="manifest-code">{rule.market}</p>
          <h3>{rule.name}</h3>
        </div>
        <span className="tag">
          {regulatoryApprovalLabel(rule)}
        </span>
      </div>

      <div className="form-grid form-grid--single">
        <Field label="Límite ppm" name={`${rule.market}-ppm`} type="number" min="0" step="0.01" disabled={!canEdit || isBusy} value={ppm} onChange={setPpm} />
        <Field label="Notas" name={`${rule.market}-notes`} disabled={!canEdit || isBusy} value={notes} onChange={setNotes} />
        <Field label="Versión regulatoria" name={`${rule.market}-version`} disabled={!canEdit || isBusy} value={regulatoryVersion} onChange={setRegulatoryVersion} />
        <Field label="Fuente oficial" name={`${rule.market}-source`} type="url" autoComplete="url" disabled={!canEdit || isBusy} value={sourceUrl} onChange={setSourceUrl} />
        <Field label="Vigente desde" name={`${rule.market}-effectiveAt`} type="date" disabled={!canEdit || isBusy} value={effectiveAt} onChange={setEffectiveAt} />
        <label className="check-field">
          <input checked={wssvRequired} disabled={!canEdit || isBusy} type="checkbox" onChange={() => setWssvRequired((value) => !value)} />
          Requiere WSSV limpio
        </label>
        <label className="check-field">
          <input checked={isActive} disabled={!canEdit || isBusy} type="checkbox" onChange={() => setIsActive((value) => !value)} />
          Regla activa
        </label>
        <Field label="Justificacion de revision" name={`${rule.market}-approval-rationale`} disabled={!canEdit || isBusy} value={approvalRationale} onChange={setApprovalRationale} />
      </div>

      {rule.approvalStatus === 'APPROVED' ? (
        <div className="manifest-card">
          <p>Aprobada por {rule.approvedBy?.name ?? 'administrador'} el {rule.approvedAt ? new Date(rule.approvedAt).toLocaleString('es-EC') : 'sin fecha'}.</p>
          <p>{regulatoryApprovalIsCurrent(rule) ? `La revisión caduca el ${regulatoryApprovalExpiresAt(rule.approvedAt!).toLocaleDateString('es-EC')}.` : 'La revisión regulatoria está vencida: requiere una nueva aprobación con fuentes vigentes.'}</p>
          <p className="hash-value">Hash regulatorio: {rule.approvalSnapshotHash}</p>
        </div>
      ) : null}

      {canEdit ? (
        <div className="rule-card__actions">
          <button
            type="button"
            className="button"
            disabled={isBusy}
            onClick={() =>
              onSave(rule.market, {
                maxMetabisulfitePpm: ppm ? Number(ppm) : null,
                notes,
                regulatoryVersion,
                sourceUrl: sourceUrl || null,
                effectiveAt: effectiveAt ? new Date(`${effectiveAt}T00:00:00.000Z`).toISOString() : null,
                wssvRequired,
                isActive,
              })
            }
          >
            {isBusy ? 'Guardando…' : 'Guardar cambios'}
          </button>

          {rule.approvalStatus === 'APPROVED' ? (
            <button type="button" className="button button--ghost" disabled={isBusy || approvalRationale.trim().length < 20} onClick={() => onRevoke(rule.market, approvalRationale)}>
              Revocar aprobacion
            </button>
          ) : (
            <button type="button" className="button button--ghost" disabled={isBusy || !sourceUrl || approvalRationale.trim().length < 20} onClick={() => onApprove(rule.market, sourceUrl, approvalRationale)}>
              Aprobar version
            </button>
          )}
        </div>
      ) : null}
    </article>
  );
}

function StatusMessage({ error, success }: { error: string | null; success: string | null }) {
  if (!error && !success) {
    return null;
  }

  return (
    <div className="message-stack" aria-live="polite" aria-atomic="true">
      {error ? <p className="message message--error" role="alert">{error}</p> : null}
      {success ? <p className="message message--success">{success}</p> : null}
    </div>
  );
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

async function apiRequest<T>(
  path: string,
  token: string | null,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  if (!apiBaseUrl) {
    throw new Error('El dashboard no está configurado para conectarse al API.');
  }

  const effectiveToken =
    typeof window === 'undefined'
      ? token
      : window.localStorage.getItem(TOKEN_STORAGE_KEY) ?? token;
  let response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(effectiveToken ? { Authorization: `Bearer ${effectiveToken}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (response.status === 401 && effectiveToken && typeof window !== 'undefined') {
    refreshPromise ??= refreshAccessToken();
    const refreshed = await refreshPromise.finally(() => {
      refreshPromise = null;
    });

    if (refreshed) {
      response = await fetch(`${apiBaseUrl}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${refreshed.accessToken}`,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } else {
      throw new Error('Tu sesión expiró. Inicia sesión nuevamente.');
    }
  }

  if (!response.ok) {
    const errorPayload = (await response.json().catch(() => null)) as
      | { message?: string | string[] }
      | null;

    if (Array.isArray(errorPayload?.message)) {
      throw new Error(normalizeApiErrorMessage(errorPayload.message.join(' '), response.status));
    }

    throw new Error(normalizeApiErrorMessage(errorPayload?.message ?? '', response.status));
  }

  return (await response.json()) as T;
}

async function refreshAccessToken() {
  const refreshToken = window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
  if (!refreshToken) {
    expireSession();
    return null;
  }

  try {
    if (!apiBaseUrl) {
      expireSession();
      return null;
    }

    const response = await fetch(`${apiBaseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!response.ok) {
      expireSession();
      return null;
    }

    const refreshed = (await response.json()) as AuthResponse;
    window.localStorage.setItem(TOKEN_STORAGE_KEY, refreshed.accessToken);
    window.localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshed.refreshToken);
    return refreshed;
  } catch {
    expireSession();
    return null;
  }
}

function clearStoredSession() {
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
}

function expireSession() {
  clearStoredSession();
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}

function formatInspectionSource(source: string) {
  if (source === 'MODEL_VALIDATED') return 'Modelo validado';
  if (source === 'MODEL_UNVALIDATED') return 'Cribado no validado';
  return 'Entrada manual';
}

function hasSignedAnalyticalEvidence(
  inspection: Pick<
    Inspection,
    'labResultSource' | 'labMetabisulfite' | 'labWssvResult' | 'laboratoryEvidence'
  >,
) {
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

function formatLaboratoryResult(analysis: NonNullable<Inspection['laboratoryEvidence']>['analyses'][number]) {
  if (analysis.numericResult !== null) {
    return `${analysis.numericResult} ${analysis.concentrationUnit ?? ''} (${analysis.concentrationBasis ?? 'BASE_NO_DECLARADA'})`.trim();
  }
  if (analysis.booleanResult === null) return 'No disponible';
  return analysis.booleanResult ? 'Detectado' : 'No detectado';
}

function withLaboratoryEvidence(trace: LotTrace, inspections: Inspection[]): LotTrace {
  const evidenceByInspection = new Map(
    inspections.map((inspection) => [inspection.id, inspection.laboratoryEvidence]),
  );

  return {
    ...trace,
    inspections: trace.inspections.map((inspection) => ({
      ...inspection,
      laboratoryEvidence:
        inspection.laboratoryEvidence ?? evidenceByInspection.get(inspection.id) ?? null,
    })),
  };
}

function DashboardToast({
  error,
  success,
  onDismiss,
}: {
  error: string | null;
  success: string | null;
  onDismiss: () => void;
}) {
  const message = error ?? success;
  if (!message) return null;

  const isError = Boolean(error);
  return (
    <div className={`dashboard-toast ${isError ? 'dashboard-toast--error' : 'dashboard-toast--success'}`} role={isError ? 'alert' : 'status'} aria-live="polite">
      <span className="dashboard-toast__marker" aria-hidden="true" />
      <p>{message}</p>
      <button type="button" onClick={onDismiss} aria-label="Cerrar notificacion">
        Cerrar
      </button>
    </div>
  );
}

function regulatoryApprovalExpiresAt(approvedAt: string) {
  const expiresAt = new Date(approvedAt);
  expiresAt.setUTCDate(expiresAt.getUTCDate() + 365);
  return expiresAt;
}

function regulatoryApprovalIsCurrent(rule: MarketRule) {
  return (
    rule.approvalStatus === 'APPROVED' &&
    rule.approvedAt !== null &&
    regulatoryApprovalExpiresAt(rule.approvedAt).getTime() > Date.now()
  );
}

function regulatoryApprovalLabel(rule: MarketRule) {
  if (rule.approvalStatus !== 'APPROVED') return 'Pendiente';
  return regulatoryApprovalIsCurrent(rule) ? 'Aprobada' : 'Vencida';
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
      ? `/public/report/${payload.hash}`
      : null;
  } catch {
    return null;
  }
}

function resolvePublicReportUrl(qrData: string) {
  const url = publicReportUrlFromQrData(qrData);
  if (!url) return null;
  if (typeof window === 'undefined') return url;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      parsed.protocol = window.location.protocol;
      parsed.host = window.location.host;
      return parsed.toString();
    }
  } catch {
    // fallback to original
  }
  return url;
}

function safeExternalUrl(value: string | null | undefined) {
  if (!value) return null;

  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function errorMessage(value: unknown) {
  return value instanceof Error ? value.message : 'Ocurrió un error inesperado.';
}

function formatDate(value: string | null) {
  if (!value) return 'No registrada';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No registrada' : date.toLocaleDateString('es-EC');
}

function formatDateTime(value: string | null) {
  if (!value) return 'No disponible';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No disponible' : date.toLocaleString('es-EC');
}

function formatBooleanResult(value: boolean | null) {
  if (value === null) return 'No disponible';
  return value ? 'Detectado' : 'No detectado';
}

function formatMarket(market: string) {
  if (market === 'EU') return 'Unión Europea';
  if (market === 'USA') return 'Estados Unidos';
  if (market === 'CHINA') return 'China';
  if (market === 'JAPAN') return 'Japón';
  return formatLabel(market);
}

function formatRole(role: Role) {
  if (role === 'ADMIN') return 'Administrador';
  if (role === 'SUPERVISOR') return 'Supervisor';
  return 'Importador';
}

function formatSpecies(species: string) {
  if (species === 'VANNAMEI') return 'Litopenaeus vannamei';
  if (species === 'MONODON') return 'Penaeus monodon';
  return formatLabel(species);
}

function formatLabel(value: string) {
  return value
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
