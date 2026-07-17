import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from './prisma.service';

@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_HOUR)
  async cleanupSessions() {
    const retentionBoundary = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const result = await this.prisma.authSession.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          { revokedAt: { lt: retentionBoundary } },
        ],
      },
    });

    if (result.count > 0) {
      this.logger.log(
        `Removed ${result.count} expired authentication sessions.`,
      );
    }
  }
}
