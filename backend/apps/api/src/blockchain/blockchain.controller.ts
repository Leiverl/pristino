import { Controller, Get, Param, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { BlockchainService } from './blockchain.service';

@Controller()
export class BlockchainController {
  constructor(private readonly blockchainService: BlockchainService) {}

  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @Post('reports/:reportId/anchor')
  anchorReport(
    @Param('reportId') reportId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.blockchainService.anchorReport(reportId, user);
  }

  @Get('anchors/:id')
  findAnchor(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.blockchainService.findAnchor(id, user);
  }
}
