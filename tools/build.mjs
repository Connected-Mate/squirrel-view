// Isolate module resolution from parent workspaces and OS-managed Documents folders.
import { cp, mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), 'squirrel-view-'));
const cwd = process.cwd();
try {
  await cp(join(root, 'game'), join(scratch, 'game'), { recursive: true });
  process.chdir(scratch);
  const { build } = await import('esbuild');
  const { outputFiles } = await build({
    entryPoints: ['game/main.js'],
    nodePaths: [await realpath(join(root, 'node_modules'))],
    format: 'esm',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    bundle: true,
    write: false,
  });
  await mkdir(join(root, 'docs'), { recursive: true });
  await writeFile(join(root, 'docs/game.js'), outputFiles[0].contents);
  console.log('docs/game.js (' + Math.round(outputFiles[0].contents.length / 1024) + ' KiB)');
} finally {
  process.chdir(cwd);
  await rm(scratch, { recursive: true });
}
