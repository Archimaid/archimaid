import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import {
  ArchiMateQueryError,
  createArchiMateIndex,
  impactArchiMate,
  queryArchiMate,
  searchArchiMate,
  traverseArchiMate,
} from '../dist/repository/intelligence.js';

const model = {
  elements: [
    {
      id: 'a',
      type: 'applicationComponent',
      name: 'Customer CRM',
      description: 'Customer records',
      properties: Object.fromEntries([
        ['owner', 'Customer Management'],
        ['score', 1],
        ['active', false],
        ['empty', ''],
        ['__proto__', 'safe metadata'],
      ]),
    },
    { id: 'b', type: 'applicationComponent', name: 'ERP', properties: { owner: 'Finance', score: 2, active: true } },
    { id: 'c', type: 'businessProcess', name: 'Sales', properties: { score: '1' } },
    { id: 'd', type: 'applicationComponent', name: 'Disconnected' },
    { id: 'x', type: 'technologyService', name: 'Hosting' },
  ],
  relationships: [
    {
      id: 'a_b',
      type: 'flow',
      source: 'a',
      target: 'b',
      label: 'Customer orders',
      properties: { cost: 0, active: false },
    },
    { id: 'b_c', type: 'serving', source: 'b', target: 'c' },
    { id: 'c_a', type: 'association', source: 'c', target: 'a' },
    { id: 'a_a', type: 'association', source: 'a', target: 'a' },
    { id: 'x_a', type: 'serving', source: 'x', target: 'a' },
  ],
};
const view = (elementIds, relationshipIds = []) => ({
  elements: model.elements.filter(({ id }) => elementIds.includes(id)),
  relationships: model.relationships.filter(({ id }) => relationshipIds.includes(id)),
});
const views = new Map([
  ['alpha', view(['a', 'c'], ['c_a'])],
  ['beta', view(['b', 'c'], ['b_c'])],
  ['hosting', view(['x', 'a'], ['x_a'])],
]);
const ids = (hits) => hits.map(({ entity }) => entity.id);
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

test('indexes preserve canonical objects and distinguish typed properties with deterministic ordering', () => {
  const frozen = freeze(structuredClone(model));
  const before = JSON.stringify(frozen);
  const index = createArchiMateIndex(frozen, views);
  assert.equal(index.elementsById.get('a'), frozen.elements[0]);
  assert.equal(index.relationshipsById.get('a_b'), frozen.relationships[0]);
  assert.deepEqual(index.byType.get('applicationComponent'), ['a', 'b', 'd']);
  assert.deepEqual(index.byLayer.get('application'), ['a', 'b', 'd']);
  assert.deepEqual(index.byProperty.get('score').get(1), ['a']);
  assert.deepEqual(index.byProperty.get('score').get('1'), ['c']);
  assert.deepEqual(index.byProperty.get('active').get(false), ['a', 'a_b']);
  assert.deepEqual(index.byProperty.get('cost').get(0), ['a_b']);
  assert.deepEqual(index.byProperty.get('empty').get(''), ['a']);
  assert.deepEqual(index.incoming.get('a'), ['a_a', 'c_a', 'x_a']);
  assert.deepEqual(index.outgoing.get('a'), ['a_a', 'a_b']);
  assert.deepEqual(index.incoming.get('d'), []);
  assert.deepEqual(index.viewsByElement.get('a'), ['alpha', 'hosting']);
  assert.deepEqual(index.viewsByRelationship.get('c_a'), ['alpha']);
  assert.equal(JSON.stringify(frozen), before);
  const reordered = createArchiMateIndex(
    { elements: [...frozen.elements].reverse(), relationships: [...frozen.relationships].reverse() },
    new Map([...views].reverse()),
  );
  for (const name of [
    'incoming',
    'outgoing',
    'byType',
    'byLayer',
    'byProperty',
    'viewsByElement',
    'viewsByRelationship',
  ])
    assert.deepEqual([...reordered[name]], [...index[name]], name);
});

test('search combines case-insensitive labels, descriptions, metadata and exact typed filters', () => {
  const index = createArchiMateIndex(model);
  assert.deepEqual(ids(searchArchiMate(index, { text: 'CUSTOMER' })), ['a', 'a_b']);
  assert.deepEqual(ids(searchArchiMate(index, { text: 'records' })), ['a']);
  assert.deepEqual(ids(searchArchiMate(index, { properties: { score: 1 } })), ['a']);
  assert.deepEqual(ids(searchArchiMate(index, { properties: { score: '1' } })), ['c']);
  assert.deepEqual(ids(searchArchiMate(index, { kind: 'relationship', properties: { active: false } })), ['a_b']);
  assert.deepEqual(ids(searchArchiMate(index, { layer: 'application', properties: { active: true } })), ['b']);
  assert.deepEqual(ids(searchArchiMate(index, { type: 'flow' })), ['a_b']);
  assert.deepEqual(searchArchiMate(index, { type: 'absent' }), []);
  assert.throws(() => searchArchiMate(index, { kind: 'invalid' }), RangeError);
  assert.throws(() => searchArchiMate(index, { properties: { bad: Infinity } }), TypeError);
});

test('queries use typed comparisons, field filters and and/or precedence with parentheses', () => {
  const index = createArchiMateIndex(model);
  assert.deepEqual(
    ids(queryArchiMate(index, "type = applicationComponent and property.owner = 'Customer Management'")),
    ['a'],
  );
  assert.deepEqual(ids(queryArchiMate(index, 'property.score = 1')), ['a']);
  assert.deepEqual(ids(queryArchiMate(index, 'property.score = "1"')), ['c']);
  assert.deepEqual(ids(queryArchiMate(index, 'property.active = false')), ['a', 'a_b']);
  assert.deepEqual(ids(queryArchiMate(index, 'property.cost <= 0')), ['a_b']);
  assert.deepEqual(ids(queryArchiMate(index, 'property.score > 1 and property.score <= 2')), ['b']);
  assert.deepEqual(ids(queryArchiMate(index, 'id = a or id = b and property.active = false')), ['a']);
  assert.deepEqual(ids(queryArchiMate(index, '(id = a or id = b) and property.active = false')), ['a']);
  assert.deepEqual(ids(queryArchiMate(index, 'layer = application and name contains "CRM"')), ['a']);
  assert.deepEqual(ids(queryArchiMate(index, 'kind = relationship and name contains orders')), ['a_b']);
  assert.deepEqual(ids(queryArchiMate(index, 'property.active = false', { kind: 'element' })), ['a']);
  assert.deepEqual(ids(queryArchiMate(index, 'property.missing != anything')), []);
  assert.deepEqual(ids(queryArchiMate(index, 'property.score > "0"')), []);
});

test('query literals decode escaped text and prototype-like properties remain own data', () => {
  const extra = {
    elements: [
      {
        id: 'escaped',
        type: 'applicationComponent',
        name: "O'Brien\nCRM",
        properties: Object.fromEntries([
          ['__proto__', 'literal'],
          ['constructor', 0],
        ]),
      },
    ],
    relationships: [],
  };
  const index = createArchiMateIndex(extra);
  assert.deepEqual(ids(queryArchiMate(index, "name = 'O\\'Brien\\nCRM'")), ['escaped']);
  assert.deepEqual(ids(queryArchiMate(index, 'name contains "\\u0043RM"')), ['escaped']);
  assert.deepEqual(ids(queryArchiMate(index, 'property.__proto__ = literal')), ['escaped']);
  assert.deepEqual(ids(queryArchiMate(index, 'property.constructor = 0')), ['escaped']);
  assert.deepEqual(ids(queryArchiMate(createArchiMateIndex(model), 'property.constructor != unknown')), []);
});

test('malformed, oversized and code-like queries fail with bounded position-aware errors', () => {
  const index = createArchiMateIndex(model);
  for (const expression of [
    '',
    'id',
    'id =',
    'unknown = a',
    'property. = a',
    'id == a',
    'id = a trailing',
    '(id = a',
    'id = "unclosed',
    'id = "bad\\z"',
    'id = 1e999',
    'id = a; process.exit()',
    'globalThis.constructor = x',
    'id = a || id = b',
    'id = [a]',
    'id = "line\nnext"',
  ]) {
    assert.throws(
      () => queryArchiMate(index, expression),
      (error) => error instanceof ArchiMateQueryError && Number.isInteger(error.column) && error.column > 0,
      expression,
    );
  }
  assert.throws(() => queryArchiMate(index, '('.repeat(66) + 'id = a' + ')'.repeat(66)), /nesting/);
  assert.throws(() => queryArchiMate(index, Array(257).fill('id = a').join(' or ')), /comparisons/);
  assert.throws(() => queryArchiMate(index, ' '.repeat(16385)), /characters/);
});

test('dependency traversal respects direction, depth, types, cycles and self-loops', () => {
  const index = createArchiMateIndex(model);
  assert.deepEqual(traverseArchiMate(index, 'a', { depth: 0 }), {
    elementIds: ['a'],
    relationshipIds: [],
    paths: [{ elementId: 'a', elementIds: ['a'], relationshipIds: [] }],
  });
  const direct = traverseArchiMate(index, 'a', { depth: 1 });
  assert.deepEqual(direct.elementIds, ['a', 'b']);
  assert.deepEqual(direct.relationshipIds, ['a_a', 'a_b']);
  const outgoing = traverseArchiMate(index, 'a');
  assert.deepEqual(outgoing.elementIds, ['a', 'b', 'c']);
  assert.deepEqual(
    outgoing.paths.find(({ elementId }) => elementId === 'c'),
    { elementId: 'c', elementIds: ['a', 'b', 'c'], relationshipIds: ['a_b', 'b_c'] },
  );
  assert.deepEqual(traverseArchiMate(index, 'a', { direction: 'incoming', depth: 1 }).elementIds, ['a', 'c', 'x']);
  assert.deepEqual(traverseArchiMate(index, 'a', { direction: 'both' }).elementIds, ['a', 'b', 'c', 'x']);
  assert.deepEqual(traverseArchiMate(index, 'a', { relationshipTypes: ['flow'] }).elementIds, ['a', 'b']);
  assert.deepEqual(traverseArchiMate(index, 'a', { relationshipTypes: [] }).elementIds, ['a']);
  assert.deepEqual(traverseArchiMate(index, 'd').elementIds, ['d']);
});

test('parallel edges choose a stable shortest path and output does not depend on declaration order', () => {
  const graph = {
    elements: model.elements,
    relationships: [...model.relationships, { id: 'a_0', type: 'flow', source: 'a', target: 'b' }],
  };
  const first = traverseArchiMate(createArchiMateIndex(graph), 'a');
  assert.deepEqual(first.paths.find(({ elementId }) => elementId === 'b').relationshipIds, ['a_0']);
  assert.deepEqual(
    traverseArchiMate(
      createArchiMateIndex({
        elements: [...graph.elements].reverse(),
        relationships: [...graph.relationships].reverse(),
      }),
      'a',
    ),
    first,
  );
});

test('impact analysis returns declared paths and sorted affected view membership', () => {
  const index = createArchiMateIndex(model, views);
  const direct = impactArchiMate(index, 'a', { direction: 'outgoing', depth: 0 });
  assert.deepEqual(direct.elementIds, ['a']);
  assert.deepEqual(direct.viewIds, ['alpha', 'hosting']);
  const impact = impactArchiMate(index, 'a');
  assert.deepEqual(impact.elementIds, ['a', 'b', 'c', 'x']);
  assert.deepEqual(impact.viewIds, ['alpha', 'beta', 'hosting']);
  assert.deepEqual(impact.paths.find(({ elementId }) => elementId === 'x').relationshipIds, ['x_a']);
  assert.deepEqual(impactArchiMate(index, 'd').viewIds, []);
});

test('indexes rebuild after model and view changes without changing the prior snapshot', () => {
  const first = createArchiMateIndex(model, views);
  const changed = {
    elements: model.elements.map((element) =>
      element.id === 'a' ? { ...element, properties: { owner: 'Finance' } } : element,
    ),
    relationships: model.relationships,
  };
  const second = createArchiMateIndex(
    changed,
    new Map([
      [
        'finance',
        { elements: changed.elements.filter(({ properties }) => properties?.owner === 'Finance'), relationships: [] },
      ],
    ]),
  );
  assert.deepEqual(ids(searchArchiMate(first, { properties: { owner: 'Finance' } })), ['b']);
  assert.deepEqual(ids(searchArchiMate(second, { properties: { owner: 'Finance' } })), ['a', 'b']);
  assert.deepEqual(second.viewsByElement.get('a'), ['finance']);
  assert.deepEqual(first.viewsByElement.get('a'), ['alpha', 'hosting']);
});

test('invalid graph identities, endpoints, membership and traversal controls are rejected', () => {
  const index = createArchiMateIndex(model);
  for (const options of [
    { direction: 'sideways' },
    { depth: -1 },
    { depth: 1.5 },
    { depth: Infinity },
    { depth: Number.MAX_SAFE_INTEGER + 1 },
    { relationshipTypes: ['missing'] },
  ])
    assert.throws(() => traverseArchiMate(index, 'a', options), RangeError);
  assert.throws(() => traverseArchiMate(index, 'missing'), /Unknown root/);
  assert.throws(
    () => createArchiMateIndex({ elements: [model.elements[0], model.elements[0]], relationships: [] }),
    /Duplicate model ID/,
  );
  assert.throws(
    () =>
      createArchiMateIndex({
        elements: model.elements,
        relationships: [{ id: 'a', type: 'flow', source: 'a', target: 'b' }],
      }),
    /Duplicate model ID/,
  );
  assert.throws(
    () =>
      createArchiMateIndex({
        elements: model.elements,
        relationships: [{ id: 'r', type: 'flow', source: 'a', target: 'missing' }],
      }),
    /unknown endpoint/,
  );
  assert.throws(
    () => createArchiMateIndex(model, new Map([['bad', { elements: [{ id: 'missing' }], relationships: [] }]])),
    /unknown element/,
  );
});

test('a representative 5000-element model indexes, queries and traverses within five seconds', () => {
  const count = 5000;
  const elements = Array.from({ length: count }, (_, index) => ({
    id: 'n' + String(index).padStart(4, '0'),
    type: 'applicationComponent',
    name: 'Application ' + String(index),
    properties: { domain: index % 2 === 0 ? 'Customer' : 'Finance', active: true },
  }));
  const relationships = elements.slice(1).map((element, index) => ({
    id: 'r' + String(index).padStart(4, '0'),
    type: 'serving',
    source: elements[Math.floor(index / 4)].id,
    target: element.id,
  }));
  const start = performance.now();
  const index = createArchiMateIndex({ elements, relationships });
  const selected = queryArchiMate(index, 'type = applicationComponent and property.domain = Customer');
  const reached = traverseArchiMate(index, 'n0000');
  const elapsed = performance.now() - start;
  assert.equal(selected.length, 2500);
  assert.equal(reached.elementIds.length, count);
  assert.equal(reached.relationshipIds.length, count - 1);
  assert.ok(elapsed < 5000, 'Representative workload took ' + String(elapsed) + ' ms');
});
