import { PrismaClient, Role } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

const marketRules = [
  {
    market: 'CHINA',
    name: 'China (GACC)',
    maxMetabisulfitePpm: 100,
    regulatoryVersion: 'GB 2760-2024, categories 09.01 and 09.02',
    sourceUrl:
      'https://www.nhc.gov.cn/sps/c100088/202403/bda120e678df4a49a8beb90852559d7c.shtml',
    effectiveAt: new Date('2025-02-08T00:00:00.000Z'),
    notes:
      '100 mg/kg as SO2 for applicable seawater shrimp categories. WSSV is an internal Pristino biosecurity gate.',
  },
  {
    market: 'EU',
    name: 'Union Europea',
    maxMetabisulfitePpm: 150,
    regulatoryVersion:
      'Regulation (EC) No 1333/2008, Annex II, category 09.1.2, consolidated 2024-12-16',
    sourceUrl:
      'https://eur-lex.europa.eu/eli/reg/2008/1333/2024-12-16/spa',
    effectiveAt: new Date('2024-12-16T00:00:00.000Z'),
    notes:
      'Conservative 150 mg/kg SO2 gate until shrimp count per kg is modeled. WSSV is an internal Pristino biosecurity gate.',
  },
  {
    market: 'USA',
    name: 'Estados Unidos (FDA)',
    maxMetabisulfitePpm: 10,
    regulatoryVersion:
      'FDA Fish and Fishery Products Hazards and Controls Guidance, June 2022, Chapter 19',
    sourceUrl:
      'https://www.fda.gov/food/seafood-guidance-documents-regulatory-information/fish-and-fishery-products-hazards-and-controls',
    effectiveAt: new Date('2022-06-01T00:00:00.000Z'),
    notes:
      'Conservative below-10-ppm gate for undeclared sulfites, not a universal maximum for correctly labeled shrimp. WSSV is an internal Pristino biosecurity gate.',
  },
  {
    market: 'JAPAN',
    name: 'Japon',
    maxMetabisulfitePpm: 100,
    regulatoryVersion:
      'MHLW Notification No. 370 use standard for shrimp, current JSSFA framework',
    sourceUrl:
      'https://www.mhlw.go.jp/web/t_doc?dataId=00ta5579&dataType=1&pageNo=1',
    effectiveAt: new Date('1973-05-24T00:00:00.000Z'),
    notes:
      'Residual sulfur dioxide below 0.10 g/kg in the peeled portion. WSSV is an internal Pristino biosecurity gate.',
  },
];

async function main() {
  for (const rule of marketRules) {
    await prisma.marketRule.upsert({
      where: { market: rule.market },
      update: {},
      create: {
        ...rule,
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

main().finally(async () => prisma.$disconnect());
