import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { MaintenanceService } from './maintenance.service';
import { PrismaService } from './prisma.service';

@Injectable()
export class AppService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly maintenance: MaintenanceService,
  ) {}

  getOverview() {
    return {
      service: 'pristino-worker',
      phase: 'maintenance',
      status: 'running',
    };
  }

  async getHealth() {
    try {
      await this.prisma.$queryRaw`SELECT COUNT(*)::int FROM "AuthSession"`;
    } catch {
      throw new ServiceUnavailableException({
        service: 'pristino-worker',
        status: 'degraded',
        database: 'disconnected',
        maintenance: this.maintenance.getStatus(),
      });
    }

    return {
      service: 'pristino-worker',
      status: 'healthy',
      database: 'connected',
      maintenance: this.maintenance.getStatus(),
    };
  }
}
