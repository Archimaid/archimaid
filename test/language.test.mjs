import assert from 'node:assert/strict';
import { test } from 'node:test';
import { relationshipTypes } from '../dist/archimate/catalogue.js';
import { ArchiMateError, parseArchiMate, relationshipConnectors } from '../dist/archimate/parser.js';
import { validateArchiMate, validateArchiMateModel } from '../dist/language.js';

test('parses forward references, comments, CRLF, metadata and quoted Unicode text', () => {
  const diagram = [
    '%% Generated for a design review',
    'archimate-beta',
    '  title: Order fulfilment',
    '  accTitle: Orders: responsibilities',
    '  accDescr: Role and process',
    '  direction LR',
    '  description fulfil "Pick, pack and dispatch."',
    '  relationship assignment clerk_to_fulfil clerk -> fulfil label "performs"',
    '  element businessRole clerk "Fulfilment clerk"',
    '  element businessProcess fulfil "Fulfil \\"priority\\" order 📦" %% element comment',
  ].join('\r\n');

  assert.deepEqual(parseArchiMate(diagram), {
    direction: 'LR',
    title: 'Order fulfilment',
    accTitle: 'Orders: responsibilities',
    accDescription: 'Role and process',
    elements: [
      { id: 'clerk', type: 'businessRole', name: 'Fulfilment clerk' },
      {
        id: 'fulfil',
        type: 'businessProcess',
        name: 'Fulfil "priority" order 📦',
        description: 'Pick, pack and dispatch.',
      },
    ],
    relationships: [
      {
        id: 'clerk_to_fulfil',
        type: 'assignment',
        source: 'clerk',
        target: 'fulfil',
        label: 'performs',
      },
    ],
  });
});

test('selects architecture layout by default and respects explicit graph directions', () => {
  assert.equal(parseArchiMate('archimate-beta').layout, 'architecture');
  assert.equal(parseArchiMate('archimate-beta\ndirection BT').layout, undefined);
  assert.equal(parseArchiMate('archimate-beta\nlayout graph').direction, 'TB');
  assert.equal(parseArchiMate('archimate-beta\nlayout graph').layout, 'graph');
  assert.equal(parseArchiMate('archimate-beta\ndirection BT\nlayout architecture').layout, 'architecture');
  assert.equal(parseArchiMate('archimate-beta\ndirection BT\nlayout framework').layout, 'framework');
  assert.throws(() => parseArchiMate('archimate-beta\nlayout radial'), { code: 'INVALID_LAYOUT', line: 2, column: 8 });
  assert.throws(() => parseArchiMate('archimate-beta\nlayout graph\nlayout architecture'), {
    code: 'DUPLICATE_DECLARATION',
    line: 3,
    column: 8,
  });
});

test('preserves semantic direction when specifying access markers and Association direction', () => {
  const result = parseArchiMate(
    [
      'archimate-beta',
      'element applicationFunction read_orders "Read orders"',
      'element dataObject orders "Orders"',
      'relationship access reads read_orders -> orders access read',
      'relationship association reference orders -> read_orders directed',
    ].join('\n'),
  );

  assert.deepEqual(result.relationships, [
    { id: 'reads', type: 'access', source: 'read_orders', target: 'orders', access: 'read' },
    { id: 'reference', type: 'association', source: 'orders', target: 'read_orders', directed: true },
  ]);
});

test('preserves declared relationship endpoints without checking the element type pair', () => {
  const source = [
    'archimate-beta',
    'element businessRole clerk "Fulfilment clerk"',
    'element businessProcess fulfil "Fulfil order"',
    'relationship assignment reversed fulfil -> clerk',
  ].join('\n');
  assert.deepEqual(parseArchiMate(source).relationships, [
    { id: 'reversed', type: 'assignment', source: 'fulfil', target: 'clerk' },
  ]);
});

test('detects ID collisions between elements and relationships, including prototype names', () => {
  const source = [
    'archimate-beta',
    'element businessRole __proto__ "Clerk"',
    'element businessProcess fulfil "Fulfil order"',
    'relationship assignment __proto__ __proto__ -> fulfil',
  ].join('\n');
  assert.throws(
    () => parseArchiMate(source),
    (error) => error instanceof ArchiMateError && error.code === 'DUPLICATE_ID' && error.line === 4,
  );
});

test('rejects relationship endpoints at the endpoint location, including the host line offset', () => {
  const source = [
    'archimate-beta',
    'element businessRole clerk "Fulfilment clerk"',
    'element businessProcess fulfil "Fulfil order"',
    'relationship assignment assigns clerk -> fulfil',
    'relationship association relates assigns -> clerk',
  ].join('\n');
  assert.throws(
    () => parseArchiMate(source, { lineOffset: 3 }),
    (error) =>
      error instanceof ArchiMateError &&
      error.code === 'UNSUPPORTED_ENDPOINT' &&
      error.line === 8 &&
      error.column === 34,
  );
});

test('reports incomplete declarations at the source end and can parse subsequent documents', () => {
  assert.throws(
    () => parseArchiMate('archimate-beta\nelement businessRole clerk'),
    (error) =>
      error instanceof ArchiMateError && error.code === 'SYNTAX_ERROR' && error.line === 2 && error.column === 27,
  );
  assert.equal(parseArchiMate('archimate-beta\nelement businessRole clerk "Clerk"').elements.length, 1);
});

test('notes can sit on an element and take any relationship in either direction', () => {
  const relationships = relationshipTypes.flatMap((type) => [
    'relationship ' + type + ' from_' + type + ' annotation -> application',
    'relationship ' + type + ' to_' + type + ' application -> annotation',
  ]);
  const model = parseArchiMate(
    [
      'archimate-beta',
      ...relationships,
      'note annotation "Record a decision" on application',
      'note reminder "Review in November"',
      'element applicationComponent application "Order management"',
    ].join('\n'),
  );
  assert.deepEqual(model.notes, [
    { id: 'annotation', text: 'Record a decision', on: 'application' },
    { id: 'reminder', text: 'Review in November' },
  ]);
  assert.equal(model.relationships.length, 2 * relationshipTypes.length);
  assert.equal(model.elements.length, 1);
});

test('reports a note anchor that names a note instead of an element', () => {
  assert.throws(
    () => parseArchiMate('archimate-beta\nnote first "Review" on second\nnote second "Draft"'),
    (error) =>
      error instanceof ArchiMateError &&
      error.code === 'INVALID_NOTE_TARGET' &&
      error.line === 2 &&
      error.column === 24,
  );
});

test('retains composition and specialization relationships behind nested elements', () => {
  const model = parseArchiMate(
    [
      'archimate-beta',
      'nest inventory in suite via includes',
      'nest retail in inventory via specializes',
      'element applicationComponent suite "Operations suite"',
      'element applicationComponent inventory "Inventory"',
      'element applicationComponent retail "Retail inventory"',
      'relationship composition includes suite -> inventory',
      'relationship specialization specializes retail -> inventory',
    ].join('\n'),
  );
  assert.deepEqual(model.nesting, [
    { child: 'inventory', parent: 'suite', relationship: 'includes' },
    { child: 'retail', parent: 'inventory', relationship: 'specializes' },
  ]);
  assert.deepEqual(
    model.relationships.map(({ id }) => id),
    ['includes', 'specializes'],
  );
});

test('rejects invalid nesting direction, relation type, and containment cycles', () => {
  const declarations = [
    'archimate-beta',
    'element applicationComponent suite "Operations suite"',
    'element applicationComponent inventory "Inventory"',
    'relationship composition includes suite -> inventory',
    'relationship composition inverse inventory -> suite',
    'relationship association mentions suite -> inventory',
  ];
  for (const [nesting, message] of [
    [['nest suite in inventory via includes'], /does not support nesting/],
    [['nest inventory in suite via mentions'], /does not support nesting/],
    [['nest inventory in suite via missing'], /Unknown relationship/],
    [['nest suite in suite via includes'], /inside itself/],
    [['nest inventory in suite via includes', 'nest inventory in suite via includes'], /already has a nesting parent/],
    [['nest inventory in suite via includes', 'nest suite in inventory via inverse'], /cycle/],
  ]) {
    assert.throws(
      () => parseArchiMate([...declarations, ...nesting].join('\n')),
      (error) => error instanceof ArchiMateError && error.code === 'INVALID_NESTING' && message.test(error.detail),
    );
  }
});

test('connector shorthand covers every relationship type, access mode and association direction', () => {
  const connectors = Object.keys(relationshipConnectors);
  const model = parseArchiMate(
    [
      'archimate-beta',
      'element applicationComponent a "A"',
      'element dataObject b "B"',
      ...connectors.map((glyph) => 'a ' + glyph + ' b'),
    ].join('\n'),
  );

  assert.deepEqual(new Set(model.relationships.map(({ type }) => type)), new Set(relationshipTypes));
  assert.deepEqual(
    model.relationships.filter(({ type }) => type === 'access').map(({ access }) => access),
    [undefined, 'read', 'write', 'readWrite'],
  );
  assert.deepEqual(
    model.relationships.filter(({ type }) => type === 'association').map(({ directed }) => directed),
    [undefined, true],
  );
  assert.ok(model.relationships.every(({ source, target }) => source === 'a' && target === 'b'));
});

test('connector shorthand matches the long form and generates unique, stable IDs', () => {
  const model = parseArchiMate(
    [
      'archimate-beta',
      'element applicationFunction manage "Manage orders"',
      'element dataObject order "Order record"',
      'element dataObject manage__access__order "Collides with a generated ID"',
      'manage <.. order : "Reads order record"',
      'manage <.. order',
      'relationship access reads manage -> order access read label "Reads order record"',
      'manage .. order',
      'relationship access touches manage -> order access unspecified',
    ].join('\n'),
  );

  assert.deepEqual(model.relationships, [
    {
      id: 'manage__access__order_2',
      type: 'access',
      source: 'manage',
      target: 'order',
      access: 'read',
      label: 'Reads order record',
    },
    { id: 'manage__access__order_3', type: 'access', source: 'manage', target: 'order', access: 'read' },
    { id: 'reads', type: 'access', source: 'manage', target: 'order', access: 'read', label: 'Reads order record' },
    { id: 'manage__access__order_4', type: 'access', source: 'manage', target: 'order' },
    { id: 'touches', type: 'access', source: 'manage', target: 'order' },
  ]);
});

test('connector shorthand tokenizes hyphenated IDs, unspaced glyphs and metadata-like IDs', () => {
  const model = parseArchiMate(
    [
      'archimate-beta',
      'title: Orders',
      'element businessObject order-item "Order item"',
      'element businessObject o "O"',
      'element businessObject title "Title"',
      'order-item-->o',
      'o---order-item',
      'o o-- title : "contains"',
      'title-.->o',
      'element businessObject b "B"',
      'o o-- b',
      'o o--b',
      'o --> b',
      'o--> b',
    ].join('\n'),
  );

  assert.equal(model.title, 'Orders');
  assert.deepEqual(
    model.relationships.map(({ type, source, target, label }) => [type, source, target, label]),
    [
      ['serving', 'order-item', 'o', undefined],
      ['association', 'o', 'order-item', undefined],
      ['aggregation', 'o', 'title', 'contains'],
      ['influence', 'title', 'o', undefined],
      ['aggregation', 'o', 'b', undefined],
      ['aggregation', 'o', 'b', undefined],
      ['serving', 'o', 'b', undefined],
      ['serving', 'o', 'b', undefined],
    ],
  );
  assert.throws(
    () => parseArchiMate('archimate-beta\nelement businessObject o "O"\nelement businessObject b "B"\no--b'),
    { code: 'LEXICAL_ERROR', line: 4, column: 2, detail: '"--" is not a relationship connector.' },
  );
});

test('connector shorthand reports unknown endpoints and unknown glyphs at their location', () => {
  assert.throws(
    () => parseArchiMate('archimate-beta\nelement node server "Server"\nserver --> missing'),
    (error) =>
      error instanceof ArchiMateError && error.code === 'UNKNOWN_ELEMENT' && error.line === 3 && error.column === 12,
  );
  assert.throws(
    () => parseArchiMate('archimate-beta\nelement node a "A"\nelement node b "B"\na -- b'),
    (error) => error instanceof ArchiMateError && error.code === 'LEXICAL_ERROR' && error.line === 4,
  );
});

test('infers the nesting relationship when "via" is omitted, nests visually without one, and rejects ambiguity', () => {
  const declarations = [
    'archimate-beta',
    'element applicationComponent suite "Operations suite"',
    'element applicationComponent billing "Billing"',
    'suite *-- billing',
    'nest billing in suite',
  ];
  assert.deepEqual(parseArchiMate(declarations.join('\n')).nesting, [
    { child: 'billing', parent: 'suite', relationship: 'suite__composition__billing' },
  ]);
  assert.deepEqual(parseArchiMate([...declarations.slice(0, 3), 'nest billing in suite'].join('\n')).nesting, [
    { child: 'billing', parent: 'suite' },
  ]);
  assert.throws(
    () => parseArchiMate([...declarations.slice(0, 3), 'suite o-- billing', ...declarations.slice(3)].join('\n')),
    (error) =>
      error instanceof ArchiMateError && error.code === 'INVALID_NESTING' && /Several relationships/.test(error.detail),
  );
});

test('skips a leading frontmatter block and reports later errors at their file line', () => {
  const frontmatter = ['---', 'config:', '  theme: dark', '---'];
  const element = '  element applicationComponent billing "Billing"';
  assert.deepEqual(parseArchiMate([...frontmatter, 'archimate-beta', element].join('\n')).elements, [
    { id: 'billing', type: 'applicationComponent', name: 'Billing' },
  ]);
  assert.equal(parseArchiMate([...frontmatter, 'archimate-beta', element].join('\r\n')).elements.length, 1);
  assert.equal(parseArchiMate(['---', '', '---', 'archimate-beta'].join('\n')).elements.length, 0);
  assert.throws(() => parseArchiMate([...frontmatter, 'archimate-beta', element, '  billing --> missing'].join('\n')), {
    code: 'UNKNOWN_ELEMENT',
    line: 7,
    column: 15,
  });
  assert.throws(
    () => parseArchiMate([...frontmatter, 'archimate-beta', 'direction up'].join('\n'), { lineOffset: 2 }),
    { code: 'INVALID_DIRECTION', line: 8, column: 11 },
  );
});

test('recognizes frontmatter fences the way Mermaid does and keeps file line numbers', () => {
  const body = ['config:', '  theme: dark'];
  const after = ['archimate-beta', 'direction up'];
  for (const [label, lines, eol] of [
    ['trailing space on the closing fence', ['---', ...body, '--- ', ...after], '\n'],
    ['trailing whitespace on the opening fence', ['--- \t', ...body, '---', ...after], '\n'],
    ['indented fences', ['  ---', ...body, '  ---', ...after], '\n'],
    ['blank lines after the closing fence', ['---', ...body, '---', '', '', ...after], '\n'],
    ['CRLF with trailing spaces', ['--- ', ...body, '---  ', ...after], '\r\n'],
    ['bare carriage returns', ['---', ...body, '---', ...after], '\r'],
  ]) {
    const expectedLine = lines.length;
    assert.throws(
      () => parseArchiMate(lines.join(eol)),
      { code: 'INVALID_DIRECTION', line: expectedLine, column: 11 },
      label,
    );
  }
});

test('reports an unclosed frontmatter block and leaves other "---" lines to the parser', () => {
  for (const [lines, column] of [
    [['---', 'title: Orders', 'archimate-beta'], 1],
    [['---', '---', 'archimate-beta'], 1],
    [['  ---', 'title: Orders', '---', 'archimate-beta'], 3],
  ]) {
    assert.throws(() => parseArchiMate(lines.join('\n')), {
      code: 'SYNTAX_ERROR',
      line: 1,
      column,
      detail: 'The frontmatter block is missing its closing "---" line.',
    });
  }
  assert.throws(() => parseArchiMate(['--- x', 'title: Orders', '---', 'archimate-beta'].join('\n')), {
    code: 'SYNTAX_ERROR',
    line: 1,
    detail: 'Expected the "archimate-beta" diagram header.',
  });
  assert.throws(() => parseArchiMate(['----', 'title: Orders', '---', 'archimate-beta'].join('\n')), {
    code: 'LEXICAL_ERROR',
    line: 1,
  });
  assert.throws(
    () => parseArchiMate(['archimate-beta', '---', 'title: Orders', '---'].join('\n')),
    (error) => error instanceof ArchiMateError && error.line === 2,
  );
});

test('ignores one leading byte order mark without shifting line 1 columns', () => {
  assert.deepEqual(parseArchiMate('\uFEFFarchimate-beta\n  element businessRole a "A"').elements, [
    { id: 'a', type: 'businessRole', name: 'A' },
  ]);
  assert.throws(() => parseArchiMate('\uFEFFarchimate-beta x'), { code: 'SYNTAX_ERROR', line: 1, column: 16 });
  assert.throws(() => parseArchiMate('\uFEFF\uFEFFarchimate-beta'), { code: 'LEXICAL_ERROR', line: 1, column: 1 });
});

test('accepts the accDescr block form and rejects it alongside accDescr:', () => {
  const block = ['archimate-beta', '  accDescr {', '    Billing serves', '    the order clerk.  ', '  }'];
  const model = parseArchiMate([...block, '  element applicationComponent billing "Billing"'].join('\r\n'));
  assert.equal(model.accDescription, 'Billing serves\nthe order clerk.');
  assert.equal(parseArchiMate('archimate-beta\naccDescr{ One line } %% comment').accDescription, 'One line');
  assert.throws(() => parseArchiMate([...block, '  accDescr: Again'].join('\n')), {
    code: 'DUPLICATE_DECLARATION',
    line: 6,
    detail: 'accDescr is already set.',
  });
  assert.throws(() => parseArchiMate(['archimate-beta', 'accDescr: First', 'accDescr {', 'Second', '}'].join('\n')), {
    code: 'DUPLICATE_DECLARATION',
    line: 3,
    column: 1,
  });
  assert.throws(() => parseArchiMate('archimate-beta\naccDescr {\n  Unfinished'), {
    code: 'LEXICAL_ERROR',
    line: 2,
    column: 10,
    detail: 'The accDescr block is missing its closing "}".',
  });
});

test('ends metadata values at a trailing comment', () => {
  assert.equal(parseArchiMate('archimate-beta\ntitle: Foo %% bar').title, 'Foo');
  assert.equal(parseArchiMate('archimate-beta\naccTitle: Foo\t%% bar').accTitle, 'Foo');
  assert.equal(parseArchiMate('archimate-beta\ntitle: Load 100%% %% bar').title, 'Load 100%%');
  assert.equal(parseArchiMate('archimate-beta\ntitle: Say "a %% b" %% bar').title, 'Say "a %% b"');
});

test('rejects empty element names, note text and relationship labels at the quoted text', () => {
  const elements = 'archimate-beta\nelement businessRole a "A"\nelement businessRole b "B"\n';
  for (const [source, line, column, detail] of [
    ['archimate-beta\nelement businessRole a ""', 2, 24, 'Element name must not be empty.'],
    ['archimate-beta\nelement businessRole a " \\t\\n"', 2, 24, 'Element name must not be empty.'],
    [elements + 'a --> b : ""', 4, 11, 'Relationship label must not be empty. Omit the label instead.'],
    [
      elements + 'relationship serving r a -> b label " "',
      4,
      37,
      'Relationship label must not be empty. Omit the label instead.',
    ],
    ['archimate-beta\nnote n "  "', 2, 8, 'Note text must not be empty.'],
  ]) {
    assert.throws(() => parseArchiMate(source), { code: 'INVALID_TEXT', line, column, detail });
  }
  assert.equal(
    parseArchiMate('archimate-beta\nelement businessRole a "A"\ndescription a ""').elements[0].description,
    '',
  );
});

test('warns about repeated shorthand relationships without rejecting them', () => {
  const source = [
    'archimate-beta',
    'element businessRole a "A"',
    'element businessRole b "B"',
    'a --> b',
    'a --> b : "uses"',
    'relationship serving explicit a -> b',
    '  a --> b',
  ].join('\n');
  assert.equal(parseArchiMate(source).relationships.length, 4);
  const { model, diagnostics } = validateArchiMate(source);
  assert.equal(model?.relationships.length, 4);
  assert.deepEqual(diagnostics, [
    {
      severity: 'warning',
      code: 'DUPLICATE_RELATIONSHIP',
      message:
        'This relationship repeats the one on line 4. Remove the copy, or use the long form with distinct IDs if both are intended.',
      line: 7,
      column: 3,
      endLine: 7,
      endColumn: 10,
    },
  ]);
  assert.deepEqual(
    validateArchiMate(source.replace('a --> b : "uses"', 'a --> b : "uses"\na --> b : "uses"')).diagnostics.map(
      ({ line, endColumn }) => [line, endColumn],
    ),
    [
      [6, 17],
      [8, 10],
    ],
  );
});

test('replaces parser internals with plain messages and suggestions', () => {
  const element = 'archimate-beta\nelement businessRole a "A"\n';
  for (const [source, code, detail] of [
    [
      "archimate-beta\nelement businessRole a 'A'",
      'LEXICAL_ERROR',
      'Unexpected character "\'". Use double quotes for text.',
    ],
    ['archimate-beta\nelement businessRole a "A', 'LEXICAL_ERROR', 'Text is missing its closing double quote.'],
    [
      'archimate-beta\nelement businessRole a "A\\q"',
      'LEXICAL_ERROR',
      'Text contains the invalid escape sequence "\\q". Use "\\\\" for a backslash.',
    ],
    [
      'archimate-beta\nelement businessRole a "A\tB"',
      'LEXICAL_ERROR',
      'Text contains a control character. Use an escape sequence such as "\\t" instead.',
    ],
    ['archimate-beta\nelement businessRole a "A" #', 'LEXICAL_ERROR', 'Unexpected character "#".'],
    [
      'archimate-beta\nelement busnessRole a "A"',
      'UNKNOWN_ELEMENT_TYPE',
      'Unknown element type "busnessRole". Did you mean "businessRole"?',
    ],
    [
      'archimate-beta\nelement BusinessRole a "A"',
      'UNKNOWN_ELEMENT_TYPE',
      'Unknown element type "BusinessRole". Did you mean "businessRole"?',
    ],
    ['archimate-beta\nelement spaceship a "A"', 'UNKNOWN_ELEMENT_TYPE', 'Unknown element type "spaceship".'],
    [
      element + 'relationship association r a -> a label "x" directed',
      'SYNTAX_ERROR',
      '"directed" must come before "label".',
    ],
    [
      element + 'relationship access r a -> a label "x" access read',
      'SYNTAX_ERROR',
      '"access" must come before "label".',
    ],
    [
      element + 'relationship access r a -> a directed access read',
      'SYNTAX_ERROR',
      '"access" must come before "directed".',
    ],
    [
      element + 'relationship acess r a -> a',
      'UNKNOWN_RELATIONSHIP_TYPE',
      'Unknown relationship type "acess". Did you mean "access"?',
    ],
    [
      element + 'relationship access r a -> a access Read',
      'INVALID_RELATIONSHIP_PROPERTY',
      'Expected access mode read, write, readWrite, or unspecified. Did you mean "read"?',
    ],
    [
      'archimate-beta\ndirection lr',
      'INVALID_DIRECTION',
      'Expected direction TB, TD, BT, LR, or RL. Did you mean "LR"?',
    ],
    ['archimate-beta\ndirection up', 'INVALID_DIRECTION', 'Expected direction TB, TD, BT, LR, or RL.'],
    [
      'archimate-beta\nlayout framwork',
      'INVALID_LAYOUT',
      'Expected layout architecture, framework, graph, or custom. Did you mean "framework"?',
    ],
  ]) {
    assert.throws(() => parseArchiMate(source), { code, detail });
  }
});

test('validateArchiMate collects independent semantic errors with their ranges', () => {
  const source = [
    'archimate-beta',
    'element businessRole b ""',
    'element busnessRole a "A"',
    'b --> missing',
    'direction lr',
  ].join('\n');
  const { model, diagnostics } = validateArchiMate(source, { lineOffset: 1 });
  assert.equal(model, undefined);
  assert.deepEqual(
    diagnostics.map(({ severity, code, line, column, endLine, endColumn }) => [
      severity,
      code,
      line,
      column,
      endLine,
      endColumn,
    ]),
    [
      ['error', 'INVALID_TEXT', 3, 24, 3, 26],
      ['error', 'UNKNOWN_ELEMENT_TYPE', 4, 9, 4, 20],
      ['error', 'UNKNOWN_ELEMENT', 5, 7, 5, 14],
      ['error', 'INVALID_DIRECTION', 6, 11, 6, 13],
    ],
  );
  assert.throws(() => parseArchiMate(source), { code: 'UNKNOWN_ELEMENT_TYPE', line: 3 });

  const valid = validateArchiMate('archimate-beta\nelement businessRole a "A"');
  assert.deepEqual(valid.diagnostics, []);
  assert.deepEqual(valid.model, parseArchiMate('archimate-beta\nelement businessRole a "A"'));
});

test('validateArchiMate spans multi-line tokens and stops after the first syntax error', () => {
  const block = validateArchiMate('archimate-beta\naccDescr {\n  A\n}\naccDescr: B');
  assert.deepEqual(
    block.diagnostics.map(({ line, column, endLine, endColumn }) => [line, column, endLine, endColumn]),
    [[5, 1, 5, 12]],
  );
  const syntax = validateArchiMate('archimate-beta\nelement businessRole\nelement x y z');
  assert.equal(syntax.diagnostics.length, 1);
  assert.equal(syntax.diagnostics[0].code, 'SYNTAX_ERROR');
  assert.equal(syntax.model, undefined);
  const end = validateArchiMate('archimate-beta\nelement businessRole clerk').diagnostics[0];
  assert.deepEqual([end.line, end.column, end.endLine, end.endColumn], [2, 27, 2, 27]);
});

test('validateArchiMate avoids follow-on nesting errors for an invalid relationship', () => {
  const source = [
    'archimate-beta',
    'element applicationComponent suite "Suite"',
    'element applicationComponent billing "Billing"',
    'relationship compositon includes suite -> billing',
    'nest billing in suite via includes',
    'element applicationComponent other "Other"',
    'relationship composition holds suite -> ghost',
    'nest other in suite',
  ].join('\n');
  assert.deepEqual(
    validateArchiMate(source).diagnostics.map(({ code, line }) => [code, line]),
    [
      ['UNKNOWN_RELATIONSHIP_TYPE', 4],
      ['UNKNOWN_ELEMENT', 7],
    ],
  );
});

test('validateArchiMate does not repeat an unknown endpoint as a nesting error', () => {
  const source = ['archimate-beta', 'element grouping g "G"', 'g *-- missing', 'nest missing in g'].join('\n');
  assert.deepEqual(validateArchiMate(source).diagnostics, [
    {
      severity: 'error',
      code: 'UNKNOWN_ELEMENT',
      message: 'Unknown element or note "missing".',
      line: 3,
      column: 7,
      endLine: 3,
      endColumn: 14,
    },
  ]);
  assert.deepEqual(
    validateArchiMate(source.replace('nest missing in g', 'nest absent in g')).diagnostics.map(({ code, line }) => [
      code,
      line,
    ]),
    [
      ['UNKNOWN_ELEMENT', 3],
      ['INVALID_NESTING', 4],
    ],
  );
});

test('validateArchiMate does not report a rejected label as a repeated relationship', () => {
  const source = [
    'archimate-beta',
    'element businessRole a "A"',
    'element businessRole b "B"',
    'a --> b',
    'a --> b : ""',
  ].join('\n');
  assert.deepEqual(validateArchiMate(source).diagnostics, [
    {
      severity: 'error',
      code: 'INVALID_TEXT',
      message: 'Relationship label must not be empty. Omit the label instead.',
      line: 5,
      column: 11,
      endLine: 5,
      endColumn: 13,
    },
  ]);
});

test('decodes a fully quoted metadata value like other quoted text', () => {
  const metadata = (line) => parseArchiMate('archimate-beta\n' + line);
  assert.equal(metadata('title: "Load %% budget" %% comment').title, 'Load %% budget');
  assert.equal(metadata('title: "100\\u0025 \\"done\\""').title, '100% "done"');
  assert.equal(metadata('accTitle: "Say \\"a %% b\\""').accTitle, 'Say "a %% b"');
  assert.equal(metadata('title: He said "hi" twice').title, 'He said "hi" twice');
  assert.equal(metadata('title: "a" and "b"').title, '"a" and "b"');
  assert.equal(metadata('title:').title, '');
  assert.throws(() => metadata('title: ""'), {
    code: 'INVALID_TEXT',
    line: 2,
    column: 1,
    detail: 'title must not be empty.',
  });
  assert.throws(() => metadata('accDescr: "  "'), { code: 'INVALID_TEXT', detail: 'accDescr must not be empty.' });
  assert.throws(() => metadata('title: "\\u0007"'), {
    code: 'INVALID_TEXT',
    detail: 'Text contains a character that cannot be written to SVG.',
  });
});

test('an element block nests the elements declared in it, with or without a relationship', () => {
  const model = parseArchiMate(
    [
      'archimate-beta',
      'element applicationComponent suite "Suite" {',
      '  element applicationComponent billing "Billing" {',
      '    element applicationFunction invoice "Invoice"',
      '  }',
      '  element applicationComponent orders "Orders"',
      '  suite *-- orders',
      '}',
    ].join('\n'),
  );
  assert.deepEqual(
    model.elements.map(({ id }) => id),
    ['suite', 'billing', 'invoice', 'orders'],
  );
  assert.deepEqual(model.nesting, [
    { child: 'billing', parent: 'suite' },
    { child: 'orders', parent: 'suite', relationship: 'suite__composition__orders' },
    { child: 'invoice', parent: 'billing' },
  ]);

  const errors = (lines) =>
    validateArchiMate(['archimate-beta', ...lines].join('\n')).diagnostics.map(({ code, line, message }) => [
      code,
      line,
      message,
    ]);
  assert.deepEqual(errors(['element grouping g "G" {', '  element businessActor a "A"']), [
    ['SYNTAX_ERROR', 3, 'Expected "}" on its own line to close the element block.'],
  ]);
  assert.deepEqual(errors(['element grouping g "G" {', '  layout graph', '}']), [
    [
      'SYNTAX_ERROR',
      3,
      'Expected "}" or a declaration inside the element block (element, description, relationship, connector, note, nest, or click).',
    ],
  ]);
  assert.deepEqual(errors(['element grouping g "G" {', '  element businessActor a "A"', '}', 'nest a in g']), [
    ['INVALID_NESTING', 5, 'Element "a" already has a nesting parent.'],
  ]);
});

test('click attaches a link and tooltip to an element, and rejects unsafe or unknown values', () => {
  const element = 'element applicationComponent billing "Billing"';
  const model = parseArchiMate(
    ['archimate-beta', element, 'click billing href "https://example.com/billing" "Runbook" _blank'].join('\n'),
  );
  assert.deepEqual(model.elements[0].link, {
    href: 'https://example.com/billing',
    tooltip: 'Runbook',
    target: '_blank',
  });
  assert.deepEqual(
    parseArchiMate(['archimate-beta', element, 'click billing href "docs/billing.md"'].join('\n')).elements[0].link,
    {
      href: 'docs/billing.md',
    },
  );

  for (const [click, code, message] of [
    [
      'click billing href "java\\tscript:alert(1)"',
      'INVALID_LINK',
      'Link URL scheme "javascript:" is not allowed. Use http, https or mailto.',
    ],
    ['click billing href "https://example.com" _new', 'INVALID_LINK', 'Unknown link target "_new".'],
    ['click missing href "https://example.com"', 'UNKNOWN_ELEMENT', 'Link refers to an undeclared element "missing".'],
    ['click billing href ""', 'INVALID_TEXT', 'Link URL must not be empty.'],
  ]) {
    const [diagnostic] = validateArchiMate(['archimate-beta', element, click].join('\n')).diagnostics;
    assert.deepEqual([diagnostic?.code, diagnostic?.message.replace(/ Did you mean .*$/, '')], [code, message], click);
  }
});

const customLayout = (positions) => `archimate-beta
  layout custom
  element businessRole clerk "Clerk"
  element businessProcess fulfil "Fulfil"
  element applicationComponent oms "Orders" {
    element applicationComponent billing "Billing"
  }
  clerk @==> fulfil
  relationship serving serves oms -> fulfil
  positions {
${positions}
  }`;

test('reads positions and anchors in custom layout', () => {
  const { model, diagnostics } = validateArchiMate(
    customLayout(
      '    clerk at 0 0\n    fulfil at 10 0 size 9x3\n    oms at 0 8\n    billing at 1 0\n' +
        '    clerk @==> fulfil from R to L\n    serves to B',
    ),
  );
  assert.deepEqual(diagnostics, []);
  assert.equal(model.layout, 'custom');
  assert.deepEqual(model.positions, [
    { id: 'clerk', x: 0, y: 0 },
    { id: 'fulfil', x: 10, y: 0, width: 9, height: 3 },
    { id: 'oms', x: 0, y: 8 },
    { id: 'billing', x: 1, y: 0 },
  ]);
  assert.deepEqual(model.anchors, [
    { relationship: 'clerk__assignment__fulfil', source: 'R', target: 'L' },
    { relationship: 'serves', target: 'B' },
  ]);
});

test('warns about unknown, missing, ignored and crowded positions without failing', () => {
  const { model, diagnostics } = validateArchiMate(
    customLayout('    ghost at 0 0\n    clerk at 0 0\n    fulfil at 8 0\n    billing at 1 0'),
  );
  assert.ok(model);
  assert.deepEqual(
    diagnostics.map(({ severity, code, line }) => [severity, code, line]),
    [
      ['warning', 'MISSING_POSITION', 5],
      ['warning', 'UNKNOWN_POSITION_TARGET', 11],
      ['warning', 'CROWDED_POSITION', 13],
      ['warning', 'IGNORED_POSITION', 14],
    ],
  );
});

test('places nested elements without a position inside their parent without a warning', () => {
  const { diagnostics } = validateArchiMate(customLayout('    clerk at 0 0\n    fulfil at 10 0\n    oms at 0 8'));
  assert.deepEqual(diagnostics, []);
});

test('other layouts ignore positions but still reject invalid ones', () => {
  const graph = customLayout('    clerk at 0 0').replace('layout custom', 'layout graph');
  assert.deepEqual(validateArchiMate(graph).diagnostics, []);
  const errors = validateArchiMate(
    customLayout('    clerk at 0 0\n    clerk at 1 1\n    clerk from X\n    oms at 0 0 size 0x2'),
  )
    .diagnostics.filter(({ severity }) => severity === 'error')
    .map(({ code, message }) => [code, message]);
  assert.deepEqual(errors, [
    ['DUPLICATE_DECLARATION', 'Position is already set for "clerk".'],
    ['INVALID_POSITION', '"clerk" is not a relationship. Write "clerk at x y" to position it.'],
    ['INVALID_POSITION', 'Expected side T, R, B, or L.'],
    ['INVALID_POSITION', 'Size must be at least 1x1.'],
  ]);
});

test('locates every model part in the source, past a byte order mark, frontmatter and CRLF', () => {
  const source =
    '﻿' +
    [
      '---',
      'config:',
      '  theme: base',
      '---',
      'archimate-beta',
      '  layout custom',
      '  element applicationComponent crm "CRM" {',
      '    element applicationComponent orders "Orders 📦"',
      '  }',
      '  element businessRole clerk "Clerk"',
      '  description crm "Customer data"',
      '  click crm href "https://example.com" "Open" _blank',
      '  relationship access reads clerk -> crm access read label "reads"',
      '  clerk --> crm: "uses"',
      '  clerk --> orders',
      '  note hint "Check" on clerk',
      '  positions {',
      '    crm at 0 0 size 12x8',
      '    clerk at 14 0',
      '    hint at 1 1',
      '    reads from R to L',
      '    clerk --> crm to T',
      '  }',
    ].join('\r\n');
  const { model, sources, diagnostics } = validateArchiMate(source, { lineOffset: 2 });
  assert.deepEqual(
    diagnostics.filter(({ severity }) => severity === 'error'),
    [],
  );
  assert.ok(model && sources);
  const text = (span) => source.slice(span.offset, span.endOffset);

  const crm = sources.elements.get('crm');
  assert.equal(
    text(crm.statement),
    'element applicationComponent crm "CRM" {\r\n    element applicationComponent orders "Orders 📦"\r\n  }',
  );
  assert.deepEqual([text(crm.type), text(crm.id), text(crm.name)], ['applicationComponent', 'crm', '"CRM"']);
  assert.deepEqual(crm.name, {
    line: 9,
    column: 36,
    endLine: 9,
    endColumn: 41,
    offset: source.indexOf('"CRM"'),
    endOffset: source.indexOf('"CRM"') + 5,
  });
  assert.equal(text(crm.description.statement), 'description crm "Customer data"');
  assert.equal(text(crm.description.value), '"Customer data"');
  assert.deepEqual(
    [text(crm.link.statement), text(crm.link.url), text(crm.link.tooltip), text(crm.link.target)],
    ['click crm href "https://example.com" "Open" _blank', '"https://example.com"', '"Open"', '_blank'],
  );
  assert.equal(text(sources.elements.get('orders').name), '"Orders 📦"');
  assert.equal(sources.elements.get('clerk').description, undefined);

  const reads = sources.relationships.get('reads');
  assert.equal(reads.notation, 'longForm');
  assert.deepEqual(
    [text(reads.statement), text(reads.type), text(reads.id), text(reads.access), text(reads.label)],
    [
      'relationship access reads clerk -> crm access read label "reads"',
      'access',
      'reads',
      'access read',
      'label "reads"',
    ],
  );
  assert.deepEqual(
    model.relationships.map(({ id }) => id),
    ['reads', 'clerk__serving__crm', 'clerk__serving__orders'],
  );
  const uses = sources.relationships.get('clerk__serving__crm');
  assert.equal(uses.notation, 'shorthand');
  assert.deepEqual(
    [text(uses.statement), text(uses.source), text(uses.connector), text(uses.target), text(uses.label)],
    ['clerk --> crm: "uses"', 'clerk', '-->', 'crm', ': "uses"'],
  );
  assert.equal(text(sources.relationships.get('clerk__serving__orders').statement), 'clerk --> orders');
  assert.equal(sources.relationships.get('clerk__serving__orders').label, undefined);

  const hint = sources.notes.get('hint');
  assert.deepEqual(
    [text(hint.statement), text(hint.text), text(hint.on)],
    ['note hint "Check" on clerk', '"Check"', 'on clerk'],
  );

  assert.ok(text(sources.positionsBlock).startsWith('positions {'));
  assert.ok(text(sources.positionsBlock).endsWith('}'));
  const position = sources.positions.get('crm');
  assert.deepEqual(
    [text(position.statement), text(position.id), text(position.x), text(position.y), text(position.size)],
    ['crm at 0 0 size 12x8', 'crm', '0', '0', 'size 12x8'],
  );
  // The note sits on an element, so the model ignores its position, but the statement is still there to edit.
  assert.equal(
    model.positions.some(({ id }) => id === 'hint'),
    false,
  );
  assert.equal(text(sources.positions.get('hint').statement), 'hint at 1 1');
  const anchor = sources.anchors.get('reads');
  assert.deepEqual(
    [text(anchor.statement), text(anchor.from), text(anchor.to)],
    ['reads from R to L', 'from R', 'to L'],
  );
  const shorthandAnchor = sources.anchors.get('clerk__serving__crm');
  assert.deepEqual(
    [text(shorthandAnchor.statement), shorthandAnchor.from, text(shorthandAnchor.to)],
    ['clerk --> crm to T', undefined, 'to T'],
  );
  assert.equal(sources.anchors.has('clerk__serving__orders'), false);
});

test('returns sources only with a model, and without a positions block leaves its parts out', () => {
  const invalid = validateArchiMate('archimate-beta\n  element businessRole clerk ""');
  assert.equal(invalid.model, undefined);
  assert.equal(invalid.sources, undefined);

  const { sources } = validateArchiMate('archimate-beta\n  element businessRole clerk "Clerk"');
  assert.equal(sources.positionsBlock, undefined);
  assert.equal(sources.positions.size, 0);
  assert.equal(sources.anchors.size, 0);
  assert.deepEqual(sources.elements.get('clerk').statement, {
    line: 2,
    column: 3,
    endLine: 2,
    endColumn: 37,
    offset: 17,
    endOffset: 51,
  });
});

test('exports the grid geometry that positions refer to', async () => {
  const language = await import('../dist/language.js');
  assert.equal(language.gridUnit, 20);
  assert.equal(language.layoutPadding, 24);
});

test('shared models resolve forward references, descriptions and links across source files', () => {
  const inputs = Object.freeze([
    Object.freeze({
      file: 'relationships.mmd',
      source: 'archimate-model-beta\nrelationship serving supports crm -> sales',
    }),
    Object.freeze({ file: 'business.mmd', source: 'archimate-model-beta\nelement businessProcess sales "Sales"' }),
    Object.freeze({
      file: 'metadata.mmd',
      source: 'archimate-model-beta\ndescription crm "Customer records"\nclick crm href "https://example.com/crm"',
    }),
    Object.freeze({ file: 'applications.mmd', source: 'archimate-model-beta\nelement applicationComponent crm "CRM"' }),
  ]);
  const result = validateArchiMateModel(inputs);
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.model, {
    elements: [
      { id: 'sales', type: 'businessProcess', name: 'Sales' },
      {
        id: 'crm',
        type: 'applicationComponent',
        name: 'CRM',
        description: 'Customer records',
        link: { href: 'https://example.com/crm' },
      },
    ],
    relationships: [{ id: 'supports', type: 'serving', source: 'crm', target: 'sales' }],
  });
  const reversed = validateArchiMateModel(inputs.toReversed());
  assert.deepEqual(reversed.diagnostics, []);
  assert.deepEqual(reversed.model.relationships, result.model.relationships);
  assert.deepEqual(
    reversed.model.elements.toSorted((a, b) => a.id.localeCompare(b.id)),
    result.model.elements.toSorted((a, b) => a.id.localeCompare(b.id)),
  );
  assert.equal(result.sources.elements.get('crm').file, 'applications.mmd');
  assert.equal(result.sources.relationships.get('supports').file, 'relationships.mmd');
  assert.equal(result.sources.descriptions.get('crm').file, 'metadata.mmd');
  assert.equal(result.sources.links.get('crm').file, 'metadata.mmd');
});

test('shared models report duplicate IDs with both original file locations', () => {
  for (const id of ['crm', '__proto__']) {
    const inputs = [
      {
        file: 'first.mmd',
        source: 'archimate-model-beta\nelement applicationComponent ' + id + ' "CRM"',
        lineOffset: 4,
      },
      {
        file: 'second.mmd',
        source: 'archimate-model-beta\nrelationship association ' + id + ' ' + id + ' -> ' + id,
        lineOffset: 10,
      },
    ];
    const result = validateArchiMateModel(inputs);
    assert.equal(result.model, undefined);
    assert.equal(result.sources, undefined);
    const duplicate = result.diagnostics.find(({ code }) => code === 'DUPLICATE_ID');
    assert.equal(duplicate.file, 'second.mmd');
    assert.equal(duplicate.line, 12);
    assert.equal(duplicate.column, 26);
    assert.equal(duplicate.related[0].file, 'first.mmd');
    assert.equal(duplicate.related[0].line, 6);
    assert.equal(inputs[0].source.slice(duplicate.related[0].offset, duplicate.related[0].endOffset), id);
  }
  const repeatedRelationship = validateArchiMateModel([
    { file: 'elements.mmd', source: 'archimate-model-beta\nelement applicationComponent a "A"' },
    { file: 'r1.mmd', source: 'archimate-model-beta\nrelationship association r a -> a' },
    { file: 'r2.mmd', source: 'archimate-model-beta\nrelationship association r a -> a' },
  ]);
  assert.equal(repeatedRelationship.diagnostics[0].related[0].file, 'r1.mmd');
});

test('shared-model validation retains file ranges for independent semantic errors', () => {
  const result = validateArchiMateModel([
    { file: 'apps.mmd', source: 'archimate-model-beta\nelement applicationComponent crm "CRM"' },
    {
      file: 'relationships.mmd',
      source: 'archimate-model-beta\nrelationship serving broken crm -> missing',
      lineOffset: 20,
    },
    {
      file: 'metadata.mmd',
      source: 'archimate-model-beta\ndescription absent "Missing"\nclick crm href "javascript:alert(1)"',
    },
  ]);
  assert.equal(result.model, undefined);
  assert.deepEqual(
    result.diagnostics.map(({ file, line, column, code }) => ({ file, line, column, code })),
    [
      { file: 'relationships.mmd', line: 22, column: 36, code: 'UNKNOWN_ELEMENT' },
      { file: 'metadata.mmd', line: 2, column: 13, code: 'UNKNOWN_ELEMENT' },
      { file: 'metadata.mmd', line: 3, column: 16, code: 'INVALID_LINK' },
    ],
  );
});

test('model documents reject presentation, notes and element blocks', () => {
  for (const statement of [
    'direction LR',
    'layout graph',
    'title: Shared model',
    'accTitle: Model',
    'accDescr { Model }',
    'note review "Review"',
    'nest crm in suite',
    'positions {\n}',
    'element applicationComponent suite "Suite" {\n}',
    'element applicationComponent suite "Suite" {\nelement applicationComponent crm "CRM"\n}',
  ]) {
    const result = validateArchiMateModel([{ file: 'model.mmd', source: 'archimate-model-beta\n' + statement }]);
    assert.equal(result.model, undefined, statement);
    assert.ok(
      result.diagnostics.some(({ code }) => code === 'INVALID_MODEL_STATEMENT'),
      statement,
    );
    assert.ok(result.diagnostics.every(({ file }) => file === 'model.mmd'));
  }
});

test('model parsing collects primary syntax errors per file and recovers for subsequent calls', () => {
  const result = validateArchiMateModel([
    { file: 'syntax.mmd', source: 'archimate-model-beta\nelement applicationComponent', lineOffset: 5 },
    { file: 'lexical.mmd', source: 'archimate-model-beta\n#', lineOffset: 10 },
    { file: 'frontmatter.mmd', source: '---\nname: unclosed\narchimate-model-beta', lineOffset: 15 },
    { file: 'relations.mmd', source: 'archimate-model-beta\nrelationship association pending a -> b' },
  ]);
  assert.deepEqual(
    result.diagnostics.map(({ file, code, line }) => ({ file, code, line })),
    [
      { file: 'syntax.mmd', code: 'SYNTAX_ERROR', line: 7 },
      { file: 'lexical.mmd', code: 'LEXICAL_ERROR', line: 12 },
      { file: 'frontmatter.mmd', code: 'SYNTAX_ERROR', line: 16 },
    ],
  );
  assert.equal(result.model, undefined);
  assert.deepEqual(validateArchiMateModel([{ file: 'empty.mmd', source: 'archimate-model-beta' }]).model, {
    elements: [],
    relationships: [],
  });
  assert.equal(parseArchiMate('archimate-beta').elements.length, 0);
});

test('shared-model source spans slice the original BOM/frontmatter/CRLF and Unicode inputs', () => {
  const inputs = [
    {
      file: 'apps.mmd',
      lineOffset: 7,
      source:
        '\uFEFF---\r\nname: source\r\n---\r\narchimate-model-beta\r\n  element applicationComponent crm "CRM 📦" %% comment\r\n',
    },
    {
      file: 'metadata.mmd',
      lineOffset: 12,
      source:
        '\uFEFFarchimate-model-beta\r\n  description crm "Keeps \\"priority\\" customers 📦"\r\n  click crm href "https://example.com" "Runbook" _blank\r\n',
    },
    {
      file: 'relationships.mmd',
      source: 'archimate-model-beta\n  relationship association self crm -> crm label "References"',
    },
  ];
  const result = validateArchiMateModel(inputs);
  assert.deepEqual(result.diagnostics, []);
  const spans = [
    result.sources.elements.get('crm'),
    result.sources.descriptions.get('crm'),
    result.sources.links.get('crm'),
    result.sources.relationships.get('self'),
  ];
  const expected = [
    'element applicationComponent crm "CRM 📦"',
    'description crm "Keeps \\"priority\\" customers 📦"',
    'click crm href "https://example.com" "Runbook" _blank',
    'relationship association self crm -> crm label "References"',
  ];
  for (const [index, span] of spans.entries()) {
    const input = inputs.find(({ file }) => file === span.file);
    assert.equal(input.source.slice(span.offset, span.endOffset), expected[index]);
    assert.equal(span.column, 3);
  }
  assert.equal(spans[0].line, 12);
  assert.equal(spans[1].line, 14);
  assert.equal(spans[2].line, 15);
  assert.equal(result.model.elements[0].description, 'Keeps "priority" customers 📦');
});

test('explicit model identities survive label changes, file moves and source reordering', () => {
  const before = [
    { file: 'apps.mmd', source: 'archimate-model-beta\nelement applicationComponent crm "Legacy CRM"' },
    { file: 'relations.mmd', source: 'archimate-model-beta\nrelationship association refers crm -> crm' },
  ];
  const after = [
    before[1],
    { file: 'customer/apps.mmd', source: before[0].source.replace('Legacy CRM', 'Customer platform') },
  ];
  const first = validateArchiMateModel(before);
  const second = validateArchiMateModel(after);
  assert.deepEqual(first.diagnostics, []);
  assert.deepEqual(second.diagnostics, []);
  assert.deepEqual(second.model.relationships, first.model.relationships);
  assert.equal(second.model.elements[0].id, first.model.elements[0].id);
  assert.equal(second.model.elements[0].name, 'Customer platform');
  assert.equal(second.sources.elements.get('crm').file, 'customer/apps.mmd');
});

test('shared models preserve shorthand validation and source ownership without promising collision suffix stability', () => {
  const result = validateArchiMateModel([
    {
      file: 'apps.mmd',
      source:
        'archimate-model-beta\nelement applicationComponent crm "CRM"\nelement applicationComponent crm__association__crm "Reserved ID"',
    },
    { file: 'r1.mmd', source: 'archimate-model-beta\ncrm --- crm' },
    { file: 'r2.mmd', source: 'archimate-model-beta\ncrm --- crm' },
  ]);
  assert.deepEqual(
    result.model.relationships.map(({ id }) => id),
    ['crm__association__crm_2', 'crm__association__crm_3'],
  );
  assert.equal(result.sources.relationships.get('crm__association__crm_2').file, 'r1.mmd');
  assert.equal(result.sources.relationships.get('crm__association__crm_3').file, 'r2.mmd');
  assert.equal(result.diagnostics[0].code, 'DUPLICATE_RELATIONSHIP');
  assert.equal(result.diagnostics[0].file, 'r2.mmd');
  assert.equal(result.diagnostics[0].related[0].file, 'r1.mmd');
  assert.equal(result.diagnostics[0].severity, 'warning');
});

test('model and diagram entry points keep distinct headers and standalone resolution behavior', () => {
  assert.equal(validateArchiMate('archimate-model-beta').diagnostics[0].code, 'SYNTAX_ERROR');
  for (const source of ['archimate-beta', 'archimate-model-beta-extra', '']) {
    assert.equal(validateArchiMateModel([{ file: 'wrong.mmd', source }]).diagnostics[0].code, 'SYNTAX_ERROR');
  }
  assert.equal(
    parseArchiMate('archimate-beta\nelement applicationComponent archimate-model-beta "Header-shaped ID"').elements[0]
      .id,
    'archimate-model-beta',
  );
  const standalone = validateArchiMate('archimate-beta\nrelationship serving supports crm -> sales');
  assert.equal(standalone.model, undefined);
  assert.equal(standalone.diagnostics[0].code, 'UNKNOWN_ELEMENT');
  assert.deepEqual(validateArchiMateModel([]).model, { elements: [], relationships: [] });
});
