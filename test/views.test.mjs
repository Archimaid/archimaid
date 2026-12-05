import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { parseArchiMate, resolveArchiMateView, validateArchiMate, validateArchiMateModel } from '../dist/language.js';

const source = [
  'archimate-model-beta',
  'element applicationComponent suite "Suite"',
  'element applicationComponent crm "CRM"',
  'description crm "Customer records"',
  'click crm href "https://example.com/crm"',
  'element applicationComponent erp "ERP"',
  'element businessProcess sales "Sales"',
  'element applicationComponent hidden "Hidden"',
  'relationship composition contains_crm suite -> crm',
  'relationship composition contains_erp suite -> erp',
  'relationship serving crm_sales crm -> sales',
  'relationship serving erp_sales erp -> sales',
  'relationship flow crm_erp crm -> erp',
  'relationship association hidden_crm hidden -> crm',
].join('\n');
const canonical = validateArchiMateModel([{ file: 'model.mmd', source }]);
assert.deepEqual(canonical.diagnostics, []);
const shared = canonical.model;
const view = (lines, model = shared) =>
  resolveArchiMateView(model, { file: 'view.mmd', source: ['archimate-view-beta', ...lines].join('\n') });
const errors = (result) => result.diagnostics.filter(({ severity }) => severity === 'error');

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

test('curated views select canonical elements in include order and relationships between selected endpoints', () => {
  const result = view(['title: Sales landscape', 'include sales, crm, erp', 'include crm', 'direction LR']);
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.model.title, 'Sales landscape');
  assert.equal(result.model.direction, 'LR');
  assert.deepEqual(
    result.model.elements.map(({ id }) => id),
    ['sales', 'crm', 'erp'],
  );
  assert.deepEqual(
    result.model.relationships.map(({ id }) => id),
    ['crm_sales', 'erp_sales', 'crm_erp'],
  );
  assert.equal(
    result.model.elements[1],
    shared.elements.find(({ id }) => id === 'crm'),
  );
  assert.equal(result.model.elements[1].description, 'Customer records');
  assert.equal(result.model.elements[1].link.href, 'https://example.com/crm');
  assert.equal(result.sources.includes.get('crm').line, 3);
});

test('two views reuse renamed canonical definitions and resolving never mutates frozen model inputs', () => {
  const model = freeze(structuredClone(shared));
  const original = JSON.stringify(model);
  const firstInput = freeze({ file: 'sales.mmd', source: 'archimate-view-beta\ninclude crm, sales' });
  const first = resolveArchiMateView(model, firstInput);
  const second = view(['include sales, crm', 'note review "Review" on crm'], model);
  assert.deepEqual(first.diagnostics, []);
  assert.deepEqual(second.diagnostics, []);
  assert.notEqual(first.model.elements, second.model.elements);
  assert.equal(first.model.relationships[0], second.model.relationships[0]);
  assert.equal(JSON.stringify(model), original);
  const renamed = validateArchiMateModel([
    { file: 'customer/apps.mmd', source: source.replace('"CRM"', '"Customer platform"') },
  ]);
  for (const input of [firstInput, { file: 'second.mmd', source: 'archimate-view-beta\ninclude sales, crm' }]) {
    const result = resolveArchiMateView(renamed.model, input);
    assert.deepEqual(result.diagnostics, []);
    assert.equal(result.model.elements.find(({ id }) => id === 'crm').name, 'Customer platform');
    assert.equal(result.model.relationships[0].id, 'crm_sales');
  }
});

test('removing a canonical element reports the reference in each affected view', () => {
  const removed = {
    elements: shared.elements.filter(({ id }) => id !== 'crm'),
    relationships: shared.relationships.filter(({ source, target }) => source !== 'crm' && target !== 'crm'),
  };
  for (const file of ['first.mmd', 'second.mmd']) {
    const result = resolveArchiMateView(removed, {
      file,
      source: 'archimate-view-beta\ninclude crm, sales',
      lineOffset: 10,
    });
    assert.equal(result.model, undefined);
    assert.equal(result.sources, undefined);
    assert.equal(result.diagnostics[0].code, 'INVALID_VIEW_REFERENCE');
    assert.equal(result.diagnostics[0].file, file);
    assert.equal(result.diagnostics[0].line, 12);
    assert.equal(result.diagnostics[0].column, 9);
  }
});

test('view exclusions require a visible relationship and reject unknown, element and duplicate references', () => {
  const valid = view(['exclude crm_sales', 'include crm, sales']);
  assert.deepEqual(valid.diagnostics, []);
  assert.deepEqual(valid.model.relationships, []);
  assert.equal(valid.sources.excludes.get('crm_sales').line, 2);
  for (const lines of [
    ['include crm, sales', 'exclude absent'],
    ['include crm, sales', 'exclude crm'],
    ['include crm', 'exclude crm_sales'],
    ['include crm_sales'],
  ]) {
    const result = view(lines);
    assert.equal(result.model, undefined);
    assert.equal(result.diagnostics[0].code, 'INVALID_VIEW_REFERENCE');
  }
  const repeated = view(['include crm, sales', 'exclude crm_sales', 'exclude crm_sales']);
  assert.equal(repeated.diagnostics[0].code, 'DUPLICATE_DECLARATION');
});

test('include blocks apply existing nesting rules to comma-selected children and deeper blocks', () => {
  const result = view(['include suite {', '  include crm, erp', '}']);
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.model.nesting, [
    { child: 'crm', parent: 'suite', relationship: 'contains_crm' },
    { child: 'erp', parent: 'suite', relationship: 'contains_erp' },
  ]);
  const deeper = view(['include suite {', '  include crm {', '    include sales', '  }', '}']);
  assert.deepEqual(deeper.diagnostics, []);
  assert.deepEqual(deeper.model.nesting, [
    { child: 'crm', parent: 'suite', relationship: 'contains_crm' },
    { child: 'sales', parent: 'crm' },
  ]);
  assert.equal(deeper.sources.includes.get('sales').line, 4);
});

test('explicit and inferred view nesting reject ambiguity, excluded meanings and invalid parentage', () => {
  const ambiguous = {
    elements: shared.elements,
    relationships: [...shared.relationships, { id: 'other', type: 'composition', source: 'suite', target: 'crm' }],
  };
  assert.equal(view(['include suite {', 'include crm', '}'], ambiguous).diagnostics[0].code, 'INVALID_NESTING');
  assert.deepEqual(view(['include suite, crm', 'nest crm in suite via contains_crm'], ambiguous).diagnostics, []);
  for (const lines of [
    ['include suite, crm', 'exclude contains_crm', 'nest crm in suite via contains_crm'],
    ['include crm, sales', 'nest sales in crm via crm_sales'],
    ['include crm', 'nest crm in crm'],
    ['include suite, crm', 'nest crm in suite', 'nest crm in suite'],
    ['include crm', 'nest crm in suite'],
    ['include crm', 'note n "Note"', 'nest n in crm'],
  ]) {
    const result = view(lines);
    assert.equal(result.model, undefined);
    assert.ok(errors(result).some(({ code }) => code === 'INVALID_NESTING'));
  }
});

test('view notes validate anchors and text and cannot shadow any canonical identity', () => {
  const valid = view(['include crm', 'note attached "Review 📦" on crm', 'note free "Decision"']);
  assert.deepEqual(valid.diagnostics, []);
  assert.deepEqual(valid.model.notes, [
    { id: 'attached', text: 'Review 📦', on: 'crm' },
    { id: 'free', text: 'Decision' },
  ]);
  for (const id of ['crm', 'hidden', 'contains_erp', 'crm_sales']) {
    assert.equal(
      view(['include crm, sales', 'exclude crm_sales', 'note ' + id + ' "Shadow"']).diagnostics[0].code,
      'DUPLICATE_ID',
    );
  }
  for (const lines of [
    ['include crm', 'note n "Review" on sales'],
    ['note n "Review" on other', 'note other "Other"'],
    ['note n "   "'],
    ['note n "First"', 'note n "Second"'],
  ])
    assert.equal(view(lines).model, undefined);
});

test('view metadata, direction and custom positions use existing presentation validation', () => {
  const result = view([
    'title: Sales',
    'accTitle: Sales support',
    'accDescr { CRM supports sales. }',
    'direction LR',
    'layout custom',
    'include crm, sales',
    'note n "Decision"',
    'positions {',
    'crm at 0 0 size 10x4',
    'sales at 20 0',
    'n at 0 10',
    'crm_sales from R to L',
    '}',
  ]);
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.model.accTitle, 'Sales support');
  assert.equal(result.model.accDescription, 'CRM supports sales.');
  assert.equal(result.model.layout, 'custom');
  assert.deepEqual(result.model.positions, [
    { id: 'crm', x: 0, y: 0, width: 10, height: 4 },
    { id: 'sales', x: 20, y: 0 },
    { id: 'n', x: 0, y: 10 },
  ]);
  assert.deepEqual(result.model.anchors, [{ relationship: 'crm_sales', source: 'R', target: 'L' }]);
  assert.equal(result.sources.positions.get('crm').statement.line, 10);
  assert.equal(result.sources.anchors.get('crm_sales').statement.line, 13);
  assert.equal(view(['direction sideways']).diagnostics[0].code, 'INVALID_DIRECTION');
  assert.equal(view(['title: A', 'title: B']).diagnostics[0].code, 'DUPLICATE_DECLARATION');
});

test('custom view warnings point at includes, and unknown or excluded position targets stay warnings', () => {
  const missing = view(['layout custom', 'include crm, sales', 'positions {', 'crm at 0 0', '}']);
  assert.equal(errors(missing).length, 0);
  assert.equal(missing.diagnostics[0].code, 'MISSING_POSITION');
  assert.equal(missing.diagnostics[0].line, 3);
  assert.equal(missing.diagnostics[0].column, 14);
  const excluded = view([
    'include crm, sales',
    'exclude crm_sales',
    'positions {',
    'crm_sales from R',
    'hidden at 0 0',
    '}',
  ]);
  assert.equal(errors(excluded).length, 0);
  assert.ok(excluded.diagnostics.every(({ code }) => code === 'UNKNOWN_POSITION_TARGET'));
  assert.deepEqual(excluded.model.relationships, []);
});

test('view position shorthand resolves only visible relationships and still rejects ambiguous anchors', () => {
  const valid = view(['include crm, sales', 'positions {', 'crm --> sales from R to L', '}']);
  assert.equal(errors(valid).length, 0);
  assert.deepEqual(valid.model.anchors, [{ relationship: 'crm_sales', source: 'R', target: 'L' }]);
  const parallel = {
    elements: shared.elements,
    relationships: [...shared.relationships, { id: 'parallel', type: 'serving', source: 'crm', target: 'sales' }],
  };
  assert.equal(
    view(['include crm, sales', 'positions {', 'crm --> sales from R', '}'], parallel).diagnostics[0].code,
    'INVALID_POSITION',
  );
});

test('cyclic view nesting fails before custom-position topology traversal', () => {
  const module = new URL('../dist/language.js', import.meta.url).href;
  const script = `import { resolveArchiMateView } from ${JSON.stringify(module)};
    const result = resolveArchiMateView(${JSON.stringify(shared)}, {file:'cycle.mmd',source:'archimate-view-beta\\nlayout custom\\ninclude crm, erp\\nnest crm in erp\\nnest erp in crm\\npositions {\\ncrm at 0 0\\nerp at 0 0\\n}'});
    if (result.model || !result.diagnostics.some(x => x.code === 'INVALID_NESTING')) process.exit(1);`;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 5000 });
  assert.equal(run.error, undefined);
  assert.equal(run.status, 0, run.stderr);
});

test('view source maps preserve original offsets through BOM, frontmatter, CRLF and host line offsets', () => {
  const input = {
    file: 'views/sales.mmd',
    lineOffset: 30,
    source:
      '\uFEFF---\r\nname: view\r\n---\r\narchimate-view-beta\r\n  include crm, sales\r\n  exclude crm_sales\r\n  note n "Review 📦" on crm\r\n',
  };
  const result = resolveArchiMateView(shared, input);
  assert.deepEqual(result.diagnostics, []);
  const includes = result.sources.includes.get('crm');
  const excludes = result.sources.excludes.get('crm_sales');
  const note = result.sources.notes.get('n').statement;
  for (const [span, expected] of [
    [includes, 'crm'],
    [excludes, 'crm_sales'],
    [note, 'note n "Review 📦" on crm'],
  ]) {
    assert.equal(input.source.slice(span.offset, span.endOffset), expected);
  }
  assert.equal(includes.file, input.file);
  assert.equal(includes.line, 35);
  assert.equal(includes.column, 11);
  assert.equal(excludes.line, 36);
  assert.equal(note.line, 37);
});

test('view parsing rejects model declarations and malformed selections and recovers after failure', () => {
  for (const line of [
    'element applicationComponent local "Local"',
    'relationship association r crm -> crm',
    'crm --- crm',
    'description crm "Local"',
    'click crm href "https://example.com"',
  ]) {
    const result = view([line]);
    assert.equal(result.model, undefined);
    assert.ok(errors(result).some(({ code }) => code === 'INVALID_VIEW_STATEMENT'));
  }
  for (const line of [
    'include crm,',
    'include crm, sales {\n}',
    'include suite {',
    'include',
    'exclude',
    'include crm sales',
  ]) {
    const result = view([line]);
    assert.equal(result.model, undefined);
    assert.equal(result.diagnostics[0].code, 'SYNTAX_ERROR');
  }
  assert.deepEqual(view(['include crm']).diagnostics, []);
  assert.deepEqual(view([]).model, { direction: 'TB', layout: 'architecture', elements: [], relationships: [] });
});

test('view language additions preserve diagram identifiers and keep document headers separate', () => {
  for (const id of ['include', 'exclude', 'archimate-view-beta']) {
    assert.equal(parseArchiMate('archimate-beta\nelement applicationComponent ' + id + ' "Name"').elements[0].id, id);
  }
  assert.equal(validateArchiMate('archimate-view-beta\ninclude crm').diagnostics[0].code, 'SYNTAX_ERROR');
  assert.equal(
    validateArchiMateModel([{ file: 'view.mmd', source: 'archimate-view-beta\ninclude crm' }]).diagnostics[0].code,
    'SYNTAX_ERROR',
  );
  assert.equal(view(['include missing']).diagnostics[0].file, 'view.mmd');
  assert.equal(parseArchiMate('archimate-beta').elements.length, 0);
});

test('the view API bundles for browser consumers without filesystem or renderer dependencies', async () => {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('../src/language.ts', import.meta.url))],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    write: false,
    metafile: true,
    logLevel: 'silent',
  });
  const files = Object.keys(result.metafile.inputs);
  assert.ok(files.some((file) => file.endsWith('src/views/resolve.ts')));
  assert.ok(files.every((file) => !file.includes('src/mermaid/') && !file.includes('src/cli/')));
});

test('shared-model examples resolve two reusable views of the same canonical relationship', async () => {
  const inputs = await Promise.all(
    ['application', 'business', 'relationships'].map(async (name) => {
      const file = 'examples/shared-model/' + name + '.mmd';
      return { file, source: await readFile(new URL('../' + file, import.meta.url), 'utf8') };
    }),
  );
  const { model, diagnostics } = validateArchiMateModel(inputs);
  assert.deepEqual(diagnostics, []);
  for (const name of ['sales-landscape', 'crm-context']) {
    const file = 'examples/shared-model/views/' + name + '.mmd';
    const result = resolveArchiMateView(model, {
      file,
      source: await readFile(new URL('../' + file, import.meta.url), 'utf8'),
    });
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.model.elements.map(({ id }) => id).toSorted(), ['crm', 'sales']);
    assert.equal(result.model.relationships[0].id, 'crm_supports_sales');
  }
});
