import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Session housekeeping moved from the standalone worker: Amplify Gen 3 has no
 * scheduled jobs, so cleanup runs when the API boots and hourly while its
 * process is alive. AuthSession expiry is still enforced on every request.
 */
@Injectable()
export class MaintenanceService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(MaintenanceService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    await this.cleanupSessions().catch((error: unknown) => {
      this.logger.error('Initial session cleanup failed.', error);
    });
    this.timer = setInterval(() => {
      void this.cleanupSessions().catch(() => undefined);
    }, 60 * 60 * 1000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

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
    this.logger.log(
      `Session cleanup completed; removed ${result.count} records.`,
    );
  }
}
