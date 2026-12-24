import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BedrockRuntimeClient,
  ConverseCommand,
} from '@aws-sdk/client-bedrock-runtime';
import type { AssistantChatRequestDto, AssistantChatResponseDto } from './dto/assistant-request.dto';

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  private readonly groqApiKey: string;
  private readonly geminiApiKey: string;
  private readonly groqApiUrl = 'https://api.groq.com/openai/v1/chat/completions';
  private readonly geminiApiUrl =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';

  constructor(private readonly configService: ConfigService) {
    this.groqApiKey = this.configService.get<string>('GROQ_API_KEY') ?? '';
    this.geminiApiKey = this.configService.get<string>('GEMINI_API_KEY') ?? '';
  }

  async chat(dto: AssistantChatRequestDto): Promise<AssistantChatResponseDto> {
    const systemPrompt = this.buildPrompt(dto.message, dto.context);

    const bedrockReply = await this.tryBedrock(systemPrompt);
    if (bedrockReply) return bedrockReply;

    if (this.groqApiKey) {
      const groqReply = await this.tryGroq(systemPrompt);
      if (groqReply) return groqReply;
    }

    if (this.geminiApiKey) {
      const geminiReply = await this.tryGemini(systemPrompt);
      if (geminiReply) return geminiReply;
    }

    return {
      text: 'El asistente de IA no está disponible ahora. El Copiloto básico sigue funcionando.',
      actions: [],
    };
  }

  private async tryBedrock(
    systemPrompt: string,
  ): Promise<AssistantChatResponseDto | null> {
    const region = this.configService.get<string>('BEDROCK_REGION')?.trim();
    const modelId = (
      this.configService.get<string>('BEDROCK_MODEL_ID') ??
      this.configService.get<string>('AI_MODEL_ID')
    )?.trim();
    if (!region || !modelId) return null;

    try {
      const client = new BedrockRuntimeClient({ region });
      const response = await client.send(
        new ConverseCommand({
          modelId,
          messages: [
            { role: 'user', content: [{ text: systemPrompt }] },
          ],
          inferenceConfig: { temperature: 0.3, maxTokens: 512 },
        }),
      );
      const text = response.output?.message?.content?.[0]?.text;
      if (!text) return null;
      return this.parseJsonResponse(text);
    } catch (error) {
      this.logger.error(
        'Bedrock API call failed',
        error instanceof Error ? error.message : String(error),
      );
      return null;
    }
  }

  private async tryGroq(systemPrompt: string): Promise<AssistantChatResponseDto | null> {
    try {
      const response = await fetch(this.groqApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.groqApiKey}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: systemPrompt },
          ],
          temperature: 0.3,
          max_tokens: 512,
          response_format: { type: 'json_object' },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'unknown');
        this.logger.error(`Groq API error ${response.status}: ${errorText}`);
        return null;
      }

      const data = (await response.json()) as GroqResponse;
      const content = data.choices?.[0]?.message?.content;
      if (!content) return null;

      return this.parseJsonResponse(content);
    } catch (error) {
      this.logger.error('Groq API call failed', error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  private async tryGemini(systemPrompt: string): Promise<AssistantChatResponseDto | null> {
    try {
      const response = await fetch(`${this.geminiApiUrl}?key=${this.geminiApiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: systemPrompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 512 },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'unknown');
        this.logger.error(`Gemini API error ${response.status}: ${errorText}`);
        return null;
      }

      const data = (await response.json()) as GeminiResponse;
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return null;

      return this.parseJsonResponse(text);
    } catch (error) {
      this.logger.error('Gemini API call failed', error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  private parseJsonResponse(rawText: string): AssistantChatResponseDto | null {
    try {
      let jsonText = rawText.trim();
      const jsonMatch = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch) {
        jsonText = jsonMatch[1].trim();
      }

      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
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

Debes devolver UNICAMENTE JSON con esta estructura exacta:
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
}

type GroqResponse = {
  choices?: Array<{
    message?: { content?: string };
  }>;
};

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
};
