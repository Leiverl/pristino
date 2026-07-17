import { ServiceUnavailableException } from '@nestjs/common';
import type { MaintenanceService } from './maintenance.service';
import type { PrismaService } from './prisma.service';
import { AppService } from './app.service';

describe('AppService health', () => {
  const maintenance = {
    getStatus: jest.fn().mockReturnValue({ lastSucceededAt: null }),
  } as unknown as MaintenanceService;

  it('fails readiness when the required database table is unavailable', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockRejectedValue(new Error('database down')),
    } as unknown as PrismaService;
    const service = new AppService(prisma, maintenance);

    await expect(service.getHealth()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
