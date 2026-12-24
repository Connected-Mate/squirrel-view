// Resolve the browser's ES modules through Node. This also keeps esbuild
// from traversing parent workspaces in OS-managed Documents folders.
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';

const modules = {
  name: 'browser-modules',
  setup(builder) {
    builder.onResolve({ filter: /.*/ }, ({ path, importer }) => ({
      path: path.startsWith('.')
        ? new URL(path, importer || import.meta.url).href
        : import.meta.resolve(path),
      namespace: 'module',
    }));
    builder.onLoad({ filter: /.*/, namespace: 'module' }, async ({ path }) => ({
      contents: await readFile(new URL(path), 'utf8'),
      loader: 'js',
    }));
  },
};

const { outputFiles } = await build({
  absWorkingDir: tmpdir(),
  entryPoints: ['../game/main.js'],
  plugins: [modules],
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  bundle: true,
  write: false,
});
const output = outputFiles[0].contents;
await writeFile(new URL('../docs/game.js', import.meta.url), output);
console.log('docs/game.js (' + Math.round(output.length / 1024) + ' KiB)');
