import Image from 'next/image';
import { notFound } from 'next/navigation';

type PublicReportPageProps = {
  params: Promise<{
    hash: string;
  }>;
};

type PublicReport = {
  hash: string;
  generatedAt: string;
  qrImageUrl: string | null;
  blockchainAnchor: {
    id: string;
    method: string;
    signature: string | null;
    anchoredAt: string;
  } | null;
  lot: {
    batchCode: string;
    species: string;
    weightKg: number;
    originFarm: string | null;
    destinationPort: string | null;
    company: {
      name: string;
      taxId: string;
    };
    workerHealthRecords: Array<{
      id: string;
      temperature: number | null;
      hasSymptoms: boolean;
      symptoms: string | null;
      hasHandWounds: boolean;
      handWoundsDesc: string | null;
      isFitForWork: boolean;
      recordedAt: string;
      worker: {
        name: string;
        email: string;
      };
    }>;
    lotMarketStatuses: Array<{
      market: string;
      trafficLight: string;
      reason: string | null;
    }>;
    inspections: Array<{
      wssvDetected: boolean | null;
      wssvConfidence: number | null;
      wssvLesionCount: number | null;
      metabisulfiteEstimated: number | null;
      metabisulfiteMin: number | null;
      metabisulfiteMax: number | null;
    }>;
  };
};

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export default async function PublicReportPage({ params }: PublicReportPageProps) {
  const { hash } = await params;
  const report = await getPublicReport(hash);

  if (!report) {
    notFound();
  }

  const inspection = report.lot.inspections[0] ?? null;

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-10 text-white">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <section className="rounded-3xl border border-white/10 bg-white/5 p-8 shadow-2xl shadow-cyan-950/20">
          <p className="text-sm font-semibold uppercase tracking-[0.24em] text-cyan-300">
            Pristino Trace
          </p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-balance">
            Reporte publico del lote {report.lot.batchCode}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300">
            Evidencia digital de control pre-exportacion y trazabilidad sanitaria generada por Pristino.
          </p>
        </section>

        <section className="grid gap-6 lg:grid-cols-[1fr_0.8fr]">
          <article className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <h2 className="text-xl font-semibold">Datos del lote</h2>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <DataRow label="Empresa" value={report.lot.company.name} />
              <DataRow label="RUC" value={report.lot.company.taxId} />
              <DataRow label="Especie" value={report.lot.species} />
              <DataRow label="Peso" value={`${report.lot.weightKg} kg`} />
              <DataRow label="Finca" value={report.lot.originFarm ?? 'No registrada'} />
              <DataRow label="Destino" value={report.lot.destinationPort ?? 'No registrado'} />
              <DataRow label="Generado" value={new Date(report.generatedAt).toLocaleString('es-EC')} />
              <DataRow label="Hash" value={report.hash.slice(0, 24)} />
            </dl>
          </article>

          <article className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <h2 className="text-xl font-semibold">Verificacion</h2>
            <div className="mt-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-200">
              Documento verificado digitalmente.
            </div>
            <dl className="mt-5 space-y-3 text-sm text-slate-300">
              <div>
                <dt className="text-xs uppercase tracking-[0.2em] text-slate-400">Metodo</dt>
                <dd className="mt-1">{report.blockchainAnchor?.method ?? 'Pendiente de anclaje'}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.2em] text-slate-400">Anchor ID</dt>
                <dd className="mt-1">{report.blockchainAnchor?.id ?? 'No disponible'}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.2em] text-slate-400">Firma</dt>
                <dd className="mt-1 break-all">
                  {report.blockchainAnchor?.signature?.slice(0, 40) ?? 'No disponible'}
                </dd>
              </div>
            </dl>
            {report.qrImageUrl ? (
              <Image
                alt="QR del reporte"
                className="mt-5 w-full rounded-2xl bg-white p-4"
                src={report.qrImageUrl}
                width={720}
                height={720}
              />
            ) : null}
          </article>
        </section>

        <section className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          <article className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <h2 className="text-xl font-semibold">Inspeccion</h2>
            {inspection ? (
              <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                <DataRow label="WSSV" value={inspection.wssvDetected ? 'Detectado' : 'No detectado'} />
                <DataRow label="Confianza" value={inspection.wssvConfidence?.toFixed(2) ?? 'N/A'} />
                <DataRow label="Lesiones" value={String(inspection.wssvLesionCount ?? 0)} />
                <DataRow
                  label="Metabisulfito"
                  value={
                    inspection.metabisulfiteEstimated !== null && inspection.metabisulfiteEstimated !== undefined
                      ? `${inspection.metabisulfiteEstimated} ppm`
                      : 'N/A'
                  }
                />
                <DataRow
                  label="Rango"
                  value={
                    inspection.metabisulfiteMin !== null &&
                    inspection.metabisulfiteMin !== undefined &&
                    inspection.metabisulfiteMax !== null &&
                    inspection.metabisulfiteMax !== undefined
                      ? `${inspection.metabisulfiteMin} - ${inspection.metabisulfiteMax} ppm`
                      : 'N/A'
                  }
                />
              </dl>
            ) : (
              <p className="mt-5 text-slate-300">No hay inspeccion disponible.</p>
            )}
          </article>

          <article className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <h2 className="text-xl font-semibold">Semaforo por mercado</h2>
            <div className="mt-5 space-y-3">
              {report.lot.lotMarketStatuses.map((status) => (
                <div key={status.market} className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="font-semibold">{status.market}</h3>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badgeClassName(status.trafficLight)}`}>
                      {status.trafficLight}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-300">
                    {status.reason ?? 'Sin observaciones.'}
                  </p>
                </div>
              ))}
            </div>
          </article>
        </section>

        <section className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
          <h2 className="text-xl font-semibold">Trazabilidad sanitaria</h2>
          {report.lot.workerHealthRecords.length === 0 ? (
            <p className="mt-5 text-slate-300">No hay registros sanitarios cargados para este lote.</p>
          ) : (
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {report.lot.workerHealthRecords.map((record) => (
                <article key={record.id} className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h3 className="font-semibold text-white">{record.worker.name}</h3>
                      <p className="text-sm text-slate-400">{record.worker.email}</p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${record.isFitForWork ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
                      {record.isFitForWork ? 'Apto' : 'No apto'}
                    </span>
                  </div>
                  <dl className="mt-4 space-y-2 text-sm text-slate-300">
                    <div>
                      <dt className="text-xs uppercase tracking-[0.2em] text-slate-500">Temperatura</dt>
                      <dd className="mt-1">{record.temperature ?? 'N/A'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-[0.2em] text-slate-500">Sintomas</dt>
                      <dd className="mt-1">{record.hasSymptoms ? record.symptoms ?? 'Reportados' : 'No'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-[0.2em] text-slate-500">Heridas en manos</dt>
                      <dd className="mt-1">{record.hasHandWounds ? record.handWoundsDesc ?? 'Si' : 'No'}</dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

async function getPublicReport(hash: string): Promise<PublicReport | null> {
  const response = await fetch(`${apiUrl}/public/reports/${hash}`, {
    cache: 'no-store',
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error('No se pudo cargar el reporte publico.');
  }

  return (await response.json()) as PublicReport;
}

function DataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
      <dt className="text-xs uppercase tracking-[0.2em] text-slate-400">{label}</dt>
      <dd className="mt-2 text-sm text-slate-100">{value}</dd>
    </div>
  );
}

function badgeClassName(status: string) {
  if (status === 'GREEN') {
    return 'bg-emerald-500/15 text-emerald-300';
  }

  if (status === 'YELLOW') {
    return 'bg-amber-500/15 text-amber-300';
  }

  return 'bg-rose-500/15 text-rose-300';
}
