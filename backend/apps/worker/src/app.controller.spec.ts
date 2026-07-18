import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { MaintenanceService } from './maintenance.service';
import { PrismaService } from './prisma.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: PrismaService,
          useValue: { $queryRaw: jest.fn().mockResolvedValue([{ count: 0 }]) },
        },
        {
          provide: MaintenanceService,
          useValue: {
            getStatus: jest.fn().mockReturnValue({
              lastStartedAt: new Date('2026-07-18T10:00:00.000Z'),
              lastSucceededAt: new Date('2026-07-18T10:00:01.000Z'),
              lastDeletedCount: 0,
              lastError: null,
            }),
          },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return the setup overview', () => {
      expect(appController.getOverview()).toEqual({
        service: 'pristino-worker',
        phase: 'maintenance',
        status: 'running',
      });
    });

    it('reports database-backed health', async () => {
      await expect(appController.getHealth()).resolves.toMatchObject({
        service: 'pristino-worker',
        status: 'healthy',
        database: 'connected',
      });
    });
  });
});
