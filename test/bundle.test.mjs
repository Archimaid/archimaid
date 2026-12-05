import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));

test('the Archimaid browser bundle includes its renderer without ELK', async () => {
  const { metafile } = await build({
    entryPoints: [fileURLToPath(new URL('../dist/index.js', import.meta.url))],
    absWorkingDir: root,
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    external: ['mermaid'],
    outdir: 'out',
    write: false,
    metafile: true,
  });
  const inputs = Object.keys(metafile.inputs);
  assert.ok(inputs.some((input) => /dist\/mermaid\/archimateRenderer\.js$/.test(input)));
  assert.deepEqual(
    inputs.filter((input) => /elkjs/.test(input)),
    [],
  );
});
