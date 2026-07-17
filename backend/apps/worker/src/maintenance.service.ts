import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from './prisma.service';

@Injectable()
export class MaintenanceService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MaintenanceService.name);
  private lastStartedAt: Date | null = null;
  private lastSucceededAt: Date | null = null;
  private lastDeletedCount = 0;
  private lastError: string | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    await this.cleanupSessions();
  }

  @Cron(CronExpression.EVERY_HOUR)
  async cleanupSessions() {
    this.lastStartedAt = new Date();
    const retentionBoundary = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    try {
      const result = await this.prisma.authSession.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: new Date() } },
            { revokedAt: { lt: retentionBoundary } },
          ],
        },
      });

      this.lastSucceededAt = new Date();
      this.lastDeletedCount = result.count;
      this.lastError = null;
      this.logger.log(
        `Session cleanup completed; removed ${result.count} records.`,
      );
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error('Session cleanup failed.', error);
      throw error;
    }
  }

  getStatus() {
    return {
      lastStartedAt: this.lastStartedAt,
      lastSucceededAt: this.lastSucceededAt,
      lastDeletedCount: this.lastDeletedCount,
      lastError: this.lastError,
    };
  }
}
