import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { LabResultDto } from './dto/lab-result.dto';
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
    const secret = this.configService.get<string>('LAB_WEBHOOK_SECRET');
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

    const payloadHash = createHash('sha256').update(rawBody).digest('hex');
    return this.webhooksService.receiveLabResult(dto, nonce, payloadHash);
  }
}
