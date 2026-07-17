import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { SemaphoreService } from './semaphore.service';

@Controller('lots/:lotId/market-status')
export class SemaphoreController {
  constructor(private readonly semaphoreService: SemaphoreService) {}

  @Get()
  getStatuses(
    @Param('lotId') lotId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.semaphoreService.getStatusesForLot(lotId, user);
  }
}
