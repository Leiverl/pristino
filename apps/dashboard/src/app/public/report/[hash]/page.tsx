import Image from 'next/image';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';

type PublicReportPageProps = {
  params: Promise<{
    hash: string;
  }>;
};

type PublicReport = {
  hash: string;
  generatedAt: string;
  supersededAt: string | null;
  disclaimer: {
    version: string;
    es: string;
    en: string;
    ja: string;
    zh: string;
  };
  qrImageUrl: string | null;
  blockchainVerification: boolean;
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
      isFitForWork: boolean;
      recordedAt: string;
    }>;
    lotMarketStatuses: Array<{
      market: string;
      trafficLight: string;
      reason: string | null;
    }>;
    inspections: Array<{
      source: string;
      wssvDetected: boolean | null;
      wssvConfidence: number | null;
      wssvLesionCount: number | null;
      metabisulfiteEstimated: number | null;
      metabisulfiteMin: number | null;
      metabisulfiteMax: number | null;
      labConfirmed: boolean | null;
      labResultSource: string | null;
      labWssvResult: boolean | null;
      labMetabisulfite: number | null;
      effectiveWssv: boolean | null;
      effectiveWssvSource: string;
      effectiveMetabisulfite: number | null;
      effectiveMetabisulfiteSource: string;
    }>;
  };
};

const apiUrl =
  process.env.NEXT_PUBLIC_API_URL ??
  'https://pristino-production.up.railway.app';

export default async function PublicReportPage({ params }: PublicReportPageProps) {
  const { hash } = await params;
  const report = await getPublicReport(hash);
  const language = resolveLanguage((await headers()).get('accept-language'));
  const t = translations[language];
  const locale = language === 'ja' ? 'ja-JP' : language === 'zh' ? 'zh-CN' : language === 'en' ? 'en-US' : 'es-EC';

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
            {t.report} {report.lot.batchCode}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-300">
            {t.description}
          </p>
          {report.supersededAt ? (
            <p className="mt-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-200">
              {t.superseded}
            </p>
          ) : null}
        </section>

        <section className="grid gap-6 lg:grid-cols-[1fr_0.8fr]">
          <article className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <h2 className="text-xl font-semibold">{t.lotData}</h2>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <DataRow label={t.company} value={report.lot.company.name} />
              <DataRow label="RUC" value={report.lot.company.taxId} />
              <DataRow label={t.species} value={report.lot.species} />
              <DataRow label={t.weight} value={`${report.lot.weightKg} kg`} />
              <DataRow label={t.farm} value={report.lot.originFarm ?? t.notAvailable} />
              <DataRow label={t.destination} value={report.lot.destinationPort ?? t.notAvailable} />
              <DataRow label={t.generated} value={new Date(report.generatedAt).toLocaleString(locale)} />
              <DataRow label="Hash" value={report.hash.slice(0, 24)} />
            </dl>
          </article>

          <article className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <h2 className="text-xl font-semibold">{t.verification}</h2>
            <div className="mt-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-200">
              {report.blockchainVerification
                ? t.verified
                : t.pendingVerification}
            </div>
            <dl className="mt-5 space-y-3 text-sm text-slate-300">
              <div>
                <dt className="text-xs uppercase tracking-[0.2em] text-slate-400">{t.method}</dt>
                <dd className="mt-1">{report.blockchainAnchor?.method ?? t.pendingAnchor}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.2em] text-slate-400">Anchor ID</dt>
                <dd className="mt-1">{report.blockchainAnchor?.id ?? t.notAvailable}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.2em] text-slate-400">{t.signature}</dt>
                <dd className="mt-1 break-all">
                  {report.blockchainAnchor?.signature?.slice(0, 40) ?? t.notAvailable}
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
            <h2 className="text-xl font-semibold">{t.inspection}</h2>
            {inspection ? (
              <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                <DataRow label={t.source} value={inspection.source} />
                <DataRow
                  label="WSSV"
                  value={
                    inspection.effectiveWssv === null
                      ? t.notAvailable
                      : inspection.effectiveWssv
                        ? t.detected
                        : t.notDetected
                  }
                />
                <DataRow label={t.evidence} value={inspection.effectiveWssvSource} />
                <DataRow label={t.confidence} value={inspection.wssvConfidence?.toFixed(2) ?? 'N/A'} />
                <DataRow label={t.lesions} value={String(inspection.wssvLesionCount ?? 0)} />
                <DataRow
                  label={t.metabisulfite}
                  value={
                    inspection.effectiveMetabisulfite !== null && inspection.effectiveMetabisulfite !== undefined
                      ? `${inspection.effectiveMetabisulfite} ppm (${inspection.effectiveMetabisulfiteSource})`
                      : 'N/A'
                  }
                />
                <DataRow
                  label={t.range}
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
              <p className="mt-5 text-slate-300">{t.noInspection}</p>
            )}
          </article>

          <article className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <h2 className="text-xl font-semibold">{t.marketStatus}</h2>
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
                    {status.reason ?? t.noObservations}
                  </p>
                </div>
              ))}
            </div>
          </article>
        </section>

        <section className="rounded-3xl border border-amber-500/30 bg-amber-500/10 p-6 text-amber-100">
          <h2 className="text-lg font-semibold">{t.scientificLimitations}</h2>
          <p className="mt-3 text-sm leading-6">{report.disclaimer[language]}</p>
          <p className="mt-3 text-xs uppercase tracking-[0.16em] text-amber-200/70">
            {report.disclaimer.version}
          </p>
        </section>

        <section className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
          <h2 className="text-xl font-semibold">{t.healthTrace}</h2>
          {report.lot.workerHealthRecords.length === 0 ? (
            <p className="mt-5 text-slate-300">{t.noHealthRecords}</p>
          ) : (
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {report.lot.workerHealthRecords.map((record) => (
                <article key={record.recordedAt} className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h3 className="font-semibold text-white">{t.healthVerified}</h3>
                      <p className="text-sm text-slate-400">
                        {new Date(record.recordedAt).toLocaleString(locale)}
                      </p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${record.isFitForWork ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'}`}>
                      {record.isFitForWork ? t.fit : t.notFit}
                    </span>
                  </div>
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

  if (response.status === 404 || response.status === 409) {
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

const translations = {
  es: {
    report: 'Reporte publico del lote', description: 'Evidencia digital de control pre-exportacion y trazabilidad sanitaria generada por Pristino.', superseded: 'Este reporte fue reemplazado por una version mas reciente.', scientificLimitations: 'Limitaciones cientificas', lotData: 'Datos del lote', company: 'Empresa', species: 'Especie', weight: 'Peso', farm: 'Finca', destination: 'Destino', generated: 'Generado', notAvailable: 'No disponible', verification: 'Verificacion', verified: 'Documento verificado digitalmente.', pendingVerification: 'Documento pendiente de verificacion.', method: 'Metodo', pendingAnchor: 'Pendiente de anclaje', signature: 'Firma', inspection: 'Inspeccion', source: 'Fuente', evidence: 'Evidencia WSSV', detected: 'Detectado', notDetected: 'No detectado', confidence: 'Confianza', lesions: 'Lesiones', metabisulfite: 'Metabisulfito', range: 'Rango', noInspection: 'No hay inspeccion disponible.', marketStatus: 'Semaforo por mercado', noObservations: 'Sin observaciones.', healthTrace: 'Trazabilidad sanitaria', noHealthRecords: 'No hay registros sanitarios cargados para este lote.', healthVerified: 'Control sanitario verificado', fit: 'Apto', notFit: 'No apto',
  },
  en: {
    report: 'Public report for lot', description: 'Digital pre-export control and sanitary traceability evidence generated by Pristino.', superseded: 'This report was replaced by a newer version.', scientificLimitations: 'Scientific limitations', lotData: 'Lot data', company: 'Company', species: 'Species', weight: 'Weight', farm: 'Farm', destination: 'Destination', generated: 'Generated', notAvailable: 'Not available', verification: 'Verification', verified: 'Document digitally verified.', pendingVerification: 'Document pending verification.', method: 'Method', pendingAnchor: 'Pending anchor', signature: 'Signature', inspection: 'Inspection', source: 'Source', evidence: 'WSSV evidence', detected: 'Detected', notDetected: 'Not detected', confidence: 'Confidence', lesions: 'Lesions', metabisulfite: 'Metabisulfite', range: 'Range', noInspection: 'No inspection available.', marketStatus: 'Market status', noObservations: 'No observations.', healthTrace: 'Sanitary traceability', noHealthRecords: 'No sanitary records are available for this lot.', healthVerified: 'Sanitary control verified', fit: 'Fit', notFit: 'Not fit',
  },
  ja: {
    report: 'ロット公開レポート', description: 'Pristino が生成した輸出前管理および衛生トレーサビリティのデジタル証拠です。', superseded: 'このレポートは新しいバージョンに置き換えられました。', scientificLimitations: '科学的制限', lotData: 'ロット情報', company: '会社', species: '品種', weight: '重量', farm: '養殖場', destination: '仕向地', generated: '作成日時', notAvailable: '利用不可', verification: '検証', verified: '文書はデジタル検証済みです。', pendingVerification: '文書は検証待ちです。', method: '方式', pendingAnchor: 'アンカー待ち', signature: '署名', inspection: '検査', source: 'ソース', evidence: 'WSSV証拠', detected: '検出', notDetected: '未検出', confidence: '信頼度', lesions: '病変', metabisulfite: 'メタ重亜硫酸塩', range: '範囲', noInspection: '検査情報がありません。', marketStatus: '市場別判定', noObservations: '特記事項なし。', healthTrace: '衛生トレーサビリティ', noHealthRecords: 'このロットには衛生記録がありません。', healthVerified: '衛生管理確認済み', fit: '適格', notFit: '不適格',
  },
  zh: {
    report: '批次公开报告', description: '由 Pristino 生成的出口前控制和卫生追溯数字证明。', superseded: '此报告已被较新的版本取代。', scientificLimitations: '科学限制', lotData: '批次数据', company: '公司', species: '品种', weight: '重量', farm: '养殖场', destination: '目的地', generated: '生成时间', notAvailable: '不可用', verification: '验证', verified: '文件已完成数字验证。', pendingVerification: '文件等待验证。', method: '方式', pendingAnchor: '等待锚定', signature: '签名', inspection: '检查', source: '来源', evidence: 'WSSV证据', detected: '已检出', notDetected: '未检出', confidence: '置信度', lesions: '病变', metabisulfite: '焦亚硫酸盐', range: '范围', noInspection: '暂无检查结果。', marketStatus: '市场状态', noObservations: '无备注。', healthTrace: '卫生追溯', noHealthRecords: '该批次暂无卫生记录。', healthVerified: '卫生控制已验证', fit: '适岗', notFit: '不适岗',
  },
} as const;

type SupportedLanguage = keyof typeof translations;

function resolveLanguage(value: string | null): SupportedLanguage {
  const language = value?.toLowerCase() ?? '';
  if (language.startsWith('ja')) return 'ja';
  if (language.startsWith('zh')) return 'zh';
  if (language.startsWith('en')) return 'en';
  return 'es';
}
