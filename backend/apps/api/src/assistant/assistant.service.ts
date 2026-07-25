import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AssistantChatRequestDto, AssistantChatResponseDto } from './dto/assistant-request.dto';

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  private readonly geminiApiKey: string;
  private readonly geminiApiUrl =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent';

  constructor(private readonly configService: ConfigService) {
    this.geminiApiKey = this.configService.get<string>('GEMINI_API_KEY') ?? '';
  }

  async chat(dto: AssistantChatRequestDto): Promise<AssistantChatResponseDto> {
    if (!this.geminiApiKey) {
      return {
        text: 'El asistente por IA no está configurado. El Copiloto Pristino sigue disponible con su modo básico.',
        actions: [],
      };
    }

    const prompt = this.buildPrompt(dto.message, dto.context);

    try {
      const response = await fetch(
        `${this.geminiApiUrl}?key=${this.geminiApiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 512,
              responseMimeType: 'application/json',
            },
            safetySettings: [
              { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
              { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
              { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
              { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
            ],
          }),
        },
      );

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'unknown');
        this.logger.error(`Gemini API error ${response.status}: ${errorText}`);
        return {
          text: 'El asistente no pudo procesar tu consulta en este momento. Intenta de nuevo o usa el asistente básico.',
          actions: [],
        };
      }

      const data = await response.json() as GeminiResponse;
      const reply = this.parseGeminiResponse(data);

      if (!reply) {
        return {
          text: 'No entendí bien tu consulta. Podés reformularla o pedir ayuda con "¿qué puedes hacer?".',
          actions: [],
        };
      }

      return reply;
    } catch (error) {
      this.logger.error('Gemini API call failed', error instanceof Error ? error.message : String(error));
      return {
        text: 'No pude conectar con el asistente. El modo básico sigue disponible.',
        actions: [],
      };
    }
  }

  private buildPrompt(message: string, context: AssistantChatRequestDto['context']): string {
    const activeLot = context.selectedLot;
    const lotInfo = activeLot
      ? `- Lote activo: ${activeLot.batchCode} (${activeLot.species}, ${activeLot.weightKg} kg, estado: ${activeLot.status})`
      : '- No hay lote activo';

    const lotsList = context.lots
      .slice(0, 10)
      .map((l) => `  - ${l.batchCode}${l.id === activeLot?.id ? ' (activo)' : ''}`)
      .join('\n');

    return `Eres el Copiloto Pristino, asistente operativo para gestion de lotes de camaron.

Contexto actual:
- Usuario: ${context.userName}
- Permiso de escritura: ${context.canWrite ? 'si' : 'no'}
${lotInfo}
- Modo actual: ${context.activeMode}
- ${context.lots.length} lote(s) disponible(s):
${lotsList}
- Hay ${context.pendingCount} inspeccion(es) pendiente(s) de sincronizar
- Tiene foto capturada: ${context.hasCapturedPhoto ? 'si' : 'no'}

Debes devolver UNICAMENTE JSON con esta estructura exacta (sin markdown, sin texto adicional):
{
  "text": "Respuesta en espanol, maximo 3 oraciones, tono profesional",
  "actions": []
}

Instrucciones para actions:
- Si el usuario pide navegar (abre, ir a, muestra): agregar { "type": "navigate", "mode": "inspection|health|evidence|profile|overview" }
- Si pide seleccionar un lote por su codigo: agregar { "type": "select-lot", "lotId": "id-del-lote" }
- Si pide preparar formulario de inspeccion: agregar { "type": "prepare-inspection", "lotId": "id", "draft": { "wssvAssessed": true, "wssvDetected": true/false, "metabisulfiteMeasured": true, "metabisulfiteEstimated": "42", "wssvProvenance": "MANUAL", "wssvModelVersion": null } }
- Si pide preparar registro sanitario: agregar { "type": "prepare-health", "lotId": "id", "draft": { "temperature": "36.5", "hasSymptoms": false, "hasHandWounds": false, "isFitForWork": true } }
- El campo "lotId" en prepare-* DEBE ser el id real del lote, usa el contexto
- Si no hay accion clara: actions vacio

Mensaje del usuario: ${message}`;
  }

  private parseGeminiResponse(data: GeminiResponse): AssistantChatResponseDto | null {
    try {
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return null;
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (typeof parsed.text !== 'string' || !parsed.text.trim()) return null;
      const actions = Array.isArray(parsed.actions) ? parsed.actions : [];
      return {
        text: parsed.text.trim(),
        actions: actions.map((a: Record<string, unknown>) => ({
          type: String(a.type ?? ''),
          lotId: a.lotId != null ? String(a.lotId) : undefined,
          mode: a.mode != null ? String(a.mode) : undefined,
          draft: a.draft != null ? a.draft as Record<string, unknown> : undefined,
        })),
      };
    } catch {
      return null;
    }
  }
}

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
};
