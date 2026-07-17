import type { Role } from '@prisma/client';
import type { Request } from 'express';

export type AuthenticatedUser = {
  sub: string;
  sid: string;
  email: string;
  role: Role;
  companyId: string | null;
  name: string;
};

export type AuthenticatedRequest = Request & {
  user?: AuthenticatedUser;
};
