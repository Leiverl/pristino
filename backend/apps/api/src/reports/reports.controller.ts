import { Controller, Get, Param, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { ReportsService } from './reports.service';

@Controller()
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @Post('lots/:lotId/report')
  createForLot(
    @Param('lotId') lotId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.reportsService.createForLot(lotId, user);
  }

  @Get('reports/:id')
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.reportsService.findOne(id, user);
  }

  @Public()
  @Get('public/reports/:hash')
  findPublicByHash(@Param('hash') hash: string) {
    return this.reportsService.findPublicByHash(hash);
  }
}
