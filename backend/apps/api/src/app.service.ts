import { Injectable } from '@nestjs/common';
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
    let database = 'disconnected';

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = 'connected';
    } catch {
      database = 'disconnected';
    }

    return {
      service: 'pristino-api',
      status: database === 'connected' ? 'healthy' : 'degraded',
      database,
    };
  }
}
