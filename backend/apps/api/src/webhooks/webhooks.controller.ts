import {
  Body,
  Controller,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Public } from '../common/decorators/public.decorator';
import { LabResultDto } from './dto/lab-result.dto';
import { WebhooksService } from './webhooks.service';

@Controller('webhooks')
export class WebhooksController {
  constructor(
    private readonly webhooksService: WebhooksService,
    private readonly configService: ConfigService,
  ) {}

  @Public()
  @Post('lab-result')
  receiveLabResult(
    @Body() dto: LabResultDto,
    @Headers('x-webhook-secret') webhookSecret?: string,
  ) {
    const expectedSecret = this.configService.get<string>('LAB_WEBHOOK_SECRET');

    if (expectedSecret && webhookSecret !== expectedSecret) {
      throw new UnauthorizedException('Invalid webhook secret.');
    }

    return this.webhooksService.receiveLabResult(dto);
  }
}
