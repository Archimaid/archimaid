import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { loadArchiMateRepository } from 'archimaid/repository';
import { parseArchiMate, serializeArchiMate, validateArchiMate } from 'archimaid/language';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, 'repository', ...args], { encoding: 'utf8' });

async function fixture(action) {
  const directory = await mkdtemp(join(tmpdir(), 'archimaid repo-'));
  try {
    await mkdir(join(directory, 'model', 'nested'), { recursive: true });
    await mkdir(join(directory, 'views'));
    await writeFile(join(directory, 'archimaid.json'), JSON.stringify({ version: 1 }));
    await writeFile(
      join(directory, 'model', 'z-apps.mmd'),
      'archimate-model-beta\nelement applicationComponent crm "CRM"\ndescription crm "Customer records"',
    );
    await writeFile(
      join(directory, 'model', 'a-business.mmd'),
      'archimate-model-beta\nelement businessProcess sales "Sales"',
    );
    await writeFile(
      join(directory, 'model', 'nested', 'relationships.mermaid'),
      'archimate-model-beta\nrelationship serving supports crm -> sales',
    );
    await writeFile(
      join(directory, 'views', 'sales.mmd'),
      'archimate-view-beta\ntitle: Sales landscape\ninclude crm, sales',
    );
    await writeFile(
      join(directory, 'views', 'context.mmd'),
      'archimate-view-beta\ninclude sales, crm\nnote review "Confirm ownership" on crm',
    );
    await action(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

test('versioned repositories load default folders deterministically and resolve every view', async () => {
  await fixture(async (directory) => {
    await writeFile(join(directory, 'model', '.ignored.mmd'), 'not a model');
    await writeFile(join(directory, 'model', 'README.md'), 'not a model');
    const result = await loadArchiMateRepository(directory);
    assert.deepEqual(result.diagnostics, []);
    assert.equal(result.repository.root, await realpath(directory));
    assert.equal(result.root, result.repository.root);
    assert.deepEqual(
      result.repository.model.elements.map(({ id }) => id),
      ['sales', 'crm'],
    );
    assert.deepEqual([...result.repository.views.keys()], ['views/context.mmd', 'views/sales.mmd']);
    assert.equal(result.repository.views.get('views/sales.mmd').model.relationships[0].id, 'supports');
    assert.equal(result.repository.sources.elements.get('crm').file, 'model/z-apps.mmd');
    assert.deepEqual((await loadArchiMateRepository(join(directory, 'archimaid.json'))).diagnostics, []);
  });
});

test('manifest paths are relative to the manifest and overlapping entries are deduplicated', async () => {
  await fixture(async (directory) => {
    await writeFile(
      join(directory, 'archimaid.json'),
      JSON.stringify({
        version: 1,
        model: ['model/z-apps.mmd', 'model', './model', 'model/nested'],
        views: ['views/sales.mmd', 'views'],
      }),
    );
    const result = await loadArchiMateRepository(directory);
    assert.deepEqual(result.diagnostics, []);
    assert.equal(result.files.length, 5);
    const external = spawnSync(process.execPath, [cli, 'repository', 'validate', directory, '--format', 'json'], {
      cwd: tmpdir(),
      encoding: 'utf8',
    });
    assert.equal(external.status, 0, external.stderr);
    assert.equal(JSON.parse(external.stdout).files.length, 5);
  });
});

test('invalid manifest shapes, versions, fields and source paths have structured diagnostics', async () => {
  await fixture(async (directory) => {
    for (const value of [
      null,
      [],
      {},
      { version: 2 },
      { version: 1, typo: [] },
      { version: 1, model: 'model' },
      { version: 1, model: [false] },
      { version: 1, views: ['../outside'] },
      { version: 1, model: ['/absolute'] },
      { version: 1, model: ['model/**/*.mmd'] },
    ]) {
      await writeFile(join(directory, 'archimaid.json'), JSON.stringify(value));
      const result = await loadArchiMateRepository(directory);
      assert.equal(result.repository, undefined, JSON.stringify(value));
      assert.ok(result.diagnostics.every(({ code }) => code === 'INVALID_MANIFEST'));
      assert.equal(result.diagnostics[0].line, 1);
    }
    await writeFile(join(directory, 'archimaid.json'), '{ broken');
    assert.equal((await loadArchiMateRepository(directory)).diagnostics[0].code, 'INVALID_MANIFEST');
    await writeFile(join(directory, 'archimaid.json'), '\uFEFF{"version":1}');
    assert.deepEqual((await loadArchiMateRepository(directory)).diagnostics, []);
  });
});

test('missing manifests, unreadable selections, empty model selections and role conflicts fail clearly', async () => {
  await fixture(async (directory) => {
    await writeFile(
      join(directory, 'archimaid.json'),
      JSON.stringify({ version: 1, model: ['missing.mmd'], views: [] }),
    );
    const missing = await loadArchiMateRepository(directory);
    assert.equal(missing.diagnostics[0].code, 'REPOSITORY_IO_ERROR');
    assert.equal(missing.diagnostics[0].file, 'missing.mmd');
    await writeFile(join(directory, 'archimaid.json'), JSON.stringify({ version: 1, model: [], views: [] }));
    assert.equal((await loadArchiMateRepository(directory)).diagnostics[0].code, 'NO_MODEL_SOURCES');
    await writeFile(
      join(directory, 'archimaid.json'),
      JSON.stringify({ version: 1, model: ['model'], views: ['model'] }),
    );
    assert.ok(
      (await loadArchiMateRepository(directory)).diagnostics.every(({ code }) => code === 'SOURCE_ROLE_CONFLICT'),
    );
    await rm(join(directory, 'archimaid.json'));
    const json = run('validate', directory, '--format', 'json');
    assert.equal(json.status, 1);
    assert.equal(JSON.parse(json.stdout).diagnostics[0].code, 'REPOSITORY_IO_ERROR');
    assert.equal(json.stderr, '');
  });
});

test('repository symlink handling avoids loops and rejects explicit or escaping source paths', async () => {
  await fixture(async (directory) => {
    await symlink('..', join(directory, 'model', 'loop'));
    assert.deepEqual((await loadArchiMateRepository(directory)).diagnostics, []);
    await symlink('model/z-apps.mmd', join(directory, 'alias.mmd'));
    await writeFile(join(directory, 'archimaid.json'), JSON.stringify({ version: 1, model: ['alias.mmd'], views: [] }));
    assert.equal((await loadArchiMateRepository(directory)).diagnostics[0].code, 'REPOSITORY_IO_ERROR');
    const outside = await mkdtemp(join(tmpdir(), 'archimaid-outside-'));
    try {
      await writeFile(join(outside, 'external.mmd'), 'archimate-model-beta');
      await symlink(outside, join(directory, 'external'));
      await writeFile(
        join(directory, 'archimaid.json'),
        JSON.stringify({ version: 1, model: ['external/external.mmd'], views: [] }),
      );
      assert.match((await loadArchiMateRepository(directory)).diagnostics[0].message, /outside the repository/);
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });
});

test('cross-file model errors keep their origins and views wait for valid model resolution', async () => {
  await fixture(async (directory) => {
    await writeFile(
      join(directory, 'model', 'b-duplicate.mmd'),
      'archimate-model-beta\nelement applicationComponent crm "Duplicate"',
    );
    const result = await loadArchiMateRepository(directory);
    assert.equal(result.repository, undefined);
    const duplicate = result.diagnostics.find(({ code }) => code === 'DUPLICATE_ID');
    assert.equal(duplicate.file, 'model/z-apps.mmd');
    assert.equal(duplicate.related[0].file, 'model/b-duplicate.mmd');
    assert.ok(result.files.every(({ kind }) => kind === 'model'));
    const text = run('validate', directory);
    assert.equal(text.status, 1);
    assert.match(text.stderr, /Related: .*b-duplicate.mmd:2:/);
    const github = run('validate', directory, '--format', 'github');
    assert.match(github.stdout, /title=DUPLICATE_ID/);
    assert.match(github.stdout, /Related: .*b-duplicate.mmd:2:/);
  });
});

test('all views are validated and invalid view diagnostics keep original file ranges', async () => {
  await fixture(async (directory) => {
    await writeFile(
      join(directory, 'views', 'bad,view.mmd'),
      '\uFEFF---\r\nname: bad\r\n---\r\narchimate-view-beta\r\ninclude missing',
    );
    const result = await loadArchiMateRepository(directory);
    assert.equal(result.repository, undefined);
    assert.equal(result.files.filter(({ kind }) => kind === 'view').length, 3);
    assert.equal(result.diagnostics[0].file, 'views/bad,view.mmd');
    assert.equal(result.diagnostics[0].line, 5);
    const github = run('validate', directory, '--format', 'github');
    assert.equal(github.status, 1);
    assert.match(github.stdout, /bad%2Cview.mmd,line=5,col=9/);
    const json = JSON.parse(run('validate', directory, '--format', 'json').stdout);
    assert.match(json.diagnostics[0].file, /bad,view.mmd$/);
  });
});

test('serialization round-trips every validated diagram field and protects literal text', () => {
  const model = parseArchiMate(
    [
      'archimate-beta',
      'layout custom',
      'title: "A %% title"',
      'accTitle: "Accessible"',
      'accDescr: "Line one\\nLine two"',
      'element applicationComponent suite "Suite 📦"',
      'element applicationFunction manage "Manage \\"orders\\""',
      'element dataObject data "Data"',
      'description data ""',
      'click suite href "https://example.com" "" _blank',
      'relationship composition contains suite -> manage label "Contains"',
      'relationship access reads manage -> data access readWrite label "Read %% write"',
      'relationship association refers data -> suite directed',
      'note n "Review\\nNext line" on suite',
      'nest manage in suite via contains',
      'positions {',
      'suite at 0 0 size 20x10',
      'manage at 1 1',
      'data at 30 0',
      'reads from R to L',
      '}',
    ].join('\n'),
  );
  const frozen = freeze(model);
  const compiled = serializeArchiMate(frozen);
  assert.match(compiled, /\\u0025\\u0025/);
  assert.deepEqual(validateArchiMate(compiled).model, frozen);
  assert.equal(serializeArchiMate(frozen), compiled);
  for (const source of [
    'archimate-beta',
    'archimate-beta\nlayout auto',
    'archimate-beta\nlayout framework',
    'archimate-beta\nlayout custom',
  ]) {
    const original = parseArchiMate(source);
    assert.deepEqual(parseArchiMate(serializeArchiMate(original)), original);
  }
  assert.throws(
    () => serializeArchiMate({ ...model, positions: [{ id: 'suite', x: 0, y: 0, width: 5 }] }),
    /both width and height/,
  );
});

test('repository compilation is deterministic, round-trips, and leaves source files unchanged', async () => {
  await fixture(async (directory) => {
    const modelFile = join(directory, 'model', 'z-apps.mmd');
    const before = await readFile(modelFile, 'utf8');
    const output = join(directory, 'sales.mmd');
    const first = run('compile', directory, 'views/sales.mmd', output);
    assert.equal(first.status, 0, first.stderr);
    assert.equal(first.stdout.trim(), output);
    const compiled = await readFile(output, 'utf8');
    const second = run('compile', directory, './views/sales.mmd', output, '--format', 'json');
    assert.equal(second.status, 0, second.stderr);
    assert.equal(JSON.parse(second.stdout).output, output);
    assert.equal(await readFile(output, 'utf8'), compiled);
    const loaded = await loadArchiMateRepository(directory);
    assert.deepEqual(parseArchiMate(compiled), loaded.repository.views.get('views/sales.mmd').model);
    assert.equal(await readFile(modelFile, 'utf8'), before);
    assert.ok((await readdir(directory)).every((name) => !name.includes('.archimaid-')));
  });
});

test('compile-to-stdout emits only source and sends warning reports to stderr in every format', async () => {
  await fixture(async (directory) => {
    await writeFile(join(directory, 'views', 'sales.mmd'), 'archimate-view-beta\nlayout custom\ninclude crm, sales');
    for (const format of ['text', 'json', 'github']) {
      const result = run('compile', directory, 'views/sales.mmd', '-', '--format', format);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /^archimate-beta\n/);
      assert.equal(
        validateArchiMate(result.stdout).diagnostics.filter(({ severity }) => severity === 'error').length,
        0,
      );
      assert.match(result.stderr, /MISSING_POSITION|positions block/);
      if (format === 'json')
        assert.ok(JSON.parse(result.stderr).diagnostics.some(({ severity }) => severity === 'warning'));
    }
  });
});

test('failed compilation preserves existing output and never writes an artifact from a broken repository', async () => {
  await fixture(async (directory) => {
    const output = join(directory, 'compiled.mmd');
    await writeFile(output, 'previous artifact');
    await writeFile(join(directory, 'views', 'broken.mmd'), 'archimate-view-beta\ninclude missing');
    assert.equal(run('compile', directory, 'views/sales.mmd', output).status, 1);
    assert.equal(await readFile(output, 'utf8'), 'previous artifact');
    const absent = join(directory, 'new.mmd');
    assert.equal(run('compile', directory, 'views/sales.mmd', absent).status, 1);
    await assert.rejects(readFile(absent), { code: 'ENOENT' });
    await rm(join(directory, 'views', 'broken.mmd'));
    const blocked = join(directory, 'destination');
    await mkdir(blocked);
    const io = run('compile', directory, 'views/sales.mmd', blocked, '--format', 'json');
    assert.equal(io.status, 1);
    assert.equal(JSON.parse(io.stdout).diagnostics.at(-1).code, 'REPOSITORY_IO_ERROR');
    assert.ok((await readdir(directory)).every((name) => !name.includes('.archimaid-')));
  });
});

test('compilation cannot overwrite source inputs or the manifest, including through a symlink', async () => {
  await fixture(async (directory) => {
    const sourceFile = join(directory, 'views', 'sales.mmd');
    const original = await readFile(sourceFile, 'utf8');
    await symlink(sourceFile, join(directory, 'output-link.mmd'));
    for (const target of [sourceFile, join(directory, 'archimaid.json'), join(directory, 'output-link.mmd')]) {
      assert.equal(run('compile', directory, 'views/sales.mmd', target).status, 1);
    }
    assert.equal(await readFile(sourceFile, 'utf8'), original);
    assert.equal(JSON.parse(await readFile(join(directory, 'archimaid.json'), 'utf8')).version, 1);
  });
});

test('repository CLI validates usage and resolves missing-view diagnostics against the repository', async () => {
  await fixture(async (directory) => {
    for (const args of [
      [],
      ['validate'],
      ['compile', directory],
      ['validate', directory, 'extra'],
      ['validate', directory, '--theme', 'dark'],
      ['validate', directory, '--format', 'invalid'],
    ]) {
      assert.equal(run(...args).status, 2);
    }
    const result = spawnSync(
      process.execPath,
      [cli, 'repository', 'compile', directory, 'views/missing.mmd', '-', '--format', 'json'],
      { cwd: tmpdir(), encoding: 'utf8' },
    );
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    const diagnostic = JSON.parse(result.stderr).diagnostics.at(-1);
    assert.equal(diagnostic.code, 'UNKNOWN_VIEW');
    assert.equal(diagnostic.file, join(basename(directory), 'views', 'missing.mmd'));
  });
});

test('repository commands report paths relative to the working directory in every format', async () => {
  await fixture(async (directory) => {
    await writeFile(
      join(directory, 'model', 'duplicate.mmd'),
      'archimate-model-beta\nelement applicationComponent crm "CRM"',
    );
    const inRepository = (...args) =>
      spawnSync(process.execPath, [cli, 'repository', ...args], { cwd: directory, encoding: 'utf8' });
    const duplicate =
      join('model', 'z-apps.mmd') +
      ':2:30: ID "crm" is already declared. Related: ' +
      join('model', 'duplicate.mmd') +
      ':2:30.';

    const text = inRepository('validate', '.');
    assert.equal(text.status, 1);
    assert.equal(text.stderr, duplicate + '\n');
    assert.ok(
      text.stdout.split('\n').includes(join('model', 'duplicate.mmd') + ': model syntax and structure checks passed'),
    );

    const github = inRepository('validate', '.', '--format', 'github');
    assert.equal(github.status, 1);
    assert.ok(github.stdout.startsWith('::error file=' + join('model', 'z-apps.mmd') + ',line=2,col=30,'));
    assert.ok(!github.stdout.includes(await realpath(directory)));

    const json = JSON.parse(inRepository('validate', '.', '--format', 'json').stdout);
    assert.deepEqual(
      json.files.map(({ file }) => file),
      ['a-business.mmd', 'duplicate.mmd', 'nested/relationships.mermaid', 'z-apps.mmd'].map((file) =>
        join('model', ...file.split('/')),
      ),
    );
    assert.equal(json.diagnostics[0].file, join('model', 'z-apps.mmd'));
    assert.equal(json.diagnostics[0].related[0].file, join('model', 'duplicate.mmd'));

    const fromParent = spawnSync(
      process.execPath,
      [cli, 'repository', 'search', basename(directory), '--format', 'json'],
      {
        cwd: join(directory, '..'),
        encoding: 'utf8',
      },
    );
    assert.equal(fromParent.status, 1);
    assert.equal(JSON.parse(fromParent.stdout).diagnostics[0].file, join(basename(directory), 'model', 'z-apps.mmd'));
  });
});

test('the documented multi-domain repository has four reusable views and validates from its manifest', async () => {
  const directory = fileURLToPath(new URL('../examples/shared-model/', import.meta.url));
  const result = await loadArchiMateRepository(directory);
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.repository.model.elements.length, 3);
  assert.equal(result.repository.model.relationships.length, 2);
  assert.equal(result.repository.views.size, 4);
  const validation = run('validate', directory, '--format', 'json');
  assert.equal(validation.status, 0, validation.stderr);
  assert.equal(JSON.parse(validation.stdout).diagnostics.length, 0);
});
