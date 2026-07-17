import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { InspectionsService } from './inspections.service';

@Controller('lots/:lotId/inspections')
export class LotsInspectionsController {
  constructor(private readonly inspectionsService: InspectionsService) {}

  @Get()
  listByLot(
    @Param('lotId') lotId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.inspectionsService.listByLot(lotId, user);
  }
}
