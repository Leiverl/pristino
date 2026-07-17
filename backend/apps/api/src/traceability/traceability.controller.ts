import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { CreateWorkerHealthRecordDto } from './dto/create-worker-health-record.dto';
import { TraceabilityService } from './traceability.service';

@Controller('lots/:lotId')
export class TraceabilityController {
  constructor(private readonly traceabilityService: TraceabilityService) {}

  @Post('health-records')
  createHealthRecord(
    @Param('lotId') lotId: string,
    @Body() dto: CreateWorkerHealthRecordDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.traceabilityService.createHealthRecord(lotId, dto, user);
  }

  @Get('trace')
  getLotTrace(
    @Param('lotId') lotId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.traceabilityService.getLotTrace(lotId, user);
  }
}
