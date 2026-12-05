import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { loadArchiMateRepository } from 'archimaid/repository';
import { parseArchiMate, resolveArchiMateView, validateArchiMateModel } from 'archimaid/language';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, 'repository', ...args], { encoding: 'utf8' });
const application = (domain) =>
  [
    'archimate-model-beta',
    'element applicationComponent crm "CRM"',
    'property crm domain "Customer"',
    'property crm cost 25000',
    'property crm active false',
    'element applicationComponent erp "ERP"',
    'property erp domain ' + JSON.stringify(domain),
    'property erp cost 500',
    'property erp active true',
  ].join('\n');
async function fixture(action) {
  const root = await mkdtemp(join(tmpdir(), 'archimaid-intelligence-'));
  try {
    await mkdir(join(root, 'model'));
    await mkdir(join(root, 'views'));
    await writeFile(
      join(root, 'archimaid.json'),
      JSON.stringify({
        version: 1,
        properties: {
          domain: { type: 'string', required: true, appliesTo: ['applicationComponent'] },
          cost: { type: 'number', appliesTo: ['applicationComponent'] },
          active: { type: 'boolean' },
        },
      }),
    );
    await writeFile(join(root, 'model', 'apps.mmd'), application('Finance'));
    await writeFile(join(root, 'model', 'business.mmd'), 'archimate-model-beta\nelement businessProcess sales "Sales"');
    await writeFile(
      join(root, 'model', 'technology.mmd'),
      'archimate-model-beta\nelement technologyService hosting "Hosting"\nrelationship serving hosts hosting -> crm\nrelationship serving supports crm -> sales\nproperty supports active true',
    );
    await writeFile(
      join(root, 'views', 'customer.mmd'),
      'archimate-view-beta\ninclude query "type = applicationComponent and property.domain = \'Customer\'"\ninclude sales',
    );
    await writeFile(join(root, 'views', 'hosting.mmd'), 'archimate-view-beta\ninclude hosting, crm');
    await action(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('dynamic views rebuild typed-property membership and the repository index after model changes', async () => {
  await fixture(async (root) => {
    const before = await loadArchiMateRepository(root);
    assert.deepEqual(before.diagnostics, []);
    assert.deepEqual(
      before.repository.views.get('views/customer.mmd').model.elements.map(({ id }) => id),
      ['crm', 'sales'],
    );
    assert.equal(before.repository.index.viewsByElement.has('erp'), false);
    await writeFile(join(root, 'model', 'apps.mmd'), application('Customer'));
    const after = await loadArchiMateRepository(root);
    assert.deepEqual(after.diagnostics, []);
    assert.deepEqual(
      after.repository.views.get('views/customer.mmd').model.elements.map(({ id }) => id),
      ['crm', 'erp', 'sales'],
    );
    assert.deepEqual(after.repository.index.viewsByElement.get('erp'), ['views/customer.mmd']);
    assert.equal(before.repository.index.viewsByElement.has('erp'), false);
    const span = after.repository.views.get('views/customer.mmd').sources.queries[0];
    assert.equal(span.file, 'views/customer.mmd');
    assert.equal(span.line, 2);
  });
});

test('repository CLI search/query return deterministic typed results and reject malformed queries', async () => {
  await fixture(async (root) => {
    const searched = run('search', root, '--text', 'CRM', '--layer', 'application', '--format', 'json');
    assert.equal(searched.status, 0, searched.stderr);
    assert.deepEqual(
      JSON.parse(searched.stdout).results.map(({ entity }) => entity.id),
      ['crm'],
    );
    const query = run(
      'query',
      root,
      'property.cost >= 10000 and property.active = false',
      '--kind',
      'element',
      '--format',
      'json',
    );
    assert.equal(query.status, 0, query.stderr);
    const hits = JSON.parse(query.stdout).results;
    assert.equal(hits[0].entity.properties.active, false);
    assert.equal(hits[0].entity.properties.cost, 25000);
    const relation = run('query', root, 'property.active = true', '--kind', 'relationship', '--format', 'json');
    assert.deepEqual(
      JSON.parse(relation.stdout).results.map(({ entity }) => entity.id),
      ['supports'],
    );
    for (const expression of ['owner = IT', 'id = crm; process.exit()', 'type =', 'property.cost > (']) {
      const invalid = run('query', root, expression, '--format', 'json');
      assert.equal(invalid.status, 1);
      assert.equal(JSON.parse(invalid.stdout).diagnostics.at(-1).code, 'INVALID_QUERY');
    }
  });
});

test('repository CLI dependencies and impact expose paths, controls and affected dynamic views', async () => {
  await fixture(async (root) => {
    const result = run(
      'dependencies',
      root,
      'hosting',
      '--direction',
      'outgoing',
      '--depth',
      '2',
      '--relationship-type',
      'serving',
      '--format',
      'json',
    );
    assert.equal(result.status, 0, result.stderr);
    const analysis = JSON.parse(result.stdout).results;
    assert.deepEqual(analysis.elementIds, ['crm', 'hosting', 'sales']);
    assert.deepEqual(analysis.paths.find(({ elementId }) => elementId === 'sales').relationshipIds, [
      'hosts',
      'supports',
    ]);
    const impact = run('impact', root, 'crm', '--format', 'json');
    assert.equal(impact.status, 0, impact.stderr);
    assert.deepEqual(JSON.parse(impact.stdout).results.viewIds, ['views/customer.mmd', 'views/hosting.mmd']);
    const zero = run('dependencies', root, 'crm', '--depth', '0', '--format', 'json');
    assert.deepEqual(JSON.parse(zero.stdout).results.elementIds, ['crm']);
    const invalid = run('impact', root, 'missing', '--format', 'json');
    assert.equal(invalid.status, 1);
    assert.equal(JSON.parse(invalid.stdout).diagnostics.at(-1).code, 'INVALID_ANALYSIS');
    for (const args of [
      ['search', root, '--depth', '1'],
      ['impact', root, 'crm', '--kind', 'element'],
      ['dependencies', root, 'crm', '--depth', '-1'],
      ['query', root, 'id = crm', '--layer', 'application'],
    ])
      assert.equal(run(...args).status, 2);
  });
});

test('dynamic query compilation retains property types and invalid views block every command', async () => {
  await fixture(async (root) => {
    const output = run('compile', root, 'views/customer.mmd', '-');
    assert.equal(output.status, 0, output.stderr);
    const compiled = parseArchiMate(output.stdout);
    assert.equal(compiled.elements[0].properties.active, false);
    assert.equal(compiled.elements[0].properties.cost, 25000);
    const artifact = join(root, 'compiled.mmd');
    await writeFile(artifact, 'unchanged');
    await writeFile(join(root, 'views', 'bad.mmd'), 'archimate-view-beta\ninclude query "unknown = value"');
    const failed = run('compile', root, 'views/customer.mmd', artifact, '--format', 'json');
    assert.equal(failed.status, 1);
    assert.equal(await readFile(artifact, 'utf8'), 'unchanged');
    const diagnostic = JSON.parse(failed.stdout).diagnostics.find(({ code }) => code === 'INVALID_QUERY');
    assert.match(diagnostic.file, /views[/\\]bad.mmd$/);
    assert.equal(diagnostic.line, 2);
    assert.equal(run('search', root, '--format', 'json').status, 1);
  });
});

test('query view syntax preserves keyword IDs and source spans after BOM/frontmatter/CRLF', () => {
  const { model } = validateArchiMateModel([
    {
      file: 'model.mmd',
      source: 'archimate-model-beta\nelement applicationComponent query "Query"\nproperty query active true',
    },
  ]);
  const source = '\uFEFF---\r\nname: query\r\n---\r\narchimate-view-beta\r\ninclude query "property.active = true"';
  const result = resolveArchiMateView(model, { file: 'dynamic.mmd', source, lineOffset: 5 });
  assert.deepEqual(result.diagnostics, []);
  const span = result.sources.queries[0];
  assert.equal(span.line, 10);
  assert.equal(source.slice(span.offset, span.endOffset), '"property.active = true"');
  assert.deepEqual(
    resolveArchiMateView(model, {
      file: 'curated.mmd',
      source: 'archimate-view-beta\ninclude query',
    }).model.elements.map(({ id }) => id),
    ['query'],
  );
});
