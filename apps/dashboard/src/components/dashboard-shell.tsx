'use client';

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react';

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
  lot: {
    id: string;
    batchCode: string;
    company: {
      name: string;
    };
  };
};

type AuthResponse = {
  accessToken: string;
  refreshToken: string;
  user: User;
};

type SectionTab = 'resumen' | 'lotes' | 'evidencia' | 'mercados' | 'administracion';

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ??
  'https://pristino-production.up.railway.app';
const TOKEN_STORAGE_KEY = 'pristino_dashboard_token';
const REFRESH_TOKEN_STORAGE_KEY = 'pristino_dashboard_refresh_token';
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

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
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

  function logout() {
    const refreshToken = window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
    if (refreshToken) {
      void apiRequest('/auth/logout', null, 'POST', { refreshToken }).catch(() => undefined);
    }
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    setToken(null);
    setMe(null);
    setUsers([]);
    setCompanies([]);
    setLots([]);
    setMarketRules([]);
    setInspections([]);
    setSuccess('Sesión cerrada.');
  }

  if (token && !me) {
    return (
      <main className="app-frame loading-frame" aria-busy={!error}>
        <section className="loading-manifest" aria-live="polite">
          <p className="manifest-code">PRT / Sesión de operaciones</p>
          <h1>{error ? 'No fue posible abrir el manifiesto' : 'Recuperando manifiesto operativo'}</h1>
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
        <div className="shell auth-layout">
          <section className="auth-copy">
            <Brand linked={false} />
            <p className="eyebrow">Control preexportación / Ecuador</p>
            <h1>Custodia clara antes del embarque.</h1>
            <p className="auth-copy__intro">
              Lotes, inspecciones y evidencia de mercado organizados como un manifiesto
              verificable, desde planta hasta puerto de destino.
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
              <p className="manifest-code">Acceso restringido</p>
              <h2 id="auth-title">Terminal de operaciones</h2>
              <p>Use las credenciales asignadas por la administración de su operación.</p>
            </header>

            <form onSubmit={handleAuthSubmit} aria-busy={isPending}>
              <fieldset className="form-grid form-grid--single" disabled={isPending}>
                <Field
                  label="Correo electrónico"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={loginForm.email}
                  onChange={(value) => setLoginForm((current) => ({ ...current, email: value }))}
                />
                <Field
                  label="Contraseña"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={loginForm.password}
                  onChange={(value) => setLoginForm((current) => ({ ...current, password: value }))}
                />
                <button className="button" type="submit" disabled={isPending}>
                  {isPending ? 'Procesando…' : 'Abrir manifiesto'}
                </button>
                <p className="message">
                  Las cuentas se crean desde una sesión administrativa. El alta inicial se
                  realiza fuera del navegador con el secreto de arranque.
                </p>
              </fieldset>
            </form>

            <StatusMessage error={error} success={success} />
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
              {theme === 'light' ? '\u263E' : '\u2600'}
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
        <StatusMessage error={error} success={success} />

        <div className="tab-content">
          {activeTab === 'resumen' ? (
            <div className="tab-panel" id="panel-resumen" role="tabpanel" aria-label="Resumen">
              <section className="overview">
                <div>
                  <p className="eyebrow">Manifiesto operativo / Sesión activa</p>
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
                          <tr key={lot.id}>
                            <td data-label="Lote">
                              <strong>{lot.batchCode}</strong>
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
                    {inspections.slice(0, 8).map((inspection) => {
                      const isSigned = hasSignedAnalyticalEvidence(inspection);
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
                              {isSigned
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

function Brand({ linked = true }: { linked?: boolean }) {
  const content = (
    <>
      <span className="brand-mark" aria-hidden="true">
        <span className="brand-mark__tick" />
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
}) {
  const [ppm, setPpm] = useState(rule.maxMetabisulfitePpm?.toString() ?? '');
  const [notes, setNotes] = useState(rule.notes ?? '');
  const [regulatoryVersion, setRegulatoryVersion] = useState(rule.regulatoryVersion);
  const [sourceUrl, setSourceUrl] = useState(rule.sourceUrl ?? '');
  const [effectiveAt, setEffectiveAt] = useState(rule.effectiveAt?.slice(0, 10) ?? '');
  const [wssvRequired, setWssvRequired] = useState(rule.wssvRequired);
  const [isActive, setIsActive] = useState(rule.isActive);

  return (
    <article className="rule-card">
      <div className="rule-card__head">
        <div>
          <p className="manifest-code">{rule.market}</p>
          <h3>{rule.name}</h3>
        </div>
        <span className="tag">
          {isActive ? 'Activo' : 'Inactivo'}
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
      </div>

      {canEdit ? (
        <button
          type="button"
          className="button form-block"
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

async function apiRequest<T>(
  path: string,
  token: string | null,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const effectiveToken =
    typeof window === 'undefined'
      ? token
      : window.localStorage.getItem(TOKEN_STORAGE_KEY) ?? token;
  let response = await fetch(`${API_URL}${path}`, {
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
      response = await fetch(`${API_URL}${path}`, {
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

    throw new Error(errorPayload?.message ?? 'La solicitud no pudo completarse.');
  }

  return (await response.json()) as T;
}

async function refreshAccessToken() {
  const refreshToken = window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
  if (!refreshToken) {
    return null;
  }

  const response = await fetch(`${API_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });

  if (!response.ok) {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
    return null;
  }

  const refreshed = (await response.json()) as AuthResponse;
  window.localStorage.setItem(TOKEN_STORAGE_KEY, refreshed.accessToken);
  window.localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshed.refreshToken);
  return refreshed;
}

function formatInspectionSource(source: string) {
  if (source === 'MODEL_VALIDATED') return 'Modelo validado';
  if (source === 'MODEL_UNVALIDATED') return 'Cribado no validado';
  return 'Entrada manual';
}

function hasSignedAnalyticalEvidence(inspection: Inspection) {
  return (
    inspection.labResultSource === 'SIGNED_WEBHOOK' &&
    (inspection.labMetabisulfite !== null || inspection.labWssvResult !== null)
  );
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
