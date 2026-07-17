import { PrismaClient, Role } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

const marketRules = [
  ['CHINA', 'China (GACC)', 100],
  ['EU', 'Union Europea', 150],
  ['USA', 'Estados Unidos (FDA)', 100],
  ['JAPAN', 'Japon', 100],
];

async function main() {
  for (const [market, name, maxMetabisulfitePpm] of marketRules) {
    await prisma.marketRule.upsert({
      where: { market },
      update: {},
      create: {
        market,
        name,
        maxMetabisulfitePpm,
        wssvRequired: true,
        wssvTolerance: 'ZERO_TOLERANCE',
      },
    });
  }

  if (process.env.SEED_ADMIN_EMAIL && process.env.SEED_ADMIN_PASSWORD) {
    await prisma.user.upsert({
      where: { email: process.env.SEED_ADMIN_EMAIL.toLowerCase() },
      update: {},
      create: {
        email: process.env.SEED_ADMIN_EMAIL.toLowerCase(),
        passwordHash: await hash(process.env.SEED_ADMIN_PASSWORD, 12),
        name: process.env.SEED_ADMIN_NAME ?? 'Pristino Admin',
        role: Role.ADMIN,
      },
    });
  }
}

main()
  .finally(async () => prisma.$disconnect());
