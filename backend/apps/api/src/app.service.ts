import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

@Injectable()
export class AppService {
  constructor(private readonly prisma: PrismaService) {}

  getOverview() {
    return {
      service: 'pristino-api',
      phase: 'core-platform',
      status: 'ok',
    };
  }

  async getHealth() {
    try {
      await this.prisma.$queryRaw`SELECT COUNT(*)::int FROM "AuthSession"`;
    } catch {
      throw new ServiceUnavailableException({
        service: 'pristino-api',
        status: 'degraded',
        database: 'disconnected',
      });
    }

    return {
      service: 'pristino-api',
      status: 'healthy',
      database: 'connected',
    };
  }
}
