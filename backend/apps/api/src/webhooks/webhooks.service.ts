import { ConflictException, Injectable } from '@nestjs/common';
import { LabResultSource, Prisma } from '@prisma/client';
import { InspectionsService } from '../inspections/inspections.service';
import { PrismaService } from '../prisma/prisma.service';
import { LabResultDto } from './dto/lab-result.dto';

@Injectable()
export class WebhooksService {
  constructor(
    private readonly inspectionsService: InspectionsService,
    private readonly prisma: PrismaService,
  ) {}

  async receiveLabResult(
    dto: LabResultDto,
    nonce: string,
    payloadHash: string,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.webhookEvent.findUnique({
          where: { nonce },
        });
        if (existing) {
          return this.resolveDuplicate(existing, payloadHash);
        }

        const event = await tx.webhookEvent.create({
          data: {
            nonce,
            eventType: 'lab.result',
            payloadHash,
            payload: { ...dto },
          },
        });
        await this.inspectionsService.applyLabResultInTransaction(
          dto.inspectionId,
          {
            labConfirmed: true,
            labMetabisulfite: dto.labMetabisulfite,
            labWssvResult: dto.labWssvResult,
            labReportRef: dto.labReportRef,
          },
          tx,
          {
            source: LabResultSource.SIGNED_WEBHOOK,
            preventOverwrite: true,
            webhookEventId: event.id,
          },
        );
        await tx.webhookEvent.update({
          where: { id: event.id },
          data: { processedAt: new Date() },
        });

        return { received: true, duplicate: false, eventId: event.id };
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const existing = await this.prisma.webhookEvent.findUnique({
          where: { nonce },
        });
        if (existing) {
          return this.resolveDuplicate(existing, payloadHash);
        }
      }
      throw error;
    }
  }

  private resolveDuplicate(
    event: { id: string; payloadHash: string; processedAt: Date | null },
    payloadHash: string,
  ) {
    if (event.payloadHash !== payloadHash || !event.processedAt) {
      throw new ConflictException('Webhook nonce has already been used.');
    }

    return { received: true, duplicate: true, eventId: event.id };
  }
}

function isUniqueConstraintError(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
