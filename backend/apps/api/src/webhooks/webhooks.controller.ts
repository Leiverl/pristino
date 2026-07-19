import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { LaboratoryEnvironment, Role } from '@prisma/client';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { LabResultDto } from './dto/lab-result.dto';
import { SimulateLabResultDto } from './dto/simulate-lab-result.dto';
import { WebhooksService } from './webhooks.service';

const MAX_WEBHOOK_AGE_SECONDS = 300;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('webhooks')
export class WebhooksController {
  constructor(
    private readonly webhooksService: WebhooksService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Post('lab-result')
  @HttpCode(200)
  receiveLabResult(
    @Body() dto: LabResultDto,
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-webhook-timestamp') timestamp?: string,
    @Headers('x-webhook-nonce') nonce?: string,
    @Headers('x-webhook-signature') signature?: string,
  ) {
    const payloadHash = this.verifyRequest(
      'LAB_WEBHOOK_SECRET',
      request,
      timestamp,
      nonce,
      signature,
    );
    this.assertProductionLaboratoryAllowed(dto);
    return this.webhooksService.receiveLabResult(
      dto,
      nonce!,
      payloadHash,
      LaboratoryEnvironment.PRODUCTION,
    );
  }

  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @Post('lab-result/sandbox/:inspectionId/simulate')
  @HttpCode(200)
  simulateSandboxLabResult(
    @Param('inspectionId') inspectionId: string,
    @Body() dto: SimulateLabResultDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.webhooksService.simulateLabResult(inspectionId, dto, user);
  }

  private verifyRequest(
    secretName: 'LAB_WEBHOOK_SECRET',
    request: RawBodyRequest<Request>,
    timestamp?: string,
    nonce?: string,
    signature?: string,
  ) {
    const secret = this.configService.get<string>(secretName);
    const rawBody = request.rawBody;
    const parsedTimestamp = Number(timestamp);
    const now = Math.floor(Date.now() / 1000);
    const signatureMatch = /^sha256=([a-f0-9]{64})$/i.exec(signature ?? '');

    if (
      !secret ||
      !rawBody ||
      !timestamp ||
      !Number.isInteger(parsedTimestamp) ||
      Math.abs(now - parsedTimestamp) > MAX_WEBHOOK_AGE_SECONDS ||
      !nonce ||
      !UUID_PATTERN.test(nonce) ||
      !signatureMatch
    ) {
      throw new UnauthorizedException('Invalid webhook signature.');
    }

    const message = Buffer.concat([
      Buffer.from(`${timestamp}.${nonce}.`, 'utf8'),
      rawBody,
    ]);
    const expected = createHmac('sha256', secret).update(message).digest();
    const provided = Buffer.from(signatureMatch[1], 'hex');
    if (
      provided.length !== expected.length ||
      !timingSafeEqual(provided, expected)
    ) {
      throw new UnauthorizedException('Invalid webhook signature.');
    }

    return createHash('sha256').update(rawBody).digest('hex');
  }

  private assertProductionLaboratoryAllowed(dto: LabResultDto) {
    const accreditation = dto.laboratory.accreditation;
    if (!accreditation) {
      throw new UnauthorizedException(
        'Production laboratory accreditation is required.',
      );
    }

    const configured = this.configService.get<string>(
      'LAB_ALLOWED_ACCREDITATIONS',
    );
    if (!configured && process.env.NODE_ENV !== 'production') {
      return;
    }
    const identity = `${accreditation.body}:${accreditation.number}`;
    const allowed = (configured ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    if (!allowed.includes(identity)) {
      throw new UnauthorizedException('Laboratory identity is not allowed.');
    }
  }
}
