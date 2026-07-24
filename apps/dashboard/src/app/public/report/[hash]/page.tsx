import Image from 'next/image';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Fragment } from 'react';
import { apiBaseUrl } from '@/lib/api-config';

type PublicReportPageProps = {
  params: Promise<{
    hash: string;
  }>;
};

type PublicReport = {
  hash: string;
  pdfHash: string;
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
    publicKey: string | null;
    txHash: string | null;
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
      labReportRef: string | null;
      laboratoryEvidence: {
        laboratoryName: string;
        laboratoryCountryCode: string;
        accreditationBody: string | null;
        accreditationNumber: string | null;
        accreditationScope: string | null;
        certificateRef: string;
        certificateSha256: string;
        certificateIssuedAt: string;
        environment?: 'PRODUCTION' | 'SANDBOX';
        analyses: Array<{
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
        }>;
      } | null;
      effectiveWssv: boolean | null;
      effectiveWssvSource: string;
      effectiveMetabisulfite: number | null;
      effectiveMetabisulfiteSource: string;
    }>;
  };
};

export default async function PublicReportPage({ params }: PublicReportPageProps) {
  const { hash } = await params;
  const language = resolveLanguage((await headers()).get('accept-language'));
  const t = translations[language];
  const locale = language === 'ja' ? 'ja-JP' : language === 'zh' ? 'zh-CN' : language === 'en' ? 'en-US' : 'es-EC';

  if (!apiBaseUrl) {
    return (
      <main className="app-frame report-page">
        <div className="report-shell">
          <header className="report-header report-header--single">
            <div>
              <span className="brand">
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
                  <span className="brand__word">Prístino Trace</span>
                  <span className="brand__descriptor">{t.snapshotDescriptor}</span>
                </span>
              </span>
              <p className="eyebrow">{t.publicManifest}</p>
              <h1 className="report-title">{t.configurationError}</h1>
              <p className="report-intro" role="alert">{t.configurationErrorDetail}</p>
            </div>
          </header>
        </div>
      </main>
    );
  }

  const report = await getPublicReport(hash, apiBaseUrl);

  if (!report) {
    notFound();
  }

  const inspection = report.lot.inspections[0] ?? null;
  const hasTrustedLabEvidence = Boolean(
    inspection &&
      inspection.laboratoryEvidence?.environment === 'PRODUCTION' &&
      inspection.laboratoryEvidence.accreditationBody !== null &&
      inspection.laboratoryEvidence.accreditationNumber !== null &&
      ((inspection.laboratoryEvidence?.analyses.length ?? 0) > 0 ||
        inspection.effectiveWssvSource === 'LABORATORY' ||
        inspection.effectiveMetabisulfiteSource === 'LABORATORY'),
  );
  const isSuperseded = report.supersededAt !== null;
  const documentState = isSuperseded
    ? t.supersededState
    : report.blockchainVerification
      ? t.verified
      : t.pendingVerification;

  return (
    <main className="app-frame report-page">
      <div className="report-shell">
        <header className="report-header">
          <div>
            <a className="brand" href="#report-content" aria-label="Prístino Trace">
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
                <span className="brand__word">Prístino Trace</span>
                <span className="brand__descriptor">{t.snapshotDescriptor}</span>
              </span>
            </a>
            <p className="eyebrow">{t.publicManifest}</p>
            <h1 className="report-title">{t.report} {report.lot.batchCode}</h1>
            <p className="report-intro">{t.description}</p>
          </div>
          <aside className="document-state" aria-label={t.verification}>
            <span className="manifest-code">{t.documentState}</span>
            <strong className={report.blockchainVerification && !isSuperseded ? 'status status--verified' : isSuperseded ? 'status status--yellow' : 'status'}>
              {documentState}
            </strong>
          </aside>
        </header>

        {isSuperseded ? <p className="report-alert">{t.superseded}</p> : null}

        <ol className="seal-rail report-rail" aria-label={t.traceabilityFlow}>
          <li className="seal-rail__item"><span className="seal-rail__step">01</span><span className="seal-rail__label">{t.lot}</span><strong className="seal-rail__value">{report.lot.batchCode}</strong></li>
          <li className="seal-rail__item"><span className="seal-rail__step">02</span><span className="seal-rail__label">{t.inspection}</span><strong className="seal-rail__value">{inspection ? t.available : t.pending}</strong></li>
          <li className="seal-rail__item"><span className="seal-rail__step">03</span><span className="seal-rail__label">{t.marketStatus}</span><strong className="seal-rail__value">{report.lot.lotMarketStatuses.length}</strong></li>
          <li className="seal-rail__item"><span className="seal-rail__step">04</span><span className="seal-rail__label">{t.anchor}</span><strong className="seal-rail__value">{report.blockchainVerification ? t.verifiedShort : t.pending}</strong></li>
          <li className="seal-rail__item"><span className="seal-rail__step">05</span><span className="seal-rail__label">{t.disclaimerVersion}</span><strong className="seal-rail__value">{report.disclaimer.version}</strong></li>
        </ol>

        <div id="report-content" className="report-grid">
          <section className="report-section report-section--wide">
            <h2>{t.lotData}</h2>
            <dl className="data-list">
              <DataRow label={t.company} value={report.lot.company.name} />
              <DataRow label="RUC" value={report.lot.company.taxId} />
              <DataRow label={t.species} value={formatSpecies(report.lot.species)} />
              <DataRow label={t.weight} value={`${report.lot.weightKg} kg`} />
              <DataRow label={t.farm} value={report.lot.originFarm ?? t.notAvailable} />
              <DataRow label={t.destination} value={report.lot.destinationPort ?? t.notAvailable} />
              <DataRow label={t.generated} value={new Date(report.generatedAt).toLocaleString(locale)} />
              <DataRow label={t.snapshotHash} value={report.hash} />
              <DataRow label={t.pdfHash} value={report.pdfHash} />
            </dl>
          </section>

          <section className="report-section report-section--narrow">
            <h2>{t.verification}</h2>
            <p className={`message ${report.blockchainVerification ? 'message--success' : ''}`}>
              {report.blockchainVerification ? t.verifiedDetail : t.pendingVerificationDetail}
            </p>
            <dl className="integrity-list">
              <div className="integrity-item"><dt>{t.method}</dt><dd>{report.blockchainAnchor?.method ?? t.pendingAnchor}</dd></div>
              <div className="integrity-item"><dt>{t.anchorId}</dt><dd>{report.blockchainAnchor?.id ?? t.notAvailable}</dd></div>
              <div className="integrity-item">
                <dt>{report.blockchainAnchor?.method === 'POLYGON' ? t.transactionHash : t.signature}</dt>
                <dd>{report.blockchainAnchor?.method === 'POLYGON' ? report.blockchainAnchor.txHash ?? t.notAvailable : report.blockchainAnchor?.signature ?? t.notAvailable}</dd>
              </div>
              {report.blockchainAnchor?.publicKey ? (
                <div className="integrity-item"><dt>{t.publicKey}</dt><dd>{report.blockchainAnchor.publicKey}</dd></div>
              ) : null}
              <div className="integrity-item"><dt>{t.anchoredAt}</dt><dd>{report.blockchainAnchor ? new Date(report.blockchainAnchor.anchoredAt).toLocaleString(locale) : t.notAvailable}</dd></div>
            </dl>
            {report.qrImageUrl ? (
              <Image
                alt={t.qrAlt}
                className="qr-code"
                src={report.qrImageUrl}
                width={720}
                height={720}
              />
            ) : null}
          </section>

          <section className="report-section">
            <h2>{t.inspection}</h2>
            {inspection ? (
              <>
                <p className={`message ${hasTrustedLabEvidence ? 'message--success' : ''}`}>
                  {hasTrustedLabEvidence ? t.signedLabEvidence : t.unverifiedLabEvidence}
                </p>
                <dl className="data-list">
                <DataRow label={t.source} value={formatProvenance(inspection.source, language)} />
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
                <DataRow label={t.evidence} value={formatProvenance(inspection.effectiveWssvSource, language)} />
                <DataRow label={t.confidence} value={inspection.wssvConfidence?.toFixed(2) ?? t.notAvailable} />
                <DataRow label={t.lesions} value={inspection.wssvLesionCount == null ? t.notAvailable : String(inspection.wssvLesionCount)} />
                <DataRow
                  label={t.metabisulfite}
                  value={
                    inspection.effectiveMetabisulfite !== null && inspection.effectiveMetabisulfite !== undefined
                      ? `${inspection.effectiveMetabisulfite} ppm (${formatProvenance(inspection.effectiveMetabisulfiteSource, language)})`
                      : t.notAvailable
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
                      : t.notAvailable
                  }
                />
                {inspection.laboratoryEvidence ? (
                  <>
                    <DataRow label={t.laboratory} value={`${inspection.laboratoryEvidence.laboratoryName} (${inspection.laboratoryEvidence.laboratoryCountryCode})`} />
                    <DataRow
                      label="Evidence environment / Entorno"
                      value={inspection.laboratoryEvidence.environment === 'PRODUCTION'
                        ? 'PRODUCTION'
                        : 'SANDBOX FICTITIOUS - NOT VALID FOR EXPORT / FICTICIO - NO VALIDO PARA EXPORTACION'}
                    />
                    <DataRow
                      label={t.accreditation}
                      value={inspection.laboratoryEvidence.accreditationBody && inspection.laboratoryEvidence.accreditationNumber
                        ? `${inspection.laboratoryEvidence.accreditationBody} / ${inspection.laboratoryEvidence.accreditationNumber}${inspection.laboratoryEvidence.accreditationScope ? ` / ${inspection.laboratoryEvidence.accreditationScope}` : ''}`
                        : t.notDeclared}
                    />
                    <DataRow label={t.certificate} value={`${inspection.laboratoryEvidence.certificateRef} / ${new Date(inspection.laboratoryEvidence.certificateIssuedAt).toLocaleString(locale)}`} />
                    <DataRow label={t.certificateHash} value={inspection.laboratoryEvidence.certificateSha256} />
                    {inspection.laboratoryEvidence.analyses.map((analysis) => (
                      <Fragment key={`${analysis.analyte}-${analysis.sampleId}`}>
                        <DataRow label={`${formatCode(analysis.analyte)} / ${t.analyticalResult}`} value={analysis.numericResult !== null ? `${analysis.numericResult} ${formatCode(analysis.concentrationUnit ?? '')}` : analysis.booleanResult === null ? t.notAvailable : analysis.booleanResult ? t.detected : t.notDetected} />
                        <DataRow label={`${formatCode(analysis.analyte)} / ${t.sample}`} value={`${analysis.sampleId} / ${formatCode(analysis.samplePart)}${analysis.samplePartDetail ? ` (${analysis.samplePartDetail})` : ''}`} />
                        <DataRow label={`${formatCode(analysis.analyte)} / ${t.analyticalMethod}`} value={`${analysis.methodCode} / ${analysis.methodName}${analysis.methodVersion ? ` / ${analysis.methodVersion}` : ''}`} />
                        <DataRow label={`${formatCode(analysis.analyte)} / ${t.analysisDate}`} value={new Date(analysis.analyzedAt).toLocaleString(locale)} />
                        <DataRow label={`${formatCode(analysis.analyte)} / ${t.chainOfCustody}`} value={`${new Date(analysis.sampleCollectedAt).toLocaleString(locale)} / ${analysis.sampleReceivedAt ? new Date(analysis.sampleReceivedAt).toLocaleString(locale) : t.notAvailable}`} />
                        {analysis.concentrationBasis ? (
                          <DataRow label={`${formatCode(analysis.analyte)} / ${t.basis}`} value={`${formatCode(analysis.concentrationBasis)} / ${formatCode(analysis.concentrationUnit ?? '')}`} />
                        ) : null}
                        {analysis.targetGene ? (
                          <DataRow label={`${formatCode(analysis.analyte)} / ${t.targetGene}`} value={`${analysis.targetGene}${analysis.cycleThreshold !== null ? ` / Ct ${analysis.cycleThreshold}` : ''}`} />
                        ) : null}
                        {analysis.limitOfDetection !== null || analysis.limitOfQuantification !== null || analysis.uncertainty !== null ? (
                          <DataRow label={`${formatCode(analysis.analyte)} / ${t.analyticalLimits}`} value={`LOD ${analysis.limitOfDetection ?? t.notAvailable} / LOQ ${analysis.limitOfQuantification ?? t.notAvailable} / U ${analysis.uncertainty ?? t.notAvailable}`} />
                        ) : null}
                      </Fragment>
                    ))}
                  </>
                ) : null}
                </dl>
              </>
            ) : (
              <p className="report-empty">{t.noInspection}</p>
            )}
          </section>

          <section className="report-section">
            <h2>{t.marketStatus}</h2>
            {report.lot.lotMarketStatuses.length === 0 ? (
              <p className="report-empty">{t.noMarketStatus}</p>
            ) : (
              <div className="market-list">
                {report.lot.lotMarketStatuses.map((status) => (
                <article key={status.market} className="market-record">
                  <div className="market-record__head">
                    <h3>{status.market}</h3>
                    <span className={`status ${badgeClassName(status.trafficLight)}`}>
                      {status.trafficLight}
                    </span>
                  </div>
                  <p>{status.reason ?? t.noObservations}</p>
                </article>
                ))}
              </div>
            )}
          </section>

          <section className="report-section report-section--full limitations">
            <h2>{t.scientificLimitations}</h2>
            <p>{report.disclaimer[language]}</p>
            <small>{report.disclaimer.version}</small>
          </section>

          <section className="report-section report-section--full">
            <h2>{t.healthTrace}</h2>
            {report.lot.workerHealthRecords.length === 0 ? (
              <p className="report-empty">{t.noHealthRecords}</p>
            ) : (
              <div className="health-list">
                {report.lot.workerHealthRecords.map((record) => (
                  <article key={record.recordedAt} className="health-record">
                    <div>
                      <h3>{t.healthRecord}</h3>
                      <p>{new Date(record.recordedAt).toLocaleString(locale)}</p>
                    </div>
                    <span className={`status ${record.isFitForWork ? 'status--green' : 'status--red'}`}>
                      {record.isFitForWork ? t.fit : t.notFit}
                    </span>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

async function getPublicReport(hash: string, apiUrl: string): Promise<PublicReport | null> {
  const response = await fetch(`${apiUrl}/public/reports/${hash}`, {
    cache: 'no-store',
  });

  if (response.status === 404 || response.status === 409) {
    return null;
  }

  if (!response.ok) {
    throw new Error('No se pudo cargar el reporte público.');
  }

  return (await response.json()) as PublicReport;
}

function DataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="data-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function badgeClassName(status: string) {
  if (status === 'GREEN') {
    return 'status--green';
  }

  if (status === 'YELLOW') {
    return 'status--yellow';
  }

  return 'status--red';
}

const translations = {
  es: {
    report: 'Reporte público del lote', snapshotDescriptor: 'Snapshot de evidencia', publicManifest: 'Manifiesto público / Solo lectura', anchorId: 'ID del anclaje',
    configurationError: 'Visor no configurado', configurationErrorDetail: 'El visor público no puede conectarse en este momento. Contacte al administrador del sitio.',
    description: 'Snapshot inmutable de control preexportación y trazabilidad sanitaria generado por Prístino.',
    superseded: 'Este reporte fue reemplazado por una versión más reciente. Consérvelo solo como registro histórico.',
    supersededState: 'Reporte reemplazado',
    scientificLimitations: 'Limitaciones científicas',
    lotData: 'Datos del lote', lot: 'Lote', company: 'Empresa', species: 'Especie', weight: 'Peso', farm: 'Finca', destination: 'Destino', generated: 'Generado',
    notAvailable: 'No disponible', verification: 'Integridad digital', documentState: 'Estado del documento', verified: 'Anclaje verificado', verifiedShort: 'Verificado',
    verifiedDetail: 'La integridad vincula criptográficamente el snapshot y su PDF mediante un anclaje verificado.',
    pendingVerification: 'Anclaje pendiente', pendingVerificationDetail: 'El documento conserva sus hashes, pero todavía no cuenta con un anclaje digital verificado.',
    method: 'Método', pendingAnchor: 'Pendiente de anclaje', anchor: 'Anclaje', anchoredAt: 'Fecha de anclaje', signature: 'Firma íntegra', transactionHash: 'Hash de transacción', publicKey: 'Clave pública',
    snapshotHash: 'Hash SHA-256 del snapshot', pdfHash: 'Hash SHA-256 del PDF', disclaimerVersion: 'Aviso científico',
    qrAlt: 'Código QR de verificación del reporte', inspection: 'Inspección', source: 'Fuente de inspección', evidence: 'Proveniencia WSSV', detected: 'Detectado', notDetected: 'No detectado', confidence: 'Confianza', lesions: 'Lesiones', metabisulfite: 'Metabisulfito', range: 'Rango', laboratory: 'Laboratorio', accreditation: 'Acreditación declarada', notDeclared: 'No declarada', certificate: 'Certificado', certificateHash: 'Hash SHA-256 del certificado', analyticalResult: 'Resultado analítico', sample: 'Muestra y parte', analyticalMethod: 'Método analítico', analysisDate: 'Fecha de análisis', chainOfCustody: 'Recolección y recepción', analyticalLimits: 'LOD, LOQ e incertidumbre', basis: 'Base y unidad', targetGene: 'Gen objetivo',
    noInspection: 'No hay inspección disponible.', available: 'Disponible', pending: 'Pendiente', marketStatus: 'Semáforo por mercado', noMarketStatus: 'No hay estados de mercado en este snapshot.', noObservations: 'Sin observaciones.', traceabilityFlow: 'Flujo de trazabilidad del reporte', snapshot: 'Snapshot',
    signedLabEvidence: 'Existe evidencia analítica estructurada y firmada. Solo las bases compatibles califican para el cálculo por mercado.',
    unverifiedLabEvidence: 'No hay valores analíticos con procedencia firmada; el cribado permanece identificado como tal.',
    healthTrace: 'Trazabilidad sanitaria', noHealthRecords: 'No hay registros sanitarios cargados para este lote.', healthRecord: 'Registro sanitario', fit: 'Apto', notFit: 'No apto',
  },
  en: {
    report: 'Public report for lot', snapshotDescriptor: 'Evidence snapshot', publicManifest: 'Public manifest / Read only', anchorId: 'Anchor ID',
    configurationError: 'Viewer not configured', configurationErrorDetail: 'The public viewer cannot connect at this time. Contact the site administrator.',
    description: 'Immutable pre-export control and sanitary traceability snapshot generated by Pristino.',
    superseded: 'This report was replaced by a newer version. Retain it only as a historical record.', supersededState: 'Report superseded', scientificLimitations: 'Scientific limitations',
    lotData: 'Lot data', lot: 'Lot', company: 'Company', species: 'Species', weight: 'Weight', farm: 'Farm', destination: 'Destination', generated: 'Generated',
    notAvailable: 'Not available', verification: 'Digital integrity', documentState: 'Document state', verified: 'Anchor verified', verifiedShort: 'Verified',
    verifiedDetail: 'Integrity cryptographically binds the snapshot and its PDF through a verified anchor.',
    pendingVerification: 'Anchor pending', pendingVerificationDetail: 'The document retains its hashes, but does not yet have a verified digital anchor.',
    method: 'Method', pendingAnchor: 'Pending anchor', anchor: 'Anchor', anchoredAt: 'Anchored at', signature: 'Full signature', transactionHash: 'Transaction hash', publicKey: 'Public key',
    snapshotHash: 'Snapshot SHA-256 hash', pdfHash: 'PDF SHA-256 hash', disclaimerVersion: 'Scientific notice',
    qrAlt: 'Report verification QR code', inspection: 'Inspection', source: 'Inspection source', evidence: 'WSSV provenance', detected: 'Detected', notDetected: 'Not detected', confidence: 'Confidence', lesions: 'Lesions', metabisulfite: 'Metabisulfite', range: 'Range', laboratory: 'Laboratory', accreditation: 'Declared accreditation', notDeclared: 'Not declared', certificate: 'Certificate', certificateHash: 'Certificate SHA-256 hash', analyticalResult: 'Analytical result', sample: 'Sample and part', analyticalMethod: 'Analytical method', analysisDate: 'Analysis date', chainOfCustody: 'Collection and receipt', analyticalLimits: 'LOD, LOQ and uncertainty', basis: 'Basis and unit', targetGene: 'Target gene',
    noInspection: 'No inspection available.', available: 'Available', pending: 'Pending', marketStatus: 'Market status', noMarketStatus: 'No market statuses are included in this snapshot.', noObservations: 'No observations.', traceabilityFlow: 'Report traceability flow', snapshot: 'Snapshot',
    signedLabEvidence: 'Structured, signed analytical evidence is present. Only compatible bases qualify for market calculations.',
    unverifiedLabEvidence: 'No analytical values have signed provenance; screening remains identified as such.',
    healthTrace: 'Sanitary traceability', noHealthRecords: 'No sanitary records are available for this lot.', healthRecord: 'Sanitary record', fit: 'Fit', notFit: 'Not fit',
  },
  ja: {
    report: 'ロット公開レポート', snapshotDescriptor: '証拠スナップショット', publicManifest: '公開マニフェスト / 読み取り専用', anchorId: 'アンカーID', configurationError: 'ビューアが設定されていません', configurationErrorDetail: '現在、公開ビューアは接続できません。サイト管理者にお問い合わせください。', description: 'Pristino が生成した輸出前管理および衛生トレーサビリティの不変スナップショットです。', superseded: 'このレポートは新しいバージョンに置き換えられました。履歴記録としてのみ保管してください。', supersededState: '置換済みレポート', scientificLimitations: '科学的制限',
    lotData: 'ロット情報', lot: 'ロット', company: '会社', species: '品種', weight: '重量', farm: '養殖場', destination: '仕向地', generated: '作成日時',
    notAvailable: '利用不可', verification: 'デジタル整合性', documentState: '文書状態', verified: 'アンカー検証済み', verifiedShort: '検証済み', verifiedDetail: 'スナップショットとPDFは検証済みアンカーで暗号学的に結合されています。', pendingVerification: 'アンカー待ち', pendingVerificationDetail: '文書はハッシュを保持していますが、検証済みアンカーはまだありません。',
    method: '方式', pendingAnchor: 'アンカー待ち', anchor: 'アンカー', anchoredAt: 'アンカー日時', signature: '完全な署名', transactionHash: 'トランザクションハッシュ', publicKey: '公開鍵', snapshotHash: 'スナップショットSHA-256', pdfHash: 'PDF SHA-256', disclaimerVersion: '科学的注意事項',
    qrAlt: 'レポート検証用QRコード', inspection: '検査', source: '検査ソース', evidence: 'WSSV証拠の出所', detected: '検出', notDetected: '未検出', confidence: '信頼度', lesions: '病変', metabisulfite: 'メタ重亜硫酸塩', range: '範囲', laboratory: '検査機関', accreditation: '申告された認定', notDeclared: '申告なし', certificate: '証明書', certificateHash: '証明書SHA-256', analyticalResult: '分析結果', sample: '試料と部位', analyticalMethod: '分析方法', analysisDate: '分析日', chainOfCustody: '採取と受領', analyticalLimits: 'LOD、LOQ、不確かさ', basis: '基準と単位', targetGene: '標的遺伝子',
    noInspection: '検査情報がありません。', available: '利用可能', pending: '保留中', marketStatus: '市場別判定', noMarketStatus: 'このスナップショットには市場判定がありません。', noObservations: '特記事項なし。', traceabilityFlow: 'レポートのトレーサビリティ', snapshot: 'スナップショット', signedLabEvidence: '構造化された署名済み分析証拠があります。市場計算には互換性のある基準のみが使用されます。', unverifiedLabEvidence: '署名済み出所を持つ分析値はなく、スクリーニングとして表示されます。',
    healthTrace: '衛生トレーサビリティ', noHealthRecords: 'このロットには衛生記録がありません。', healthRecord: '衛生記録', fit: '適格', notFit: '不適格',
  },
  zh: {
    report: '批次公开报告', snapshotDescriptor: '证据快照', publicManifest: '公开清单 / 只读', anchorId: '锚点ID', configurationError: '查看器未配置', configurationErrorDetail: '公共查看器目前无法连接。请联系网站管理员。', description: '由 Pristino 生成的出口前控制和卫生追溯不可变快照。', superseded: '此报告已被较新的版本取代。请仅将其保留为历史记录。', supersededState: '报告已被取代', scientificLimitations: '科学限制',
    lotData: '批次数据', lot: '批次', company: '公司', species: '品种', weight: '重量', farm: '养殖场', destination: '目的地', generated: '生成时间',
    notAvailable: '不可用', verification: '数字完整性', documentState: '文件状态', verified: '锚点已验证', verifiedShort: '已验证', verifiedDetail: '快照与PDF通过已验证锚点进行加密绑定。', pendingVerification: '等待锚定', pendingVerificationDetail: '文件保留其哈希值，但尚无已验证锚点。',
    method: '方式', pendingAnchor: '等待锚定', anchor: '锚点', anchoredAt: '锚定时间', signature: '完整签名', transactionHash: '交易哈希', publicKey: '公钥', snapshotHash: '快照SHA-256哈希', pdfHash: 'PDF SHA-256哈希', disclaimerVersion: '科学声明',
    qrAlt: '报告验证二维码', inspection: '检查', source: '检查来源', evidence: 'WSSV证据来源', detected: '已检出', notDetected: '未检出', confidence: '置信度', lesions: '病变', metabisulfite: '焦亚硫酸盐', range: '范围', laboratory: '实验室', accreditation: '声明的资质', notDeclared: '未声明', certificate: '证书', certificateHash: '证书SHA-256哈希', analyticalResult: '分析结果', sample: '样本及部位', analyticalMethod: '分析方法', analysisDate: '分析日期', chainOfCustody: '采集和接收', analyticalLimits: 'LOD、LOQ和不确定度', basis: '基准和单位', targetGene: '目标基因',
    noInspection: '暂无检查结果。', available: '可用', pending: '待处理', marketStatus: '市场状态', noMarketStatus: '此快照中没有市场状态。', noObservations: '无备注。', traceabilityFlow: '报告追溯流程', snapshot: '快照', signedLabEvidence: '存在结构化且已签名的分析证据。只有兼容的基准才用于市场计算。', unverifiedLabEvidence: '没有具有签名来源的分析值；筛查结果仍明确标识。',
    healthTrace: '卫生追溯', noHealthRecords: '该批次暂无卫生记录。', healthRecord: '卫生记录', fit: '适岗', notFit: '不适岗',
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

function formatSpecies(species: string) {
  if (species === 'VANNAMEI') return 'Litopenaeus vannamei';
  if (species === 'MONODON') return 'Penaeus monodon';
  return species.replaceAll('_', ' ').toLowerCase();
}

function formatCode(value: string) {
  return value.replaceAll('_', ' ').toLowerCase();
}

function formatProvenance(value: string, language: SupportedLanguage) {
  const labels: Record<SupportedLanguage, Record<string, string>> = {
    es: {
      SIGNED_WEBHOOK: 'Laboratorio firmado por webhook',
      UNVERIFIED_MANUAL: 'Resultado manual no verificado',
      MODEL_VALIDATED: 'Modelo validado',
      MODEL_UNVALIDATED: 'Cribado de modelo no validado',
      MANUAL: 'Entrada manual',
      LABORATORY: 'Laboratorio firmado',
      SCREENING: 'Cribado',
    },
    en: {
      SIGNED_WEBHOOK: 'Webhook-signed laboratory result',
      UNVERIFIED_MANUAL: 'Unverified manual result',
      MODEL_VALIDATED: 'Validated model',
      MODEL_UNVALIDATED: 'Unvalidated model screening',
      MANUAL: 'Manual entry',
      LABORATORY: 'Signed laboratory evidence',
      SCREENING: 'Screening',
    },
    ja: {
      SIGNED_WEBHOOK: 'Webhook署名付き検査結果',
      UNVERIFIED_MANUAL: '未検証の手動結果',
      MODEL_VALIDATED: '検証済みモデル',
      MODEL_UNVALIDATED: '未検証モデルのスクリーニング',
      MANUAL: '手動入力',
      LABORATORY: '署名済みラボ証拠',
      SCREENING: 'スクリーニング',
    },
    zh: {
      SIGNED_WEBHOOK: 'Webhook签名的实验室结果',
      UNVERIFIED_MANUAL: '未经验证的手动结果',
      MODEL_VALIDATED: '已验证模型',
      MODEL_UNVALIDATED: '未经验证的模型筛查',
      MANUAL: '手动输入',
      LABORATORY: '签名实验室证据',
      SCREENING: '筛查',
    },
  };

  return labels[language][value] ?? value.replaceAll('_', ' ').toLowerCase();
}
