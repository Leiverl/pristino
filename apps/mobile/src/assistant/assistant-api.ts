import type { AssistantContext } from './assistant-types';

type AssistantApiResponse = {
  text: string;
  actions: Array<{
    type: string;
    lotId?: string;
    mode?: string;
    draft?: Record<string, unknown>;
  }>;
};

export async function callAssistantApi(
  message: string,
  context: AssistantContext,
): Promise<AssistantApiResponse | null> {
  if (!context.token || !context.apiUrl) return null;

  const contextPayload = {
    userName: context.userName,
    canWrite: context.canWrite,
    activeMode: context.activeMode,
    selectedLot: context.selectedLot
      ? {
          id: context.selectedLot.id,
          batchCode: context.selectedLot.batchCode,
          status: context.selectedLot.status,
          species: context.selectedLot.species,
          weightKg: context.selectedLot.weightKg,
          originFarm: context.selectedLot.originFarm,
          destinationPort: context.selectedLot.destinationPort,
          company: context.selectedLot.company,
          _count: context.selectedLot._count,
        }
      : null,
    lots: context.lots.map((lot) => ({
      id: lot.id,
      batchCode: lot.batchCode,
      status: lot.status,
      species: lot.species,
      weightKg: lot.weightKg,
      originFarm: lot.originFarm,
      destinationPort: lot.destinationPort,
      company: lot.company,
      _count: lot._count,
    })),
    pendingCount: context.pendingCount,
    hasCapturedPhoto: context.hasCapturedPhoto,
  };

  try {
    const response = await fetch(`${context.apiUrl}/assistant/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${context.token}`,
      },
      body: JSON.stringify({ message, context: contextPayload }),
    });

    if (!response.ok) return null;

    const data = (await response.json()) as AssistantApiResponse;
    if (!data.text?.trim()) return null;

    return data;
  } catch {
    return null;
  }
}
