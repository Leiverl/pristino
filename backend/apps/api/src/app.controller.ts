import { Controller, Get } from '@nestjs/common';
import { Public } from './common/decorators/public.decorator';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Public()
  @Get()
  getOverview() {
    return this.appService.getOverview();
  }

  @Public()
  @Get('health')
  getHealth() {
    return this.appService.getReadiness();
  }

  @Public()
  @Get('health/live')
  getLiveness() {
    return this.appService.getLiveness();
  }

  @Public()
  @Get('health/ready')
  getReadiness() {
    return this.appService.getReadiness();
  }
}
