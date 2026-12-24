import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const adapterCli = resolve(
  root,
  'node_modules/@aws-amplifygen3/adapter-nodejs/dist/bundle/cli.mjs',
);

const result = spawnSync(
  process.execPath,
  [adapterCli, 'build', '--entrypoint', 'dist/main.js'],
  { cwd: root, stdio: 'inherit' },
);
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

// Prisma reads query_compiler_bg.wasm from disk at runtime; the static tracer
// does not follow that read, so copy the generated client runtime explicitly.
const prismaClientSrc = resolve(root, 'node_modules/.prisma/client');
const prismaClientDest = resolve(
  root,
  '.amplify/compute/default/app/node_modules/.prisma/client',
);
if (existsSync(prismaClientSrc)) {
  mkdirSync(prismaClientDest, { recursive: true });
  cpSync(prismaClientSrc, prismaClientDest, { recursive: true });
  console.log('Copied Prisma client runtime files into the compute bundle.');
}
