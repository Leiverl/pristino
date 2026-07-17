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

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ??
  'https://pristino-production.up.railway.app';
const TOKEN_STORAGE_KEY = 'pristino_dashboard_token';
const REFRESH_TOKEN_STORAGE_KEY = 'pristino_dashboard_refresh_token';
let refreshPromise: Promise<AuthResponse | null> | null = null;

const defaultRegisterForm = {
  email: '',
  password: '',
  name: '',
  role: 'ADMIN' as Role,
  companyId: '',
};

const defaultLotForm = {
  batchCode: '',
  companyId: '',
  species: 'VANNAMEI',
  weightKg: '0',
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
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [registerForm, setRegisterForm] = useState(defaultRegisterForm);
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

    setError('Ocurrio un error inesperado.');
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
      setRegisterForm((current) => ({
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

    startTransition(() => {
      void loadDashboard(token);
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

    startTransition(() => {
      void (async () => {
        try {
          const payload =
            authMode === 'login'
              ? loginForm
              : {
                  ...registerForm,
                  companyId: registerForm.companyId || undefined,
                };

          const response = await apiRequest<AuthResponse>(
            authMode === 'login' ? '/auth/login' : '/auth/register',
            null,
            'POST',
            payload,
          );

          window.localStorage.setItem(TOKEN_STORAGE_KEY, response.accessToken);
          window.localStorage.setItem(
            REFRESH_TOKEN_STORAGE_KEY,
            response.refreshToken,
          );
          setToken(response.accessToken);
          setSuccess(
            authMode === 'login'
              ? 'Sesion iniciada correctamente.'
              : 'Cuenta creada y sesion iniciada.',
          );
          setLoginForm({ email: '', password: '' });
          setRegisterForm(defaultRegisterForm);
        } catch (authError) {
          handleError(authError);
        }
      })();
    });
  }

  async function handleCreateCompany(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) {
      return;
    }

    setError(null);
    setSuccess(null);

    startTransition(() => {
      void (async () => {
        try {
          await apiRequest('/companies', token, 'POST', companyForm);
          setCompanyForm({ name: '', taxId: '', country: 'EC' });
          setSuccess('Empresa creada.');
          await loadDashboard(token);
        } catch (requestError) {
          handleError(requestError);
        }
      })();
    });
  }

  async function handleCreateLot(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) {
      return;
    }

    setError(null);
    setSuccess(null);

    startTransition(() => {
      void (async () => {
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
      })();
    });
  }

  async function handleCreateUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;

    setError(null);
    setSuccess(null);
    startTransition(() => {
      void (async () => {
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
      })();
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

    startTransition(() => {
      void (async () => {
        try {
          await apiRequest(`/market-rules/${market}`, token, 'PATCH', payload);
          setSuccess(`Regla ${market} actualizada.`);
          await loadDashboard(token);
        } catch (requestError) {
          handleError(requestError);
        }
      })();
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
    setSuccess('Sesion cerrada.');
  }

  if (!token || !me) {
    return (
      <main className="min-h-screen bg-slate-950 px-6 py-12 text-white">
        <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="rounded-3xl border border-white/10 bg-white/5 p-8 shadow-2xl shadow-cyan-950/30 backdrop-blur">
            <p className="text-sm font-semibold uppercase tracking-[0.24em] text-cyan-300">
              Pristino Dashboard
            </p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              Controla lotes, mercados y decisiones antes del embarque.
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-300">
              Inicia sesion o crea la primera cuenta administradora para operar el
              backend de Pristino desde web.
            </p>
          </section>

          <section className="rounded-3xl border border-white/10 bg-slate-900 p-8 shadow-xl shadow-black/30">
            <div className="flex gap-2 rounded-full bg-white/5 p-1 text-sm">
              {(['register', 'login'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`flex-1 rounded-full px-4 py-2 transition ${
                    authMode === mode ? 'bg-cyan-400 text-slate-950' : 'text-slate-300'
                  }`}
                  onClick={() => setAuthMode(mode)}
                >
                  {mode === 'register' ? 'Crear cuenta' : 'Entrar'}
                </button>
              ))}
            </div>

            <form className="mt-6 flex flex-col gap-4" onSubmit={handleAuthSubmit}>
              {authMode === 'register' ? (
                <>
                  <Field
                    label="Nombre"
                    value={registerForm.name}
                    onChange={(value) => setRegisterForm((current) => ({ ...current, name: value }))}
                  />
                  <Field
                    label="Email"
                    type="email"
                    value={registerForm.email}
                    onChange={(value) => setRegisterForm((current) => ({ ...current, email: value }))}
                  />
                  <Field
                    label="Password"
                    type="password"
                    value={registerForm.password}
                    onChange={(value) => setRegisterForm((current) => ({ ...current, password: value }))}
                  />
                  <SelectField
                    label="Rol"
                    value={registerForm.role}
                    options={[
                      { label: 'ADMIN', value: 'ADMIN' },
                      { label: 'SUPERVISOR', value: 'SUPERVISOR' },
                      { label: 'IMPORTER', value: 'IMPORTER' },
                    ]}
                    onChange={(value) =>
                      setRegisterForm((current) => ({ ...current, role: value as Role }))
                    }
                  />
                  <SelectField
                    label="Empresa"
                    value={registerForm.companyId}
                    options={[{ label: 'Sin empresa', value: '' }, ...companyOptions]}
                    onChange={(value) =>
                      setRegisterForm((current) => ({ ...current, companyId: value }))
                    }
                  />
                </>
              ) : (
                <>
                  <Field
                    label="Email"
                    type="email"
                    value={loginForm.email}
                    onChange={(value) => setLoginForm((current) => ({ ...current, email: value }))}
                  />
                  <Field
                    label="Password"
                    type="password"
                    value={loginForm.password}
                    onChange={(value) => setLoginForm((current) => ({ ...current, password: value }))}
                  />
                </>
              )}

              <button
                type="submit"
                className="rounded-2xl bg-cyan-400 px-4 py-3 font-semibold text-slate-950 transition hover:bg-cyan-300"
                disabled={isPending}
              >
                {isPending ? 'Procesando...' : authMode === 'register' ? 'Crear cuenta' : 'Entrar'}
              </button>
            </form>

            <StatusMessage error={error} success={success} />
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-8">
        <section className="flex flex-col gap-4 rounded-3xl border border-white/10 bg-white/5 p-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.24em] text-cyan-300">
              Operacion activa
            </p>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight">
              Bienvenido, {me.name}.
            </h1>
            <p className="mt-3 text-slate-300">
              Rol: {me.role}. Empresa: {me.company?.name ?? 'Sin empresa asignada'}.
            </p>
          </div>

          <button
            type="button"
            onClick={logout}
            className="rounded-2xl border border-white/10 px-4 py-3 text-sm font-medium text-slate-200 transition hover:bg-white/10"
          >
            Cerrar sesion
          </button>
        </section>

        <StatusMessage error={error} success={success} />

        <section className="grid gap-4 md:grid-cols-4">
          <StatCard label="Empresas" value={companies.length} />
          <StatCard label="Usuarios" value={users.length} />
          <StatCard label="Lotes" value={lots.length} />
          <StatCard label="Inspecciones" value={inspections.length} />
        </section>

        <section className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <Panel title="Empresas">
            <div className="space-y-3">
              {companies.map((company) => (
                <div key={company.id} className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="font-semibold text-white">{company.name}</h3>
                      <p className="mt-1 text-sm text-slate-300">RUC: {company.taxId}</p>
                    </div>
                    <span className="rounded-full bg-cyan-400/10 px-3 py-1 text-xs text-cyan-300">
                      {company._count?.lots ?? 0} lotes
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {me.role === 'ADMIN' ? (
              <form className="mt-6 grid gap-3" onSubmit={handleCreateCompany}>
                <Field
                  label="Nueva empresa"
                  value={companyForm.name}
                  onChange={(value) => setCompanyForm((current) => ({ ...current, name: value }))}
                />
                <Field
                  label="RUC"
                  value={companyForm.taxId}
                  onChange={(value) => setCompanyForm((current) => ({ ...current, taxId: value }))}
                />
                <Field
                  label="Pais"
                  value={companyForm.country}
                  onChange={(value) => setCompanyForm((current) => ({ ...current, country: value }))}
                />
                <button className="rounded-2xl bg-cyan-400 px-4 py-3 font-semibold text-slate-950" type="submit">
                  Crear empresa
                </button>
              </form>
            ) : null}
          </Panel>

          <Panel title="Usuarios">
            <div className="space-y-3">
              {users.map((user) => (
                <div key={user.id} className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-white">{user.name}</h3>
                      <p className="text-sm text-slate-300">{user.email}</p>
                    </div>
                    <div className="flex gap-2 text-xs">
                      <span className="rounded-full bg-white/5 px-3 py-1 text-slate-300">{user.role}</span>
                      <span className="rounded-full bg-emerald-400/10 px-3 py-1 text-emerald-300">
                        {user.isActive ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {me.role === 'ADMIN' ? (
              <form className="mt-6 grid gap-3" onSubmit={handleCreateUser}>
                <Field
                  label="Nombre"
                  value={userForm.name}
                  onChange={(value) => setUserForm((current) => ({ ...current, name: value }))}
                />
                <Field
                  label="Email"
                  type="email"
                  value={userForm.email}
                  onChange={(value) => setUserForm((current) => ({ ...current, email: value }))}
                />
                <Field
                  label="Password temporal"
                  type="password"
                  value={userForm.password}
                  onChange={(value) => setUserForm((current) => ({ ...current, password: value }))}
                />
                <SelectField
                  label="Rol"
                  value={userForm.role}
                  options={[
                    { label: 'SUPERVISOR', value: 'SUPERVISOR' },
                    { label: 'IMPORTER', value: 'IMPORTER' },
                    { label: 'ADMIN', value: 'ADMIN' },
                  ]}
                  onChange={(value) =>
                    setUserForm((current) => ({ ...current, role: value as Role }))
                  }
                />
                <SelectField
                  label="Empresa"
                  value={userForm.companyId}
                  options={[{ label: 'Sin empresa', value: '' }, ...companyOptions]}
                  onChange={(value) =>
                    setUserForm((current) => ({ ...current, companyId: value }))
                  }
                />
                <button
                  className="rounded-2xl bg-cyan-400 px-4 py-3 font-semibold text-slate-950"
                  type="submit"
                >
                  Crear usuario
                </button>
              </form>
            ) : null}
          </Panel>
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.25fr_0.75fr]">
          <Panel title="Lotes">
            <div className="overflow-hidden rounded-2xl border border-white/10">
              <table className="min-w-full divide-y divide-white/10 text-left text-sm">
                <thead className="bg-white/5 text-slate-300">
                  <tr>
                    <th className="px-4 py-3 font-medium">Lote</th>
                    <th className="px-4 py-3 font-medium">Empresa</th>
                    <th className="px-4 py-3 font-medium">Peso</th>
                    <th className="px-4 py-3 font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 bg-slate-950/40 text-slate-100">
                  {lots.map((lot) => (
                    <tr key={lot.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium">{lot.batchCode}</p>
                        <p className="text-xs text-slate-400">{lot.species}</p>
                      </td>
                      <td className="px-4 py-3">{lot.company.name}</td>
                      <td className="px-4 py-3">{lot.weightKg} kg</td>
                      <td className="px-4 py-3">{lot.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form className="mt-6 grid gap-3 md:grid-cols-2" onSubmit={handleCreateLot}>
              <Field
                label="Codigo de lote"
                value={lotForm.batchCode}
                onChange={(value) => setLotForm((current) => ({ ...current, batchCode: value }))}
              />
              <Field
                label="Peso (kg)"
                type="number"
                value={lotForm.weightKg}
                onChange={(value) => setLotForm((current) => ({ ...current, weightKg: value }))}
              />
              <SelectField
                label="Empresa"
                value={lotForm.companyId}
                options={companyOptions}
                onChange={(value) => setLotForm((current) => ({ ...current, companyId: value }))}
              />
              <SelectField
                label="Especie"
                value={lotForm.species}
                options={[
                  { label: 'VANNAMEI', value: 'VANNAMEI' },
                  { label: 'MONODON', value: 'MONODON' },
                  { label: 'OTHER', value: 'OTHER' },
                ]}
                onChange={(value) => setLotForm((current) => ({ ...current, species: value }))}
              />
              <div className="md:col-span-2">
                <Field
                  label="Puerto destino"
                  value={lotForm.destinationPort}
                  onChange={(value) =>
                    setLotForm((current) => ({ ...current, destinationPort: value }))
                  }
                />
              </div>
              <button className="rounded-2xl bg-cyan-400 px-4 py-3 font-semibold text-slate-950 md:col-span-2" type="submit">
                Crear lote
              </button>
            </form>
          </Panel>

          <Panel title="Reglas de mercado">
            <div className="space-y-4">
              {marketRules.map((rule) => (
                <MarketRuleCard key={rule.id} rule={rule} onSave={handleUpdateRule} canEdit={me.role === 'ADMIN'} />
              ))}
            </div>
          </Panel>
        </section>

        <section className="grid gap-6 xl:grid-cols-[1fr_1fr]">
          <Panel title="Feedback laboratorio">
            <div className="space-y-3">
              {inspections.length === 0 ? (
                <p className="text-sm leading-7 text-slate-300">
                  Todavia no hay inspecciones registradas.
                </p>
              ) : (
                inspections.slice(0, 8).map((inspection) => (
                  <article
                    key={inspection.id}
                    className="rounded-2xl border border-white/10 bg-slate-950/40 p-4"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="font-semibold text-white">
                          {inspection.lot.batchCode}
                        </h3>
                        <p className="mt-1 text-sm text-slate-300">
                          {inspection.lot.company.name}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          inspection.labConfirmed
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                          {inspection.labResultSource === 'SIGNED_WEBHOOK'
                            ? 'Laboratorio firmado'
                            : inspection.labConfirmed
                              ? 'Entrada no verificada'
                              : 'Pendiente'}
                      </span>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <MetricCard
                        label={`${formatInspectionSource(inspection.source)} metabisulfito`}
                        value={
                          inspection.metabisulfiteEstimated !== null &&
                          inspection.metabisulfiteEstimated !== undefined
                            ? `${inspection.metabisulfiteEstimated} ppm`
                            : 'N/A'
                        }
                      />
                      <MetricCard
                        label="Lab metabisulfito"
                        value={
                          inspection.labMetabisulfite !== null &&
                          inspection.labMetabisulfite !== undefined
                            ? `${inspection.labMetabisulfite} ppm`
                            : 'Pendiente'
                        }
                      />
                      <MetricCard
                        label={`${formatInspectionSource(inspection.source)} WSSV`}
                        value={
                          inspection.wssvDetected === null
                            ? 'N/A'
                            : inspection.wssvDetected
                              ? 'Detectado'
                              : 'No detectado'
                        }
                      />
                      <MetricCard
                        label="Lab WSSV"
                        value={
                          inspection.labWssvResult === null
                            ? 'Pendiente'
                            : inspection.labWssvResult
                              ? 'Detectado'
                              : 'No detectado'
                        }
                      />
                    </div>

                    <p className="mt-3 text-xs text-slate-400">
                      Ref laboratorio: {inspection.labReportRef ?? 'Sin referencia'}
                    </p>
                  </article>
                ))
              )}
            </div>
          </Panel>

          <Panel title="Lectura operativa">
            <div className="space-y-3 text-sm leading-7 text-slate-300">
              <p>
                Usa esta tabla para comparar la prediccion del modelo contra el
                dato de laboratorio real y detectar descalibraciones.
              </p>
              <p>
                Cuando el laboratorio devuelva resultados, puedes alimentar el
                endpoint <code>/webhooks/lab-result</code> con el ID de la
                inspeccion y la referencia del informe.
              </p>
              <p>
                Esto deja lista la base del feedback loop para mejorar el modelo
                de metabisulfito y validar WSSV lote por lote.
              </p>
            </div>
          </Panel>
        </section>
      </div>
    </main>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-white/10 bg-white/5 p-6 shadow-lg shadow-black/20">
      <h2 className="text-xl font-semibold text-white">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <article className="rounded-2xl border border-white/10 bg-white/5 p-5">
      <p className="text-sm uppercase tracking-[0.2em] text-slate-400">{label}</p>
      <p className="mt-3 text-3xl font-semibold text-white">{value}</p>
    </article>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-3">
      <p className="text-xs uppercase tracking-[0.2em] text-slate-400">{label}</p>
      <p className="mt-2 text-sm font-medium text-slate-100">{value}</p>
    </div>
  );
}

function Field({
  label,
  type = 'text',
  value,
  onChange,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-2 text-sm text-slate-300">
      <span>{label}</span>
      <input
        className="rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ label: string; value: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-2 text-sm text-slate-300">
      <span>{label}</span>
      <select
        className="rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-white outline-none transition focus:border-cyan-400"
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
  onSave,
}: {
  rule: MarketRule;
  canEdit: boolean;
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
    <article className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-cyan-300">{rule.market}</p>
          <h3 className="mt-1 font-semibold text-white">{rule.name}</h3>
        </div>
        <span className="rounded-full bg-white/5 px-3 py-1 text-xs text-slate-300">
          {isActive ? 'Activo' : 'Inactivo'}
        </span>
      </div>

      <div className="mt-4 grid gap-3">
        <Field label="Limite ppm" type="number" value={ppm} onChange={setPpm} />
        <Field label="Notas" value={notes} onChange={setNotes} />
        <Field label="Version regulatoria" value={regulatoryVersion} onChange={setRegulatoryVersion} />
        <Field label="Fuente oficial" type="url" value={sourceUrl} onChange={setSourceUrl} />
        <Field label="Vigente desde" type="date" value={effectiveAt} onChange={setEffectiveAt} />
        <label className="flex items-center gap-3 text-sm text-slate-300">
          <input checked={wssvRequired} type="checkbox" onChange={() => setWssvRequired((value) => !value)} />
          Requiere WSSV limpio
        </label>
        <label className="flex items-center gap-3 text-sm text-slate-300">
          <input checked={isActive} type="checkbox" onChange={() => setIsActive((value) => !value)} />
          Regla activa
        </label>
      </div>

      {canEdit ? (
        <button
          type="button"
          className="mt-4 rounded-2xl bg-cyan-400 px-4 py-3 font-semibold text-slate-950"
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
          Guardar cambios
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
    <div className="mt-4 space-y-2">
      {error ? <p className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</p> : null}
      {success ? <p className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{success}</p> : null}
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

    throw new Error(errorPayload?.message ?? 'Request failed.');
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
