import { Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Injectable()
export class AppService {
  constructor(private readonly prisma: PrismaService) {}

  getOverview() {
    return {
      service: 'pristino-worker',
      phase: 'setup',
      status: 'idle',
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
      service: 'pristino-worker',
      status: database === 'connected' ? 'healthy' : 'degraded',
      database,
    };
  }
}
