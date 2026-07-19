import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Market, Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { MarketRulesService } from './market-rules.service';
import { ApproveMarketRuleDto } from './dto/approve-market-rule.dto';
import { RevokeMarketRuleApprovalDto } from './dto/revoke-market-rule-approval.dto';
import { UpdateMarketRuleDto } from './dto/update-market-rule.dto';

@Controller('market-rules')
export class MarketRulesController {
  constructor(private readonly marketRulesService: MarketRulesService) {}

  @Get()
  findAll() {
    return this.marketRulesService.findAll();
  }

  @Get(':market')
  findOne(@Param('market', new ParseEnumPipe(Market)) market: Market) {
    return this.marketRulesService.findOne(market);
  }

  @Get(':market/reviews')
  findReviews(@Param('market', new ParseEnumPipe(Market)) market: Market) {
    return this.marketRulesService.findReviews(market);
  }

  @Roles(Role.ADMIN)
  @Patch(':market')
  update(
    @Param('market', new ParseEnumPipe(Market)) market: Market,
    @Body() dto: UpdateMarketRuleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.marketRulesService.update(market, dto, user);
  }

  @Roles(Role.ADMIN)
  @Post(':market/approve')
  approve(
    @Param('market', new ParseEnumPipe(Market)) market: Market,
    @Body() dto: ApproveMarketRuleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.marketRulesService.approve(market, dto, user);
  }

  @Roles(Role.ADMIN)
  @Post(':market/revoke')
  revoke(
    @Param('market', new ParseEnumPipe(Market)) market: Market,
    @Body() dto: RevokeMarketRuleApprovalDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.marketRulesService.revoke(market, dto, user);
  }
}
