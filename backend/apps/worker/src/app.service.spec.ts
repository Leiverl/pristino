import { ServiceUnavailableException } from '@nestjs/common';
import type { MaintenanceService } from './maintenance.service';
import type { PrismaService } from './prisma.service';
import { AppService } from './app.service';

describe('AppService health', () => {
  it('fails readiness when the required database table is unavailable', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockRejectedValue(new Error('database down')),
    } as unknown as PrismaService;
    const service = new AppService(prisma, maintenanceStatus(successStatus()));

    await expect(service.getHealth()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('fails readiness before maintenance has ever succeeded', async () => {
    const service = new AppService(
      connectedPrisma(),
      maintenanceStatus({
        ...successStatus(),
        lastSucceededAt: null,
      }),
    );

    const health = service.getHealth();
    await expect(health).rejects.toBeInstanceOf(ServiceUnavailableException);
    await health.catch((error: unknown) => {
      expect(
        (error as ServiceUnavailableException).getResponse(),
      ).toMatchObject({
        status: 'degraded',
        database: 'connected',
      });
    });
  });

  it('fails readiness after a periodic maintenance failure', async () => {
    const service = new AppService(
      connectedPrisma(),
      maintenanceStatus({
        ...successStatus(),
        lastError: 'database down',
      }),
    );

    await expect(service.getHealth()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('reports healthy only after successful maintenance', async () => {
    const service = new AppService(
      connectedPrisma(),
      maintenanceStatus(successStatus()),
    );

    await expect(service.getHealth()).resolves.toMatchObject({
      status: 'healthy',
      database: 'connected',
    });
  });
});

function connectedPrisma() {
  return {
    $queryRaw: jest.fn().mockResolvedValue([{ count: 0 }]),
  } as unknown as PrismaService;
}

function maintenanceStatus(
  status: ReturnType<MaintenanceService['getStatus']>,
) {
  return {
    getStatus: jest.fn().mockReturnValue(status),
  } as unknown as MaintenanceService;
}

function successStatus(): ReturnType<MaintenanceService['getStatus']> {
  return {
    lastStartedAt: new Date('2026-07-18T10:00:00.000Z'),
    lastSucceededAt: new Date('2026-07-18T10:00:01.000Z'),
    lastDeletedCount: 0,
    lastError: null,
  };
}
