import { PrismaClient } from '@prisma/client';
import { config as loadEnvironment } from 'dotenv';
import { randomBytes } from 'crypto';
import { spawnSync } from 'child_process';

loadEnvironment({ path: 'backend/libs/prisma/.env' });

if (!process.env.DATABASE_URL || !process.env.DIRECT_URL) {
  throw new Error('DATABASE_URL and DIRECT_URL are required.');
}

const schema = `pristino_migration_smoke_${randomBytes(6).toString('hex')}`;
const databaseUrl = withSchema(process.env.DATABASE_URL, schema);
const directUrl = withSchema(process.env.DIRECT_URL, schema);
const command = process.execPath;
const prismaCli = 'node_modules/prisma/build/index.js';
const environment = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  DIRECT_URL: directUrl,
};
let failure;

try {
  run([
    'migrate',
    'deploy',
    '--schema',
    'backend/libs/prisma/schema.prisma',
  ]);
  run([
    'migrate',
    'diff',
    '--from-schema-datasource',
    'backend/libs/prisma/schema.prisma',
    '--to-schema-datamodel',
    'backend/libs/prisma/schema.prisma',
    '--exit-code',
  ]);
  console.log(JSON.stringify({ ok: true, migrationsFromEmpty: true }));
} catch (error) {
  failure = error;
} finally {
  const prisma = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_URL } },
  });
  try {
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  } finally {
    await prisma.$disconnect();
  }
  if (failure) throw failure;
}

function run(args) {
  const commandArgs = [prismaCli, ...args];
  const result = spawnSync(command, commandArgs, {
    cwd: process.cwd(),
    env: environment,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(
      `Command failed (${result.status}): ${command} ${commandArgs.join(' ')}`,
    );
  }
}

function withSchema(value, targetSchema) {
  const url = new URL(value);
  url.searchParams.set('schema', targetSchema);
  return url.toString();
}
