import { BadRequestException } from '@nestjs/common';
import { ResultSource, Role } from '@prisma/client';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import type { PrismaService } from '../prisma/prisma.service';
import type { SemaphoreService } from '../semaphore/semaphore.service';
import { InspectionsService } from './inspections.service';

describe('InspectionsService provenance', () => {
  const service = new InspectionsService(
    {} as PrismaService,
    {} as SemaphoreService,
  );
  const user: AuthenticatedUser = {
    sub: 'user-1',
    sid: 'session-1',
    email: 'supervisor@example.com',
    name: 'Supervisor',
    role: Role.SUPERVISOR,
    companyId: 'company-1',
  };

  it('rejects client-declared validated model provenance', async () => {
    await expect(
      service.create(
        {
          lotId: 'lot-1',
          photoId: 'photo-1',
          source: ResultSource.MODEL_VALIDATED,
          wssvDetected: false,
          wssvModelVersion: 'spoofed-version',
        },
        user,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects inconsistent metabisulfite ranges', async () => {
    await expect(
      service.create(
        {
          lotId: 'lot-1',
          photoId: 'photo-1',
          source: ResultSource.MANUAL,
          metabisulfiteEstimated: 20,
          metabisulfiteMin: 30,
          metabisulfiteMax: 10,
        },
        user,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
