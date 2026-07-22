import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

@Injectable()
export class AppService {
  private readonly startedAt = new Date();

  constructor(private readonly prisma: PrismaService) {}

  getOverview() {
    return {
      service: 'pristino-api',
      phase: 'core-platform',
      status: 'ok',
    };
  }

  getLiveness() {
    return {
      service: 'pristino-api',
      status: 'alive',
      startedAt: this.startedAt.toISOString(),
      uptimeSeconds: Math.floor((Date.now() - this.startedAt.getTime()) / 1000),
    };
  }

  async getReadiness() {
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
      startedAt: this.startedAt.toISOString(),
    };
  }
}
