import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './prisma/prisma.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: PrismaService,
          useValue: {
            $queryRaw: jest.fn().mockResolvedValue([{ count: 0 }]),
          },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return the setup overview', () => {
      expect(appController.getOverview()).toEqual({
        service: 'pristino-api',
        phase: 'core-platform',
        status: 'ok',
      });
    });

    it('reports database-backed health', async () => {
      await expect(appController.getHealth()).resolves.toEqual(
        expect.objectContaining({
          service: 'pristino-api',
          status: 'healthy',
          database: 'connected',
          startedAt: expect.any(String),
        }),
      );
    });
  });
});
