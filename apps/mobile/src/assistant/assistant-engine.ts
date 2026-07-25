import { callAssistantApi } from './assistant-api';
import type {
  AssistantAction,
  AssistantContext,
  AssistantHealthDraft,
  AssistantInspection,
  AssistantInspectionDraft,
  AssistantLot,
  AssistantMode,
  AssistantReply,
} from './assistant-types';

const modeKeywords: Array<{ mode: AssistantMode; words: string[] }> = [
  { mode: 'inspection', words: ['inspeccion', 'captura', 'hallazgos', 'foto'] },
  { mode: 'health', words: ['sanidad', 'salud', 'operario', 'trabajador'] },
  { mode: 'evidence', words: ['expediente', 'reporte', 'laboratorio', 'trazabilidad'] },
  { mode: 'profile', words: ['perfil', 'sincronizacion', 'cola local'] },
  { mode: 'overview', words: ['resumen', 'inicio', 'panel principal'] },
];

const statusLabels: Record<string, string> = {
  GREEN: 'verde',
  YELLOW: 'amarillo',
  RED: 'rojo',
  UNKNOWN: 'pendiente',
};

export function createAssistantGreeting(context: AssistantContext) {
  const firstName = context.userName.trim().split(/\s+/)[0] || 'equipo';
  if (!context.selectedLot) {
    return `Hola, ${firstName}. Soy el Copiloto Pristino. Puedo consultar la operación, navegar por la app y preparar formularios. Primero seleccionemos un lote.`;
  }

  return `Hola, ${firstName}. Estoy listo para ayudarte con el lote ${context.selectedLot.batchCode}. Pregúntame por su semáforo, laboratorio, reportes o siguiente paso.`;
}

export async function runAssistantCommand(
  rawInput: string,
  context: AssistantContext,
): Promise<AssistantReply> {
  const input = rawInput.trim();
  if (!input) {
    return { text: 'Escribe o dicta una consulta para continuar.', actions: [] };
  }

  const aiReply = await callAssistantApi(input, context);
  if (aiReply) {
    const actions = translateActions(aiReply.actions);
    return { text: aiReply.text, actions };
  }

  return ruleBasedRun(input, context);
}

function translateActions(
  rawActions: Array<{ type: string; lotId?: string; mode?: string; draft?: Record<string, unknown> }>,
): AssistantAction[] {
  return rawActions
    .filter((a) => a.type)
    .map((a) => {
      if (a.type === 'select-lot' && a.lotId) {
        return { type: 'select-lot' as const, lotId: a.lotId };
      }
      if (a.type === 'navigate' && a.mode) {
        return { type: 'navigate' as const, mode: a.mode as AssistantMode };
      }
      if (a.type === 'prepare-inspection' && a.lotId && a.draft) {
        return {
          type: 'prepare-inspection' as const,
          lotId: a.lotId,
          draft: a.draft as AssistantInspectionDraft,
        };
      }
      if (a.type === 'prepare-health' && a.lotId && a.draft) {
        return {
          type: 'prepare-health' as const,
          lotId: a.lotId,
          draft: a.draft as AssistantHealthDraft,
        };
      }
      return null;
    })
    .filter((a): a is AssistantAction => a !== null);
}

function ruleBasedRun(
  input: string,
  context: AssistantContext,
): AssistantReply {
  const normalized = normalize(input);
  const actions: AssistantAction[] = [];
  const mentionedLot = findMentionedLot(normalized, context.lots);

  if (mentionedLot && mentionedLot.id !== context.selectedLot?.id) {
    actions.push({ type: 'select-lot', lotId: mentionedLot.id });
  }

  if (isHelpRequest(normalized)) {
    return {
      text: 'Puedo resumir el lote, revisar semáforos, laboratorio, sanidad, reportes y sincronización. También puedes decir: "abre inspección", "prepara inspección con WSSV negativo y metabisulfito 42" o "prepara sanidad con temperatura 36,5, sin síntomas, sin heridas y apto".',
      actions,
    };
  }

  const inspectionDraft = parseInspectionDraft(normalized);
  if (wantsPreparation(normalized, 'inspeccion')) {
    if (!context.canWrite) {
      return {
        text: 'Tu perfil es de consulta. Puedo mostrarte la inspección, pero no preparar cambios.',
        actions: appendNavigation(actions, 'inspection'),
      };
    }
    if (!mentionedLot && !context.selectedLot) {
      return {
        text: 'Necesito que indiques o selecciones un lote antes de preparar la inspección.',
        actions,
      };
    }

    const targetLot = mentionedLot ?? context.selectedLot;
    if (!inspectionDraft) {
      actions.push({ type: 'navigate', mode: 'inspection' });
      return {
        text: `Abrí la inspección de ${targetLot!.batchCode}. Captura la fotografía y declara la evaluación WSSV y la medición de metabisulfito antes de revisar el registro.`,
        actions,
      };
    }

    actions.push({ type: 'prepare-inspection', lotId: targetLot!.id, draft: inspectionDraft });
    actions.push({ type: 'navigate', mode: 'inspection' });
    const photoBelongsToActiveLot =
      context.hasCapturedPhoto &&
      (!mentionedLot || mentionedLot.id === context.selectedLot?.id);
    const photoInstruction = photoBelongsToActiveLot
      ? 'Abrí los hallazgos para que los revises.'
      : 'Abrí la inspección; captura o confirma la fotografía antes de enviar.';
    return {
      text: `Preparé el borrador de inspección con ${describeInspectionDraft(inspectionDraft)}. ${photoInstruction} Nada se enviará hasta que tú lo confirmes.`,
      actions,
    };
  }

  const healthDraft = parseHealthDraft(
    normalized,
    mentionedLot && mentionedLot.id !== context.selectedLot?.id
      ? { ...context, workers: [] }
      : context,
  );
  if (wantsPreparation(normalized, 'sanidad')) {
    if (!context.canWrite) {
      return {
        text: 'Tu perfil es de consulta. Puedo mostrarte sanidad, pero no preparar cambios.',
        actions: appendNavigation(actions, 'health'),
      };
    }
    if (!mentionedLot && !context.selectedLot) {
      return {
        text: 'Necesito que indiques o selecciones un lote antes de preparar el registro sanitario.',
        actions,
      };
    }

    const targetLot = mentionedLot ?? context.selectedLot;
    if (!healthDraft) {
      actions.push({ type: 'navigate', mode: 'health' });
      return {
        text: `Abrí Sanidad para ${targetLot!.batchCode}. Selecciona el operario y completa temperatura, síntomas, heridas y aptitud antes de registrar.`,
        actions,
      };
    }

    actions.push({ type: 'prepare-health', lotId: targetLot!.id, draft: healthDraft });
    actions.push({ type: 'navigate', mode: 'health' });
    return {
      text: `Preparé el registro sanitario con ${describeHealthDraft(healthDraft)}. Revísalo y usa el botón de registro cuando estés conforme; el asistente no lo enviará automáticamente.`,
      actions,
    };
  }

  if (mentionedLot && isSelectionRequest(normalized)) {
    return {
      text: `Seleccioné el lote ${mentionedLot.batchCode}. Ya puedes pedirme su resumen o abrir una sección.`,
      actions,
    };
  }

  const requestedMode = findRequestedMode(normalized);
  if (requestedMode && isNavigationRequest(normalized)) {
    actions.push({ type: 'navigate', mode: requestedMode });
    return {
      text: `Abrí ${modeLabel(requestedMode)}${mentionedLot ? ` para el lote ${mentionedLot.batchCode}` : ''}.`,
      actions,
    };
  }

  if (isLotListRequest(normalized)) {
    return {
      text: describeAvailableLots(context.lots, context.selectedLot),
      actions,
    };
  }

  if (mentionedLot && mentionedLot.id !== context.selectedLot?.id) {
    return {
      text: `Seleccioné el lote ${mentionedLot.batchCode}. Estoy actualizando su expediente para responder con los datos correctos.`,
      actions,
      retryAfterTrace: {
        lotId: mentionedLot.id,
        input,
      },
    };
  }

  const activeLot = mentionedLot ?? context.selectedLot;
  const trace = activeLot?.id === context.trace?.id ? context.trace : null;

  if (!activeLot) {
    return {
      text: `Hay ${context.lots.length} lotes disponibles. Di "selecciona lote" seguido del código para comenzar.`,
      actions,
    };
  }

  if (
    needsTrace(normalized) &&
    (context.traceLoading || (!trace && !context.traceError))
  ) {
    return {
      text: `Estoy actualizando el expediente de ${activeLot.batchCode}. Enseguida te doy el resultado.`,
      actions,
      retryAfterTrace: {
        lotId: activeLot.id,
        input,
      },
    };
  }

  if (needsTrace(normalized) && context.traceError) {
    return {
      text: `No pude actualizar el expediente de ${activeLot.batchCode}: ${context.traceError}. Revisa la conexión e inténtalo nuevamente.`,
      actions,
    };
  }

  if (containsAny(normalized, ['siguiente paso', 'que falta', 'que hago', 'continuar', 'pendiente'])) {
    return nextStepReply(context, activeLot, trace, actions);
  }

  if (containsAny(normalized, ['semaforo', 'mercado', 'alerta roja', 'estado comercial'])) {
    return {
      text: describeMarketStatuses(activeLot, trace),
      actions,
    };
  }

  if (containsAny(normalized, ['laboratorio', 'wssv', 'metabisulfito', 'analisis'])) {
    return {
      text: describeLaboratory(activeLot, trace),
      actions,
    };
  }

  if (containsAny(normalized, ['sanidad', 'salud', 'operario', 'trabajador', 'apto'])) {
    return {
      text: describeHealth(activeLot, trace),
      actions,
    };
  }

  if (containsAny(normalized, ['reporte', 'pdf', 'anclaje', 'verificable', 'blockchain'])) {
    return {
      text: describeReports(activeLot, trace),
      actions,
    };
  }

  if (containsAny(normalized, ['sincronizacion', 'sincronizar', 'cola', 'offline', 'sin conexion'])) {
    return {
      text: context.pendingCount === 0
        ? 'La cola local está al día: no hay inspecciones pendientes de sincronización.'
        : `Hay ${context.pendingCount} ${plural(context.pendingCount, 'inspección pendiente', 'inspecciones pendientes')} en la cola local. Abre Perfil y pulsa "Sincronizar pendientes" cuando tengas conexión.`,
      actions,
    };
  }

  if (containsAny(normalized, ['resumen', 'estado', 'lote', 'como esta', 'informacion'])) {
    return {
      text: describeLot(activeLot, trace),
      actions,
    };
  }

  return {
    text: `Puedo ayudarte con el lote ${activeLot.batchCode}. Prueba preguntando "¿cómo está el semáforo?", "¿qué dice el laboratorio?", "¿qué falta?" o pídeme abrir y preparar una sección.`,
    actions,
  };
}

function nextStepReply(
  context: AssistantContext,
  lot: AssistantLot,
  trace: AssistantContext['trace'],
  actions: AssistantAction[],
): AssistantReply {
  if (!context.canWrite) {
    return {
      text: `El lote ${lot.batchCode} está disponible en modo consulta. Puedes revisar su expediente, semáforos y reportes.`,
      actions,
    };
  }
  if (!trace || trace.inspections.length === 0) {
    return {
      text: `El siguiente paso para ${lot.batchCode} es registrar la inspección y su fotografía. Di "abre inspección" cuando quieras continuar.`,
      actions,
    };
  }
  if (trace.workerHealthRecords.length === 0) {
    return {
      text: 'La inspección ya existe. Falta registrar la condición sanitaria del operario para completar el expediente operativo. Puedes decir "abre sanidad".',
      actions,
    };
  }
  const latestInspection = getLatestInspection(trace.inspections);
  if (!latestInspection?.laboratoryEvidence) {
    return {
      text: 'Inspección y sanidad están registradas. El siguiente paso demostrativo es agregar el resultado de laboratorio desde Expediente.',
      actions,
    };
  }
  if (trace.reports.length === 0) {
    return {
      text: `La evidencia principal está completa. Falta generar el reporte verificable desde Expediente.`,
      actions,
    };
  }
  if (context.pendingCount > 0) {
    return {
      text: `El expediente del lote está completo, pero quedan ${context.pendingCount} registros en la cola local. Sincronízalos desde Perfil.`,
      actions,
    };
  }
  return {
    text: `El flujo demostrativo de ${lot.batchCode} está completo: inspección, sanidad, laboratorio y reporte verificable. Puedes decir "abre expediente" para presentarlo.`,
    actions,
  };
}

function describeLot(lot: AssistantLot, trace: AssistantContext['trace']) {
  const inspections = trace?.inspections.length ?? lot._count?.inspections ?? 0;
  const reports = trace?.reports.length ?? lot._count?.reports ?? 0;
  const healthRecords = trace?.workerHealthRecords.length ?? 0;
  const route = [lot.originFarm, lot.destinationPort].filter(Boolean).join(' hacia ');
  const marketSummary = trace?.lotMarketStatuses.length
    ? ` Semáforos: ${trace.lotMarketStatuses.map((item) => `${item.market} ${statusLabels[item.trafficLight] ?? item.trafficLight.toLowerCase()}`).join(', ')}.`
    : ' Todavía no hay semáforos calculados en la traza cargada.';

  return `El lote ${lot.batchCode} de ${lot.company.name} contiene ${formatNumber(lot.weightKg)} kg de ${lot.species}. Estado: ${lot.status}.${route ? ` Ruta: ${route}.` : ''} Registra ${inspections} inspecciones, ${healthRecords} controles sanitarios y ${reports} reportes.${marketSummary}`;
}

function describeMarketStatuses(lot: AssistantLot, trace: AssistantContext['trace']) {
  if (!trace?.lotMarketStatuses.length) {
    return `El lote ${lot.batchCode} todavía no tiene semáforos disponibles. Registra una inspección para calcularlos.`;
  }

  return `Semáforos de ${lot.batchCode}: ${trace.lotMarketStatuses
    .map((status) => {
      const label = statusLabels[status.trafficLight] ?? status.trafficLight.toLowerCase();
      return `${status.market}: ${label}${status.reason ? `, ${status.reason}` : ''}`;
    })
    .join('. ')}.`;
}

function describeLaboratory(lot: AssistantLot, trace: AssistantContext['trace']) {
  const inspection = trace ? getLatestInspection(trace.inspections) : null;
  if (!inspection) {
    return `El lote ${lot.batchCode} todavía no tiene una inspección para consultar resultados.`;
  }
  const evidence = inspection.laboratoryEvidence;
  if (evidence) {
    const results = evidence.analyses.map((analysis) => {
      if (analysis.numericResult !== null) {
        return `${analysis.analyte}: ${formatNumber(analysis.numericResult)} ${analysis.concentrationUnit ?? ''}`.trim();
      }
      if (analysis.booleanResult !== null) {
        return `${analysis.analyte}: ${analysis.booleanResult ? 'detectado' : 'no detectado'}`;
      }
      return `${analysis.analyte}: registrado`;
    });
    return `Laboratorio de ${lot.batchCode}: ${evidence.laboratoryName}. ${results.join('. ')}.`;
  }

  const screening = [
    inspection.wssvDetected === null
      ? null
      : `WSSV ${inspection.wssvDetected ? 'detectado' : 'no detectado'}`,
    inspection.metabisulfiteEstimated === null
      ? null
      : `metabisulfito ${formatNumber(inspection.metabisulfiteEstimated)} ppm`,
  ].filter(Boolean);
  return screening.length
    ? `El lote ${lot.batchCode} tiene resultados de inspección: ${screening.join(' y ')}. El expediente aún no muestra evidencia de laboratorio.`
    : `La inspección de ${lot.batchCode} no contiene resultados analíticos disponibles.`;
}

function describeHealth(lot: AssistantLot, trace: AssistantContext['trace']) {
  if (!trace?.workerHealthRecords.length) {
    return `El lote ${lot.batchCode} no tiene controles sanitarios registrados.`;
  }
  const fit = trace.workerHealthRecords.filter((record) => record.isFitForWork).length;
  const observations = trace.workerHealthRecords.length - fit;
  return `Sanidad de ${lot.batchCode}: ${trace.workerHealthRecords.length} ${plural(trace.workerHealthRecords.length, 'registro', 'registros')}, ${fit} aptos y ${observations} con observación o restricción.`;
}

function describeReports(lot: AssistantLot, trace: AssistantContext['trace']) {
  if (!trace?.reports.length) {
    return `El lote ${lot.batchCode} todavía no tiene un reporte verificable. Puedes generarlo desde Expediente cuando exista al menos una inspección.`;
  }
  const anchored = trace.reports.filter((report) => report.blockchainAnchor).length;
  const confirmed = trace.reports.filter((report) => report.blockchainAnchor?.confirmedAt).length;
  return `El lote ${lot.batchCode} tiene ${trace.reports.length} ${plural(trace.reports.length, 'reporte', 'reportes')}; ${anchored} con anclaje de integridad y ${confirmed} confirmados. Ábrelos desde Expediente.`;
}

function parseInspectionDraft(normalized: string): AssistantInspectionDraft | null {
  const metabisulfite = findNumberAfter(normalized, ['metabisulfito', 'ppm']);
  const range = normalized.match(/(?:rango|entre)\s*(\d+(?:[.,]\d+)?)\s*(?:a|y|-)\s*(\d+(?:[.,]\d+)?)/);
  const confidenceValue = findNumberAfter(normalized, ['confianza']);
  const lesionValue = findNumberBefore(normalized, ['lesion', 'lesiones']);
  const positiveWssv = containsAny(normalized, ['wssv positivo', 'wssv detectado', 'detecta wssv']);
  const negativeWssv = containsAny(normalized, ['wssv negativo', 'wssv no detectado', 'sin wssv', 'no detecta wssv']);
  const wssvNotAssessed = containsAny(normalized, [
    'wssv no evaluado',
    'sin evaluacion wssv',
    'sin evaluar wssv',
  ]);
  const metabisulfiteNotMeasured = containsAny(normalized, [
    'metabisulfito no medido',
    'sin medicion de metabisulfito',
    'sin medir metabisulfito',
  ]);
  const metabisulfiteMeasured =
    !metabisulfiteNotMeasured &&
    containsAny(normalized, ['metabisulfito medido', 'medicion de metabisulfito']);

  if (
    metabisulfite === null &&
    !range &&
    confidenceValue === null &&
    lesionValue === null &&
    !positiveWssv &&
    !negativeWssv &&
    !wssvNotAssessed &&
    !metabisulfiteNotMeasured &&
    !metabisulfiteMeasured
  ) {
    return null;
  }

  const draft: AssistantInspectionDraft = {
    wssvProvenance: 'MANUAL',
    wssvModelVersion: null,
  };
  if (metabisulfite !== null) {
    draft.metabisulfiteMeasured = true;
    draft.metabisulfiteEstimated = formatInputNumber(metabisulfite);
  }
  if (range) {
    draft.metabisulfiteMeasured = true;
    draft.metabisulfiteMin = formatInputNumber(parseLocaleNumber(range[1]));
    draft.metabisulfiteMax = formatInputNumber(parseLocaleNumber(range[2]));
  }
  if (positiveWssv || negativeWssv) {
    draft.wssvAssessed = true;
    draft.wssvDetected = positiveWssv;
  }
  if (wssvNotAssessed) {
    draft.wssvAssessed = false;
    draft.wssvDetected = null;
  }
  if (metabisulfiteNotMeasured) {
    draft.metabisulfiteMeasured = false;
  } else if (metabisulfiteMeasured) {
    draft.metabisulfiteMeasured = true;
  }
  if (confidenceValue !== null) {
    const normalizedConfidence = confidenceValue > 1 ? confidenceValue / 100 : confidenceValue;
    draft.wssvConfidence = formatInputNumber(Math.min(1, normalizedConfidence));
  }
  if (lesionValue !== null) {
    draft.wssvLesionCount = String(Math.max(0, Math.round(lesionValue)));
  }
  return draft;
}

function parseHealthDraft(
  normalized: string,
  context: AssistantContext,
): AssistantHealthDraft | null {
  const temperature = findNumberAfter(normalized, ['temperatura']);
  const noSymptoms = containsAny(normalized, ['sin sintomas', 'no tiene sintomas']);
  const hasSymptoms = !noSymptoms && containsAny(normalized, ['con sintomas', 'tiene sintomas']);
  const noWounds = containsAny(normalized, ['sin heridas', 'sin herida', 'no tiene heridas']);
  const hasWounds = !noWounds && containsAny(normalized, ['con heridas', 'con herida', 'tiene heridas']);
  const notFit = containsAny(normalized, ['no apto', 'no es apto', 'inapto']);
  const fit = !notFit && containsAny(normalized, ['es apto', 'operario apto', 'y apto']);
  const worker = findWorker(normalized, context);

  if (
    temperature === null &&
    !noSymptoms &&
    !hasSymptoms &&
    !noWounds &&
    !hasWounds &&
    !notFit &&
    !fit &&
    !worker
  ) {
    return null;
  }

  const draft: AssistantHealthDraft = {};
  if (temperature !== null) draft.temperature = formatInputNumber(temperature);
  if (noSymptoms || hasSymptoms) draft.hasSymptoms = hasSymptoms;
  if (noWounds || hasWounds) draft.hasHandWounds = hasWounds;
  if (notFit || fit) draft.isFitForWork = fit;
  if (worker) draft.workerId = worker.id;
  return draft;
}

function describeInspectionDraft(draft: AssistantInspectionDraft) {
  const values: string[] = [];
  if (draft.wssvAssessed === false) {
    values.push('WSSV no evaluado');
  }
  if (draft.wssvDetected !== undefined) {
    if (draft.wssvDetected !== null) {
      values.push(`WSSV ${draft.wssvDetected ? 'detectado' : 'no detectado'}`);
    }
  }
  if (draft.metabisulfiteMeasured === false) values.push('metabisulfito no medido');
  if (
    draft.metabisulfiteMeasured === true &&
    !draft.metabisulfiteEstimated &&
    !draft.metabisulfiteMin
  ) {
    values.push('medición de metabisulfito declarada');
  }
  if (draft.metabisulfiteEstimated) {
    values.push(`metabisulfito ${draft.metabisulfiteEstimated} ppm`);
  }
  if (draft.metabisulfiteMin && draft.metabisulfiteMax) {
    values.push(`rango ${draft.metabisulfiteMin} a ${draft.metabisulfiteMax} ppm`);
  }
  if (draft.wssvConfidence) values.push(`confianza ${draft.wssvConfidence}`);
  if (draft.wssvLesionCount) values.push(`${draft.wssvLesionCount} lesiones`);
  return values.join(', ');
}

function describeHealthDraft(draft: AssistantHealthDraft) {
  const values: string[] = [];
  if (draft.temperature) values.push(`temperatura ${draft.temperature} grados`);
  if (draft.hasSymptoms !== undefined) values.push(draft.hasSymptoms ? 'con síntomas' : 'sin síntomas');
  if (draft.hasHandWounds !== undefined) values.push(draft.hasHandWounds ? 'con heridas' : 'sin heridas');
  if (draft.isFitForWork !== undefined) values.push(draft.isFitForWork ? 'apto' : 'no apto');
  if (draft.workerId) values.push('operario seleccionado');
  return values.join(', ');
}

function findMentionedLot(normalized: string, lots: AssistantLot[]) {
  return lots.find((lot) => {
    const code = normalize(lot.batchCode);
    if (normalized.includes(code)) return true;
    const suffix = code.match(/(\d{2,})$/)?.[1];
    return Boolean(suffix && new RegExp(`(?:lote|codigo)\\s*(?:demo\\s*)?(?:lote\\s*)?0*${Number(suffix)}\\b`).test(normalized));
  }) ?? null;
}

function findWorker(normalized: string, context: AssistantContext) {
  const explicit = context.workers.find((worker) =>
    normalized.includes(normalize(worker.name)) || normalized.includes(normalize(worker.email)),
  );
  if (explicit) return explicit;
  const partialMatches = context.workers.filter((worker) =>
    normalize(worker.name)
      .split(' ')
      .filter((part) => part.length >= 3)
      .some((part) => new RegExp(`\\b${escapeRegExp(part)}\\b`).test(normalized)),
  );
  if (partialMatches.length === 1) return partialMatches[0];
  return context.workers.length === 1 ? context.workers[0] : null;
}

function findRequestedMode(normalized: string) {
  return modeKeywords.find((item) => containsAny(normalized, item.words))?.mode ?? null;
}

function isHelpRequest(normalized: string) {
  return containsAny(normalized, ['ayuda', 'que puedes hacer', 'comandos', 'como me ayudas']);
}

function isSelectionRequest(normalized: string) {
  return containsAny(normalized, ['selecciona', 'elige', 'cambia al lote', 'usar lote', 'activa lote']);
}

function isLotListRequest(normalized: string) {
  return containsAny(normalized, [
    'lista de lotes',
    'lista los lotes',
    'lotes disponibles',
    'que lotes hay',
    'muestra los lotes',
  ]);
}

function needsTrace(normalized: string) {
  return containsAny(normalized, [
    'siguiente paso',
    'que falta',
    'que hago',
    'continuar',
    'pendiente',
    'semaforo',
    'mercado',
    'alerta roja',
    'estado comercial',
    'laboratorio',
    'wssv',
    'metabisulfito',
    'analisis',
    'sanidad',
    'salud',
    'operario',
    'trabajador',
    'apto',
    'reporte',
    'pdf',
    'anclaje',
    'verificable',
    'blockchain',
  ]);
}

function isNavigationRequest(normalized: string) {
  return containsAny(normalized, ['abre', 'ir a', 've a', 'muestra', 'llevame', 'entrar a']);
}

function wantsPreparation(normalized: string, section: 'inspeccion' | 'sanidad') {
  const sectionWords = section === 'inspeccion'
    ? ['inspeccion', 'hallazgos']
    : ['sanidad', 'salud', 'registro sanitario'];
  return containsAny(normalized, sectionWords) &&
    containsAny(normalized, ['prepara', 'completa', 'llena', 'rellena', 'carga', 'registra']);
}

function appendNavigation(actions: AssistantAction[], mode: AssistantMode) {
  return [...actions, { type: 'navigate', mode } as AssistantAction];
}

function modeLabel(mode: AssistantMode) {
  const labels: Record<AssistantMode, string> = {
    overview: 'Resumen',
    inspection: 'Inspección',
    health: 'Sanidad',
    evidence: 'Expediente',
    profile: 'Perfil',
  };
  return labels[mode];
}

function getLatestInspection(inspections: AssistantInspection[]) {
  return [...inspections].sort(
    (left, right) =>
      new Date(right.conductedAt).getTime() - new Date(left.conductedAt).getTime(),
  )[0] ?? null;
}

function findNumberAfter(normalized: string, labels: string[]) {
  for (const label of labels) {
    const match = normalized.match(new RegExp(`${label}(?:\\s+(?:de|es))?\\s*[:=]?\\s*(\\d+(?:[.,]\\d+)?)`));
    if (match) return parseLocaleNumber(match[1]);
  }
  return null;
}

function findNumberBefore(normalized: string, labels: string[]) {
  for (const label of labels) {
    const match = normalized.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${label}`));
    if (match) return parseLocaleNumber(match[1]);
  }
  return null;
}

function parseLocaleNumber(value: string) {
  return Number(value.replace(',', '.'));
}

function formatInputNumber(value: number) {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)));
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2 }).format(value);
}

function plural(count: number, singular: string, pluralValue: string) {
  return count === 1 ? singular : pluralValue;
}

function describeAvailableLots(lots: AssistantLot[], selectedLot: AssistantLot | null) {
  if (lots.length === 0) {
    return 'No hay lotes disponibles para tu cuenta.';
  }
  const visibleLots = lots.slice(0, 8).map((lot) =>
    lot.id === selectedLot?.id ? `${lot.batchCode}, activo` : lot.batchCode,
  );
  const remaining = lots.length - visibleLots.length;
  return `Tienes ${lots.length} ${plural(lots.length, 'lote disponible', 'lotes disponibles')}: ${visibleLots.join(', ')}${remaining > 0 ? ` y ${remaining} más` : ''}. Di "selecciona lote" seguido del código para cambiar.`;
}

function containsAny(value: string, candidates: string[]) {
  return candidates.some((candidate) => value.includes(candidate));
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[¿?¡!]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
