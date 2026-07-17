import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { CreateInspectionDto } from './dto/create-inspection.dto';
import { ListInspectionsQueryDto } from './dto/list-inspections-query.dto';
import { UpdateLabConfirmationDto } from './dto/update-lab-confirmation.dto';
import { InspectionsService } from './inspections.service';

@Controller('inspections')
export class InspectionsController {
  constructor(private readonly inspectionsService: InspectionsService) {}

  @Get()
  findAll(
    @Query() query: ListInspectionsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.inspectionsService.findAll(query, user);
  }

  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @Post()
  create(
    @Body() dto: CreateInspectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.inspectionsService.create(dto, user);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.inspectionsService.findOne(id, user);
  }

  @Roles(Role.ADMIN, Role.SUPERVISOR)
  @Patch(':id/lab-confirmation')
  updateLabConfirmation(
    @Param('id') id: string,
    @Body() dto: UpdateLabConfirmationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.inspectionsService.updateLabConfirmation(id, dto, user);
  }
}
