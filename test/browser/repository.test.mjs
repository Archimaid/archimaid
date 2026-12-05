import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const cli = fileURLToPath(new URL('../../dist/cli.js', import.meta.url));
const repository = fileURLToPath(new URL('../../examples/shared-model/', import.meta.url));

test('a multi-domain repository view compiles and renders through the existing CLI', () => {
  const directory = mkdtempSync(join(tmpdir(), 'archimaid-repository-render-'));
  try {
    const source = join(directory, 'technology.mmd');
    const output = join(directory, 'technology.svg');
    const compile = spawnSync(
      process.execPath,
      [cli, 'repository', 'compile', repository, 'views/technology-context.mmd', source],
      { encoding: 'utf8' },
    );
    assert.equal(compile.status, 0, compile.stderr);
    const validate = spawnSync(process.execPath, [cli, 'validate', source], { encoding: 'utf8' });
    assert.equal(validate.status, 0, validate.stderr);
    const render = spawnSync(process.execPath, [cli, 'render', source, output], { encoding: 'utf8' });
    assert.equal(render.status, 0, render.stderr);
    const svg = readFileSync(output, 'utf8');
    assert.match(svg, /data-archimate-element="hosting"/);
    assert.match(svg, /data-archimate-element="crm"/);
    assert.match(svg, /data-archimate-relationship="hosting_supports_crm"/);
    assert.match(svg, /aria-roledescription="archimate"/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a typed-property query view compiles and renders through the existing CLI', () => {
  const directory = mkdtempSync(join(tmpdir(), 'archimaid-query-render-'));
  try {
    const source = join(directory, 'customer.mmd');
    const output = join(directory, 'customer.svg');
    const compile = spawnSync(
      process.execPath,
      [cli, 'repository', 'compile', repository, 'views/customer-applications.mmd', source],
      { encoding: 'utf8' },
    );
    assert.equal(compile.status, 0, compile.stderr);
    assert.match(readFileSync(source, 'utf8'), /property crm critical true/);
    const render = spawnSync(process.execPath, [cli, 'render', source, output], { encoding: 'utf8' });
    assert.equal(render.status, 0, render.stderr);
    const svg = readFileSync(output, 'utf8');
    assert.match(svg, /data-archimate-element="crm"/);
    assert.match(svg, /data-archimate-element="sales"/);
    assert.match(svg, /data-archimate-relationship="crm_supports_sales"/);
    assert.doesNotMatch(svg, /data-archimate-element="hosting"/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
