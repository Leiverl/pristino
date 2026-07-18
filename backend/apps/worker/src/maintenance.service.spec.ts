import { MaintenanceService } from './maintenance.service';
import type { PrismaService } from './prisma.service';

describe('MaintenanceService', () => {
  it('records a successful cleanup, including zero deletions', async () => {
    const prisma = {
      authSession: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
    } as unknown as PrismaService;
    const service = new MaintenanceService(prisma);

    await service.cleanupSessions();

    expect(service.getStatus()).toMatchObject({
      lastDeletedCount: 0,
      lastError: null,
    });
    expect(service.getStatus().lastSucceededAt).toBeInstanceOf(Date);
  });

  it('records and rethrows cleanup failures', async () => {
    const prisma = {
      authSession: {
        deleteMany: jest.fn().mockRejectedValue(new Error('database down')),
      },
    } as unknown as PrismaService;
    const service = new MaintenanceService(prisma);

    await expect(service.cleanupSessions()).rejects.toThrow('database down');
    expect(service.getStatus().lastError).toBe('database down');
  });

  it('fails startup when initial cleanup fails', async () => {
    const prisma = {
      authSession: {
        deleteMany: jest.fn().mockRejectedValue(new Error('database down')),
      },
    } as unknown as PrismaService;
    const service = new MaintenanceService(prisma);

    await expect(service.onApplicationBootstrap()).rejects.toThrow(
      'database down',
    );
    expect(service.getStatus()).toMatchObject({
      lastSucceededAt: null,
      lastError: 'database down',
    });
  });
});
