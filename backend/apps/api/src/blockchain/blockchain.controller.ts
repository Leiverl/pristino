import { Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { BlockchainService } from './blockchain.service';

@Controller()
export class BlockchainController {
  constructor(private readonly blockchainService: BlockchainService) {}

  @Post('reports/:reportId/anchor')
  anchorReport(
    @Param('reportId') reportId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.blockchainService.anchorReport(reportId, user);
  }

  @Get('anchors/:id')
  findAnchor(@Param('id') id: string) {
    return this.blockchainService.findAnchor(id);
  }
}
