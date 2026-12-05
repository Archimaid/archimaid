import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  parseArchiMate,
  validateArchiMate,
  validateArchiMateModel,
  resolveArchiMateView,
  serializeArchiMate,
} from '../dist/language.js';
import { loadArchiMateRepository } from '../dist/repository.js';

const source = (file, lines) => ({ file, source: ['archimate-model-beta', ...lines].join('\n') });

function freeze(value) {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function valid(result) {
  assert.deepEqual(result.diagnostics, []);
  assert.ok(result.model);
  assert.ok(result.sources);
  return result;
}

function sameRange(actual, expected) {
  for (const field of ['line', 'column', 'endLine', 'endColumn']) {
    assert.equal(actual[field], expected[field], field);
  }
}

test('properties retain scalar types and resolve before their elements and across model files', () => {
  const inputs = freeze([
    source('metadata.mmd', [
      'property crm owner ""',
      'property crm cost 0',
      'property crm active false',
      'property crm available true',
      'property crm delta -2.5',
      'property crm capacity 1.5e3',
      'property supports weight -3e-2',
      'property supports critical false',
    ]),
    source('relationships.mmd', ['relationship serving supports crm -> sales']),
    source('elements.mmd', ['element applicationComponent crm "CRM"', 'element businessProcess sales "Sales"']),
  ]);
  const before = JSON.stringify(inputs);
  const result = valid(validateArchiMateModel(inputs));
  assert.deepEqual(result.model.elements[0].properties, {
    owner: '',
    cost: 0,
    active: false,
    available: true,
    delta: -2.5,
    capacity: 1500,
  });
  assert.equal(Object.hasOwn(result.model.elements[1], 'properties'), false);
  assert.deepEqual(result.model.relationships[0].properties, { weight: -0.03, critical: false });
  assert.equal(result.sources.properties.get('crm').get('cost').value.file, 'metadata.mmd');
  assert.equal(JSON.stringify(inputs), before);
});

test('properties can target generated shorthand relationship identities before declaration', () => {
  const result = valid(
    validateArchiMateModel([
      source('metadata.mmd', ['property crm__serving__sales confidence 0.75']),
      source('model.mmd', [
        'crm --> sales',
        'element applicationComponent crm "CRM"',
        'element businessProcess sales "Sales"',
      ]),
    ]),
  );
  assert.equal(result.model.relationships[0].id, 'crm__serving__sales');
  assert.deepEqual(result.model.relationships[0].properties, { confidence: 0.75 });
  assert.equal(result.sources.properties.get('crm__serving__sales').get('confidence').target.file, 'metadata.mmd');
});

test('duplicate property keys report both original file locations at the key tokens', () => {
  const first = source('first.mmd', ['property crm owner "A"', 'element applicationComponent crm "CRM"']);
  const repeated = source('second.mmd', ['property crm owner "B"']);
  const result = validateArchiMateModel([first, repeated]);
  assert.equal(result.model, undefined);
  assert.equal(result.diagnostics.length, 1);
  const diagnostic = result.diagnostics[0];
  assert.equal(diagnostic.code, 'DUPLICATE_PROPERTY');
  assert.equal(diagnostic.file, 'second.mmd');
  sameRange(diagnostic, { line: 2, column: 14, endLine: 2, endColumn: 19 });
  assert.equal(diagnostic.related.length, 1);
  assert.equal(diagnostic.related[0].file, 'first.mmd');
  assert.equal(first.source.slice(diagnostic.related[0].offset, diagnostic.related[0].endOffset), 'owner');
  sameRange(diagnostic.related[0], { line: 2, column: 14, endLine: 2, endColumn: 19 });
});

test('property targets must be elements or relationships and numeric values must be finite', () => {
  for (const [lines, code, target] of [
    [['property missing owner "A"'], 'INVALID_PROPERTY', 'missing'],
    [['note annotation "Review"', 'property annotation owner "A"'], 'INVALID_PROPERTY', 'annotation'],
    [['element applicationComponent crm "CRM"', 'property crm cost 1e309'], 'INVALID_PROPERTY', '1e309'],
    [['element applicationComponent crm "CRM"', 'property crm cost -1e309'], 'INVALID_PROPERTY', '-1e309'],
  ]) {
    const text = ['archimate-beta', ...lines].join('\n');
    const result = validateArchiMate(text);
    assert.equal(result.model, undefined);
    assert.equal(result.diagnostics.length, 1);
    const issue = result.diagnostics[0];
    assert.equal(issue.code, code);
    const line = text.split('\n')[issue.line - 1];
    assert.equal(line.slice(issue.column - 1, issue.endColumn - 1), target);
  }
});

test('prototype-named property keys remain own data and serialize without changing prototypes', () => {
  const text = [
    'archimate-beta',
    'element applicationComponent crm "CRM"',
    'property crm __proto__ "metadata"',
    'property crm constructor false',
    'property crm toString 0',
  ].join('\n');
  const parsed = parseArchiMate(text);
  const properties = parsed.elements[0].properties;
  assert.equal(Object.getPrototypeOf(properties), Object.prototype);
  assert.equal(Object.hasOwn(properties, '__proto__'), true);
  assert.equal(properties.__proto__, 'metadata');
  assert.equal(properties.constructor, false);
  assert.equal(properties.toString, 0);
  assert.deepEqual(parseArchiMate(serializeArchiMate(freeze(parsed))), parsed);
});

test('property keywords remain usable as IDs and preserve integer-only custom positions', () => {
  const text = [
    'archimate-beta',
    'layout custom',
    'element applicationComponent property "Property"',
    'element businessProcess true "True"',
    'element dataObject false "False"',
    'property property active false',
    'property true amount 0',
    'relationship serving supports property -> true',
    'positions {',
    'property at 0 0 size 9x3',
    'true at 20 0',
    'false at 40 0',
    'supports from R to L',
    '}',
  ].join('\n');
  const parsed = valid(validateArchiMate(text)).model;
  assert.deepEqual(parsed.elements[0].properties, { active: false });
  assert.deepEqual(parsed.elements[1].properties, { amount: 0 });
  assert.equal(parsed.positions[0].width, 9);
  assert.equal(parsed.anchors[0].source, 'R');
  assert.equal(validateArchiMate(text.replace('true at 20 0', 'true at 20.5 0')).model, undefined);
});

test('models and source maps without properties preserve their legacy shape', () => {
  const diagram = valid(validateArchiMate('archimate-beta\nelement applicationComponent crm "CRM"'));
  assert.equal(Object.hasOwn(diagram.model.elements[0], 'properties'), false);
  assert.equal(Object.hasOwn(diagram.sources, 'properties'), false);
  const shared = valid(validateArchiMateModel([source('model.mmd', ['element applicationComponent crm "CRM"'])]));
  assert.deepEqual(shared.model, {
    elements: [{ id: 'crm', type: 'applicationComponent', name: 'CRM' }],
    relationships: [],
  });
  assert.equal(shared.sources.properties.size, 0);
});

test('property source spans retain original BOM/frontmatter/CRLF offsets and host line positions', () => {
  const text =
    '\uFEFF' +
    [
      '---',
      'config:',
      '  theme: dark',
      '---',
      'archimate-model-beta',
      '  property crm owner "Å 😀"',
      '  element applicationComponent crm "CRM"',
    ].join('\r\n');
  const shared = valid(validateArchiMateModel([{ file: 'model.mmd', source: text, lineOffset: 7 }]));
  const location = shared.sources.properties.get('crm').get('owner');
  const snippets = { statement: 'property crm owner "Å 😀"', target: 'crm', key: 'owner', value: '"Å 😀"' };
  for (const [field, snippet] of Object.entries(snippets)) {
    assert.equal(location[field].file, 'model.mmd');
    assert.equal(location[field].line, 13);
    assert.equal(location[field].endLine, 13);
    assert.equal(text.slice(location[field].offset, location[field].endOffset), snippet);
  }
  sameRange(location.statement, { line: 13, column: 3, endLine: 13, endColumn: 28 });
  sameRange(location.key, { line: 13, column: 16, endLine: 13, endColumn: 21 });
  sameRange(location.value, { line: 13, column: 22, endLine: 13, endColumn: 28 });
  const diagramText = text.replace('archimate-model-beta', 'archimate-beta');
  const diagram = valid(validateArchiMate(diagramText, { lineOffset: 7 }));
  const diagramProperty = diagram.sources.properties.get('crm').get('owner');
  for (const [field, snippet] of Object.entries(snippets)) {
    assert.equal(diagramText.slice(diagramProperty[field].offset, diagramProperty[field].endOffset), snippet);
    assert.equal(diagramProperty[field].line, 13);
  }
});

test('schema checks map missing properties to declarations and invalid values to their own files', () => {
  const sources = [
    source('metadata.mmd', ['property crm cost "5"', 'property supports confidence 2']),
    source('model.mmd', [
      'element applicationComponent crm "CRM"',
      'element businessProcess sales "Sales"',
      'relationship serving supports crm -> sales',
    ]),
  ];
  const result = validateArchiMateModel(sources, {
    properties: {
      owner: { type: 'string', required: true, appliesTo: ['applicationComponent'] },
      cost: { type: 'number', appliesTo: ['applicationComponent'] },
      confidence: { type: 'number', enum: [0, 1], appliesTo: ['serving'] },
      active: { type: 'boolean', required: true, appliesTo: ['serving'] },
    },
  });
  assert.equal(result.model, undefined);
  assert.equal(result.diagnostics.length, 4);
  for (const issue of result.diagnostics) {
    const original = sources.find(({ file }) => file === issue.file).source.split('\n')[issue.line - 1];
    const token = original.slice(issue.column - 1, issue.endColumn - 1);
    if (issue.code === 'MISSING_PROPERTY') {
      assert.equal(issue.file, 'model.mmd');
      assert.ok(['crm', 'supports'].includes(token));
    } else {
      assert.equal(issue.code, 'INVALID_PROPERTY');
      assert.equal(issue.file, 'metadata.mmd');
      assert.ok(['"5"', '2'].includes(token));
    }
  }
});

test('schemas accept present empty values and ignore rules outside matching concept types', () => {
  const result = valid(
    validateArchiMateModel(
      [
        source('model.mmd', [
          'element applicationComponent crm "CRM"',
          'element businessProcess sales "Sales"',
          'property crm owner ""',
          'property crm cost 0',
          'property crm active false',
          'property sales owner false',
          'property crm undeclared "allowed"',
        ]),
      ],
      {
        properties: {
          owner: { type: 'string', required: true, enum: [''], appliesTo: ['applicationComponent'] },
          cost: { type: 'number', required: true, enum: [0], appliesTo: ['applicationComponent'] },
          active: { type: 'boolean', required: true, enum: [false], appliesTo: ['applicationComponent'] },
        },
      },
    ),
  );
  assert.equal(result.model.elements[1].properties.owner, false);
});

test('repository loading rejects invalid property schemas and reports missing values in source files', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'archimaid-properties-'));
  try {
    await mkdir(join(directory, 'model'));
    await writeFile(
      join(directory, 'model', 'apps.mmd'),
      'archimate-model-beta\nelement applicationComponent crm "CRM"',
    );
    const manifestFile = join(directory, 'archimaid.json');
    for (const properties of [null, { owner: { type: 'date' } }, { owner: { type: 'string', enum: [] } }]) {
      await writeFile(manifestFile, JSON.stringify({ version: 1, views: [], properties }));
      const result = await loadArchiMateRepository(directory);
      assert.equal(result.repository, undefined);
      assert.equal(result.files.length, 0);
      assert.ok(result.diagnostics.length);
      for (const issue of result.diagnostics) {
        assert.equal(issue.code, 'INVALID_MANIFEST');
        assert.ok(issue.file.endsWith('/archimaid.json'));
      }
    }
    await writeFile(
      manifestFile,
      JSON.stringify({ version: 1, views: [], properties: { owner: { type: 'string', required: true } } }),
    );
    const required = await loadArchiMateRepository(directory);
    assert.equal(required.repository, undefined);
    assert.equal(required.diagnostics.length, 1);
    assert.equal(required.diagnostics[0].code, 'MISSING_PROPERTY');
    assert.equal(required.diagnostics[0].file, 'model/apps.mmd');
    assert.equal(required.diagnostics[0].line, 2);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('typed canonical properties survive frozen view projection and complete diagram serialization', () => {
  const shared = valid(
    validateArchiMateModel([
      source('model.mmd', [
        'element applicationComponent crm "CRM"',
        'description crm "Owns %% customer data"',
        'click crm href "https://example.com/crm" "Open CRM" _blank',
        'element dataObject customer "Customer"',
        'relationship access reads crm -> customer access read label "Reads records"',
        'relationship association links crm -> customer directed label "Reference"',
        'property crm owner "Commercial \\"IT\\" 😀"',
        'property crm active false',
        'property crm cost 0',
        'property reads confidence 0.5',
        'property links critical true',
        'property links detail ""',
      ]),
    ]),
  );
  const canonical = freeze(shared.model);
  const before = JSON.stringify(canonical);
  const projected = valid(
    resolveArchiMateView(canonical, {
      file: 'views/customer.mmd',
      source: 'archimate-view-beta\ntitle: CRM context\ninclude crm, customer\nnote review "Review ownership" on crm',
    }),
  );
  assert.deepEqual(projected.model.elements[0].properties, canonical.elements[0].properties);
  const serialized = serializeArchiMate(freeze(projected.model));
  assert.equal(serialized, serializeArchiMate(projected.model));
  assert.deepEqual(parseArchiMate(serialized), projected.model);
  assert.equal(JSON.stringify(canonical), before);
});

test('finite negative zero properties retain their exact numeric value through serialization', () => {
  const model = parseArchiMate('archimate-beta\nelement applicationComponent crm "CRM"\nproperty crm value -0');
  assert.ok(Object.is(model.elements[0].properties.value, -0));
  const roundTrip = parseArchiMate(serializeArchiMate(model));
  assert.ok(Object.is(roundTrip.elements[0].properties.value, -0));
});
