import { Body, Controller, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { DemoService } from './demo.service';
import { ResetDemoDto } from './dto/reset-demo.dto';

@Controller('demo')
export class DemoController {
  constructor(private readonly demoService: DemoService) {}

  @Roles(Role.ADMIN)
  @Post('reset')
  reset(@Body() dto: ResetDemoDto) {
    return this.demoService.reset(dto.confirmation);
  }
}
