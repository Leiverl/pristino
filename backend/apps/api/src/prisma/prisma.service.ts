import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createDatabaseConnector } from '@aws-amplifygen3/db-js';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

/**
 * On Amplify Gen 3 the database connection comes from @aws-amplifygen3/db-js,
 * which mints short-lived AWS Sign-In tokens through the branch Postgres relay.
 * Local development keeps using DATABASE_URL directly.
 */
export async function createPrismaService(): Promise<PrismaService> {
  const usesAmplifyBackend = Boolean(process.env.AMPLIFY_BACKEND_BRANCH_ARN);
  const poolConfig = usesAmplifyBackend
    ? await createDatabaseConnector().pgConfig()
    : { connectionString: process.env.DATABASE_URL };

  const client = new PrismaClient({
    adapter: new PrismaPg(poolConfig),
  });

  await client.$connect();
  return client as unknown as PrismaService;
}
