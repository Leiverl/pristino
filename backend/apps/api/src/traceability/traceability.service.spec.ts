import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import type { PrismaService } from '../prisma/prisma.service';
import type { CreateWorkerHealthRecordDto } from './dto/create-worker-health-record.dto';
import { TraceabilityService } from './traceability.service';

describe('TraceabilityService', () => {
  const user: AuthenticatedUser = {
    sub: 'supervisor-1',
    sid: 'session-1',
    email: 'supervisor@example.com',
    name: 'Supervisor',
    role: Role.SUPERVISOR,
    companyId: 'company-1',
  };

  it.each([
    { hasSymptoms: true, symptoms: '   ' },
    { hasHandWounds: true, handWoundsDesc: '   ' },
  ])(
    'rejects a blank description for declared health findings',
    async (changes) => {
      const prisma = prismaForHealthRecord();
      const service = new TraceabilityService(prisma);

      await expect(
        service.createHealthRecord(
          'lot-1',
          { ...validRecord(), ...changes },
          user,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    },
  );

  it.each([
    { hasSymptoms: true, symptoms: 'fever' },
    { hasHandWounds: true, handWoundsDesc: 'cut' },
  ])(
    'rejects fit-for-work when a health finding is declared',
    async (changes) => {
      const prisma = prismaForHealthRecord();
      const service = new TraceabilityService(prisma);

      await expect(
        service.createHealthRecord(
          'lot-1',
          {
            ...validRecord(),
            ...changes,
            isFitForWork: true,
          },
          user,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('trims identifiers and descriptions before persistence', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'record-1' });
    const updateMany = jest.fn().mockResolvedValue({ count: 0 });
    const prisma = prismaForHealthRecord(create, updateMany);
    const service = new TraceabilityService(prisma);

    await service.createHealthRecord(
      'lot-1',
      {
        ...validRecord(),
        workerId: ' worker-1 ',
        hasHandWounds: true,
        handWoundsDesc: ' small cut ',
        isFitForWork: false,
      },
      user,
    );

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'worker-1' },
    });
    const createCalls = create.mock.calls as unknown as Array<
      [{ data: Record<string, unknown> }]
    >;
    expect(createCalls[0]?.[0].data).toMatchObject({
      workerId: 'worker-1',
      handWoundsDesc: 'small cut',
    });
    expect(updateMany).toHaveBeenCalledTimes(1);
  });

  it('keeps lot access scoped to the request company', async () => {
    const prisma = prismaForHealthRecord();
    prisma.lot.findUnique.mockResolvedValue({
      id: 'lot-1',
      companyId: 'company-2',
    });
    const service = new TraceabilityService(prisma);

    await expect(
      service.createHealthRecord('lot-1', validRecord(), user),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('loads ordered laboratory evidence and analyses in the lot trace', async () => {
    const findUnique = jest.fn().mockResolvedValue({
      id: 'lot-1',
      companyId: 'company-1',
      inspections: [],
    });
    const service = new TraceabilityService({
      lot: { findUnique },
    } as unknown as PrismaService);

    await service.getLotTrace('lot-1', user);

    const traceCalls = findUnique.mock.calls as unknown as Array<
      [
        {
          where: { id: string };
          include: {
            inspections: {
              orderBy: { createdAt: string };
              include: {
                laboratoryEvidence: {
                  include: {
                    analyses: { orderBy: Array<Record<string, string>> };
                  };
                };
              };
            };
          };
        },
      ]
    >;
    expect(traceCalls[0]?.[0]).toMatchObject({
      where: { id: 'lot-1' },
      include: {
        inspections: {
          orderBy: { createdAt: 'desc' },
          include: {
            laboratoryEvidence: {
              include: {
                analyses: {
                  orderBy: [{ analyte: 'asc' }, { analyzedAt: 'asc' }],
                },
              },
            },
          },
        },
      },
    });
  });
});

function validRecord(): CreateWorkerHealthRecordDto {
  return {
    workerId: 'worker-1',
    hasSymptoms: false,
    hasHandWounds: false,
    isFitForWork: true,
  };
}

function prismaForHealthRecord(
  create = jest.fn().mockResolvedValue({ id: 'record-1' }),
  updateMany = jest.fn().mockResolvedValue({ count: 0 }),
) {
  const prisma = {
    lot: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'lot-1',
        companyId: 'company-1',
      }),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'worker-1',
        companyId: 'company-1',
      }),
    },
    $transaction: jest
      .fn()
      .mockImplementation(
        (callback: (transaction: Record<string, unknown>) => unknown) =>
          Promise.resolve(
            callback({
              workerHealthRecord: { create },
              report: { updateMany },
            }),
          ),
      ),
  };

  return prisma as unknown as PrismaService & {
    lot: { findUnique: jest.Mock };
    user: { findUnique: jest.Mock };
  };
}
