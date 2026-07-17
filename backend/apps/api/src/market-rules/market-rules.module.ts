import { Module } from '@nestjs/common';
import { MarketRulesController } from './market-rules.controller';
import { MarketRulesService } from './market-rules.service';

@Module({
  controllers: [MarketRulesController],
  providers: [MarketRulesService],
  exports: [MarketRulesService],
})
export class MarketRulesModule {}
