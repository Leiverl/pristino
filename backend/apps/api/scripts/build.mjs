import { copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
const localSchema = resolve(root, 'schema.prisma');

// Copy the shared Prisma schema next to the API package so the generator
// resolves @prisma/client from this package's node_modules (self-contained
// Amplify build) instead of trying to auto-install around the monorepo root.
copyFileSync(resolve(root, '../../libs/prisma/schema.prisma'), localSchema);

let result = spawnSync(
  process.execPath,
  ['node_modules/prisma/build/index.js', 'generate', '--schema', localSchema],
  { cwd: root, stdio: 'inherit' },
);
rmSync(localSchema, { force: true });
if (result.status !== 0) process.exit(result.status ?? 1);

result = spawnSync(
  process.execPath,
  ['node_modules/@nestjs/cli/bin/nest.js', 'build'],
  { cwd: root, stdio: 'inherit' },
);
process.exit(result.status ?? 0);
