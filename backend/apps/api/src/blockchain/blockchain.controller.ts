import { Controller, Get, Param, Post } from '@nestjs/common';
import { BlockchainService } from './blockchain.service';

@Controller()
export class BlockchainController {
  constructor(private readonly blockchainService: BlockchainService) {}

  @Post('reports/:reportId/anchor')
  anchorReport(@Param('reportId') reportId: string) {
    return this.blockchainService.anchorReport(reportId);
  }

  @Get('anchors/:id')
  findAnchor(@Param('id') id: string) {
    return this.blockchainService.findAnchor(id);
  }
}
