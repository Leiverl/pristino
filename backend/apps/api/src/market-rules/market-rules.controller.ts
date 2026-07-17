import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { Market, Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { MarketRulesService } from './market-rules.service';
import { UpdateMarketRuleDto } from './dto/update-market-rule.dto';

@Controller('market-rules')
export class MarketRulesController {
  constructor(private readonly marketRulesService: MarketRulesService) {}

  @Get()
  findAll() {
    return this.marketRulesService.findAll();
  }

  @Get(':market')
  findOne(@Param('market') market: Market) {
    return this.marketRulesService.findOne(market.toUpperCase() as Market);
  }

  @Roles(Role.ADMIN)
  @Patch(':market')
  update(
    @Param('market') market: Market,
    @Body() dto: UpdateMarketRuleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.marketRulesService.update(
      market.toUpperCase() as Market,
      dto,
      user,
    );
  }
}
