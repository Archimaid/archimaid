import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPropertySchema, validatePropertySchema } from '../dist/archimate/propertySchema.js';

function schema(value) {
  const result = readPropertySchema(value);
  assert.deepEqual(result.errors, []);
  assert.ok(result.schema);
  return result.schema;
}

const element = (properties = undefined, type = 'applicationComponent', id = 'crm') => ({
  id,
  type,
  name: 'CRM',
  ...(properties !== undefined && { properties }),
});
const model = (elements, relationships = []) => ({ elements, relationships });

function deepFreeze(value) {
  for (const child of Object.values(value)) {
    if (typeof child === 'object' && child !== null) deepFreeze(child);
  }
  return Object.freeze(value);
}

test('property schemas accept optional rules and copy scalar enums and type scopes', () => {
  const input = {
    owner: { type: 'string', required: true, enum: ['', 'Commercial IT'], appliesTo: ['applicationComponent'] },
    critical: { type: 'boolean', enum: [false, true] },
    cost: { type: 'number', required: false, enum: [0, -2.5, 1e6] },
    disabled: { type: 'string', appliesTo: [] },
  };
  const result = schema(input);
  assert.deepEqual(result, input);
  assert.notEqual(result, input);
  assert.notEqual(result.owner, input.owner);
  assert.notEqual(result.owner.enum, input.owner.enum);
  assert.notEqual(result.owner.appliesTo, input.owner.appliesTo);
  assert.deepEqual(schema({}), {});
});

test('property schemas reject malformed records, keys, rules and unknown fields', () => {
  for (const value of [undefined, null, false, 1, 'schema', [], new Date()]) {
    assert.equal(readPropertySchema(value).schema, undefined);
    assert.ok(readPropertySchema(value).errors.length);
  }
  for (const [value, message] of [
    [{ '': { type: 'string' } }, /identifier/],
    [{ 'owner name': { type: 'string' } }, /identifier/],
    [{ 'owner\n': { type: 'string' } }, /identifier/],
    [{ '3owner': { type: 'string' } }, /identifier/],
    [{ owner: null }, /must be an object/],
    [{ owner: [] }, /must be an object/],
    [{ owner: {} }, /type must be/],
    [{ owner: { type: 'date' } }, /type must be/],
    [{ owner: { type: 'string', require: true } }, /unknown field/],
    [{ owner: { type: 'string', required: 'true' } }, /required must/],
    [{ owner: { type: 'string', required: undefined } }, /required must/],
    [{ owner: { type: 'string', appliesTo: 'applicationComponent' } }, /appliesTo must/],
    [{ owner: { type: 'string', appliesTo: ['spaceship'] } }, /unknown element or relationship/],
    [{ owner: { type: 'string', appliesTo: [null] } }, /unknown element or relationship/],
  ]) {
    const result = readPropertySchema(value);
    assert.equal(result.schema, undefined);
    assert.match(result.errors.join('\n'), message);
  }
  assert.ok(schema({ owner_name: { type: 'string' }, 'owner-name': { type: 'string' } }));
});

test('property schemas reject empty, mixed, nonfinite and duplicate enums without coercion', () => {
  for (const enumeration of [undefined, null, 'active', [], ['active', false], ['active', 'active']]) {
    const result = readPropertySchema({ lifecycle: { type: 'string', enum: enumeration } });
    assert.equal(result.schema, undefined);
    assert.ok(result.errors.length);
  }
  for (const enumeration of [[NaN], [Infinity], [-Infinity], [0, -0], [1, '1'], [1, 1]]) {
    assert.equal(readPropertySchema({ cost: { type: 'number', enum: enumeration } }).schema, undefined);
  }
  assert.equal(readPropertySchema({ critical: { type: 'boolean', enum: [true, 1] } }).schema, undefined);
});

test('required rules check presence while false, zero and empty strings remain valid', () => {
  const rules = schema({
    active: { type: 'boolean', required: true },
    cost: { type: 'number', required: true },
    owner: { type: 'string', required: true },
    optional: { type: 'string' },
  });
  assert.deepEqual(validatePropertySchema(model([element({ active: false, cost: 0, owner: '' })]), rules), []);
  const issues = validatePropertySchema(model([element()]), rules);
  assert.deepEqual(
    issues.map(({ entityId, key, missing }) => ({ entityId, key, missing })),
    ['active', 'cost', 'owner'].map((key) => ({ entityId: 'crm', key, missing: true })),
  );
  for (const issue of issues) assert.match(issue.message, /is required on "crm"/);
});

test('schema validation applies exact scalar types and typed enums to matching concepts', () => {
  const rules = schema({
    owner: { type: 'string', required: true, appliesTo: ['applicationComponent'] },
    cost: { type: 'number', enum: [0, 5], appliesTo: ['applicationComponent'] },
    active: { type: 'boolean', enum: [false], appliesTo: ['applicationComponent'] },
    weight: { type: 'number', required: true, enum: [0], appliesTo: ['serving'] },
  });
  const shared = model(
    [
      element({ owner: false, cost: '5', active: true, unknown: 'allowed' }),
      element({ owner: 1 }, 'businessProcess', 'sales'),
    ],
    [{ id: 'supports', type: 'serving', source: 'crm', target: 'sales', properties: { weight: 0 } }],
  );
  assert.deepEqual(
    validatePropertySchema(shared, rules).map(({ entityId, key, missing }) => ({ entityId, key, missing })),
    ['active', 'cost', 'owner'].map((key) => ({ entityId: 'crm', key, missing: false })),
  );
  const wrongRelationship = model([], [{ id: 'supports', type: 'serving', source: 'crm', target: 'sales' }]);
  assert.deepEqual(
    validatePropertySchema(wrongRelationship, rules).map(({ entityId, key, missing }) => ({ entityId, key, missing })),
    [{ entityId: 'supports', key: 'weight', missing: true }],
  );
  assert.deepEqual(validatePropertySchema(model([element({ unknown: 42 })]), schema({})), []);
  assert.deepEqual(
    validatePropertySchema(model([element({ owner: false })]), schema({ owner: { type: 'string', appliesTo: [] } })),
    [],
  );
});

test('rules without a scope govern both elements and relationships and preserve model order', () => {
  const rules = schema({ z: { type: 'string', required: true }, a: { type: 'string', required: true } });
  const shared = model(
    [element(undefined, 'applicationComponent', 'b'), element(undefined, 'businessProcess', 'a')],
    [{ id: 'r', type: 'serving', source: 'b', target: 'a' }],
  );
  assert.deepEqual(
    validatePropertySchema(shared, rules).map(({ entityId, key }) => [entityId, key]),
    [
      ['b', 'a'],
      ['b', 'z'],
      ['a', 'a'],
      ['a', 'z'],
      ['r', 'a'],
      ['r', 'z'],
    ],
  );
});

test('schema and value records safely retain prototype-named keys and ignore inherited values', () => {
  const rules = schema(
    JSON.parse(
      '{"__proto__":{"type":"string","required":true},"constructor":{"type":"number","required":true},"toString":{"type":"boolean","required":true}}',
    ),
  );
  assert.equal(Object.getPrototypeOf(rules), Object.prototype);
  assert.equal(Object.hasOwn(rules, '__proto__'), true);
  const values = JSON.parse('{"__proto__":"metadata","constructor":0,"toString":false}');
  assert.deepEqual(validatePropertySchema(model([element(values)]), rules), []);
  const issues = validatePropertySchema(model([element({})]), rules);
  assert.deepEqual(
    issues.map(({ key, missing }) => [key, missing]),
    [
      ['__proto__', true],
      ['constructor', true],
      ['toString', true],
    ],
  );
  const inherited = Object.create({ __proto__: 'ignored', constructor: 0, toString: false });
  assert.equal(validatePropertySchema(model([element(inherited)]), rules).length, 3);
  const nullRecord = Object.create(null);
  nullRecord.owner = { type: 'string' };
  assert.deepEqual(schema(nullRecord), { owner: { type: 'string' } });
});

test('schema checking is pure for deeply frozen inputs and rejects nonfinite model numbers', () => {
  const input = deepFreeze({ score: { type: 'number', enum: [0, 1], appliesTo: ['applicationComponent'] } });
  const rules = deepFreeze(schema(input));
  const shared = deepFreeze(model([element({ score: 2 })]));
  const before = JSON.stringify({ shared, rules, input });
  const first = validatePropertySchema(shared, rules);
  assert.deepEqual(validatePropertySchema(shared, rules), first);
  assert.equal(JSON.stringify({ shared, rules, input }), before);
  assert.equal(first.length, 1);
  assert.equal(first[0].missing, false);
  for (const score of [NaN, Infinity, -Infinity]) {
    const issues = validatePropertySchema(model([element({ score })]), rules);
    assert.equal(issues.length, 1);
    assert.match(issues[0].message, /finite/);
  }
});
