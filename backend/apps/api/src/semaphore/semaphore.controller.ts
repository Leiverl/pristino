import { Controller, Get, Param } from '@nestjs/common';
import { SemaphoreService } from './semaphore.service';

@Controller('lots/:lotId/market-status')
export class SemaphoreController {
  constructor(private readonly semaphoreService: SemaphoreService) {}

  @Get()
  getStatuses(@Param('lotId') lotId: string) {
    return this.semaphoreService.getStatusesForLot(lotId);
  }
}
