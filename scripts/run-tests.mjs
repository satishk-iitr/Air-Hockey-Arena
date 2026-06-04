import { mkdir, readdir, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { build } from 'esbuild';
import { run } from 'node:test';
import { spec } from 'node:test/reporters';

const testBuildDirectory = '.test-build';
const entryPoints = [
  'src/physics/arenas.test.ts',
  'src/physics/cornerPhysics.test.ts',
  'src/ai/opponent.test.ts',
  'src/game/matchSystem.test.ts',
  'src/game/deadlock.test.ts',
];

await rm(testBuildDirectory, { recursive: true, force: true });
await mkdir(testBuildDirectory, { recursive: true });

await Promise.all(
  entryPoints.map((entryPoint) =>
    build({
      entryPoints: [resolve(entryPoint)],
      absWorkingDir: resolve('.'),
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: join(testBuildDirectory, entryPoint.replace(/\.ts$/, '.js')),
      external: ['node:*'],
    }),
  ),
);

const testFiles = await collectTestFiles(testBuildDirectory);
const stream = run({
  files: testFiles,
});
let passed = true;

stream.on('test:fail', () => {
  passed = false;
});

stream.compose(spec).pipe(process.stdout);

await new Promise((resolve) => {
  stream.on('end', resolve);
});

await rm(testBuildDirectory, { recursive: true, force: true });

process.exitCode = passed ? 0 : 1;

async function collectTestFiles(directory) {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  });

  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.test.js'))
    .map((entry) => resolve(join(entry.parentPath, entry.name)));
}
