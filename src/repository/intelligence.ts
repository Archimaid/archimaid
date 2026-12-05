import { getElementType, relationshipTypes } from '../archimate/catalogue.js';
import type {
  ArchiMateElement,
  ArchiMateModel,
  ArchiMatePropertyValue,
  ArchiMateRelationship,
  ArchiMateSemanticModel,
} from '../archimate/model.js';

export type ArchiMateSearchHit =
  | { readonly kind: 'element'; readonly entity: ArchiMateElement }
  | { readonly kind: 'relationship'; readonly entity: ArchiMateRelationship };
export type ArchiMateSearchKind = 'element' | 'relationship' | 'all';

export interface ArchiMateModelIndex {
  readonly elementsById: ReadonlyMap<string, ArchiMateElement>;
  readonly relationshipsById: ReadonlyMap<string, ArchiMateRelationship>;
  readonly incoming: ReadonlyMap<string, readonly string[]>;
  readonly outgoing: ReadonlyMap<string, readonly string[]>;
  readonly byType: ReadonlyMap<string, readonly string[]>;
  readonly byLayer: ReadonlyMap<string, readonly string[]>;
  readonly byProperty: ReadonlyMap<string, ReadonlyMap<ArchiMatePropertyValue, readonly string[]>>;
  readonly viewsByElement: ReadonlyMap<string, readonly string[]>;
  readonly viewsByRelationship: ReadonlyMap<string, readonly string[]>;
}

export interface ArchiMateSearchOptions {
  readonly kind?: ArchiMateSearchKind;
  readonly text?: string;
  readonly type?: string;
  readonly layer?: string;
  readonly properties?: Readonly<Record<string, ArchiMatePropertyValue>>;
}

export interface ArchiMateTraversalOptions {
  readonly direction?: 'incoming' | 'outgoing' | 'both';
  readonly depth?: number;
  readonly relationshipTypes?: readonly string[];
}

export interface ArchiMateTraversalPath {
  readonly elementId: string;
  readonly elementIds: readonly string[];
  readonly relationshipIds: readonly string[];
}

export interface ArchiMateTraversalResult {
  readonly elementIds: readonly string[];
  readonly relationshipIds: readonly string[];
  readonly paths: readonly ArchiMateTraversalPath[];
}

export interface ArchiMateImpactResult extends ArchiMateTraversalResult {
  readonly viewIds: readonly string[];
}

const compare = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);
const scalarKey = (value: ArchiMatePropertyValue): string => JSON.stringify([typeof value, value]);

function append(map: Map<string, string[]>, key: string, value: string): void {
  const values = map.get(key);
  if (values) values.push(value);
  else map.set(key, [value]);
}

function sortedLists(map: ReadonlyMap<string, readonly string[]>): ReadonlyMap<string, readonly string[]> {
  return new Map(
    [...map]
      .sort(([left], [right]) => compare(left, right))
      .map(([key, values]) => [key, [...new Set(values)].sort(compare)]),
  );
}

/** Rebuild an index from validated canonical data and resolved view membership. No source data is changed. */
export function createArchiMateIndex(
  model: ArchiMateSemanticModel,
  views: ReadonlyMap<string, Pick<ArchiMateModel, 'elements' | 'relationships'>> = new Map(),
): ArchiMateModelIndex {
  const elementsById = new Map<string, ArchiMateElement>();
  const relationshipsById = new Map<string, ArchiMateRelationship>();
  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  const byType = new Map<string, string[]>();
  const byLayer = new Map<string, string[]>();
  const properties = new Map<string, Map<ArchiMatePropertyValue, string[]>>();
  const viewsByElement = new Map<string, string[]>();
  const viewsByRelationship = new Map<string, string[]>();
  const indexProperties = (id: string, values: Readonly<Record<string, ArchiMatePropertyValue>> | undefined): void => {
    for (const [key, value] of Object.entries(values ?? {}).sort(([left], [right]) => compare(left, right))) {
      if (!isScalar(value)) throw new TypeError('Invalid property value on "' + id + '".');
      let indexed = properties.get(key);
      if (!indexed) {
        indexed = new Map();
        properties.set(key, indexed);
      }
      const ids = indexed.get(value);
      if (ids) ids.push(id);
      else indexed.set(value, [id]);
    }
  };
  for (const element of [...model.elements].sort((left, right) => compare(left.id, right.id))) {
    if (elementsById.has(element.id)) throw new Error('Duplicate model ID "' + element.id + '".');
    const type = getElementType(element.type);
    if (!type) throw new Error('Unknown element type "' + element.type + '".');
    elementsById.set(element.id, element);
    incoming.set(element.id, []);
    outgoing.set(element.id, []);
    append(byType, element.type, element.id);
    append(byLayer, type.category, element.id);
    indexProperties(element.id, element.properties);
  }
  for (const relationship of [...model.relationships].sort((left, right) => compare(left.id, right.id))) {
    if (elementsById.has(relationship.id) || relationshipsById.has(relationship.id))
      throw new Error('Duplicate model ID "' + relationship.id + '".');
    if (!relationshipTypes.some((type) => type === relationship.type))
      throw new Error('Unknown relationship type "' + relationship.type + '".');
    if (!elementsById.has(relationship.source) || !elementsById.has(relationship.target))
      throw new Error('Relationship "' + relationship.id + '" has an unknown endpoint.');
    relationshipsById.set(relationship.id, relationship);
    append(outgoing, relationship.source, relationship.id);
    append(incoming, relationship.target, relationship.id);
    append(byType, relationship.type, relationship.id);
    indexProperties(relationship.id, relationship.properties);
  }
  for (const [viewId, view] of [...views].sort(([left], [right]) => compare(left, right))) {
    for (const element of view.elements) {
      if (!elementsById.has(element.id))
        throw new Error('View "' + viewId + '" includes an unknown element "' + element.id + '".');
      append(viewsByElement, element.id, viewId);
    }
    for (const relationship of view.relationships) {
      if (!relationshipsById.has(relationship.id))
        throw new Error('View "' + viewId + '" includes an unknown relationship "' + relationship.id + '".');
      append(viewsByRelationship, relationship.id, viewId);
    }
  }
  const byProperty = new Map<string, ReadonlyMap<ArchiMatePropertyValue, readonly string[]>>();
  for (const [key, values] of [...properties].sort(([left], [right]) => compare(left, right))) {
    byProperty.set(
      key,
      new Map(
        [...values]
          .sort(([left], [right]) => compare(scalarKey(left), scalarKey(right)))
          .map(([value, ids]) => [value, [...ids].sort(compare)]),
      ),
    );
  }
  return {
    elementsById,
    relationshipsById,
    incoming: sortedLists(incoming),
    outgoing: sortedLists(outgoing),
    byType: sortedLists(byType),
    byLayer: sortedLists(byLayer),
    byProperty,
    viewsByElement: sortedLists(viewsByElement),
    viewsByRelationship: sortedLists(viewsByRelationship),
  };
}

function isScalar(value: unknown): value is ArchiMatePropertyValue {
  return (
    typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))
  );
}

function validateKind(kind: string): void {
  if (!['element', 'relationship', 'all'].includes(kind))
    throw new RangeError('Search kind must be element, relationship or all.');
}

function hits(index: ArchiMateModelIndex, kind: ArchiMateSearchKind): ArchiMateSearchHit[] {
  validateKind(kind);
  const result: ArchiMateSearchHit[] = [];
  if (kind !== 'relationship')
    for (const entity of index.elementsById.values()) result.push({ kind: 'element', entity });
  if (kind !== 'element')
    for (const entity of index.relationshipsById.values()) result.push({ kind: 'relationship', entity });
  return result.sort((left, right) => compare(left.entity.id, right.entity.id) || compare(left.kind, right.kind));
}

function ownProperty(
  entity: ArchiMateElement | ArchiMateRelationship,
  key: string,
): ArchiMatePropertyValue | undefined {
  return entity.properties && Object.hasOwn(entity.properties, key) ? entity.properties[key] : undefined;
}

/** Case-insensitive text search plus exact typed filters, returned in stable identity order. */
export function searchArchiMate(
  index: ArchiMateModelIndex,
  options: ArchiMateSearchOptions = {},
): readonly ArchiMateSearchHit[] {
  const requiredProperties = Object.entries(options.properties ?? {});
  for (const [, value] of requiredProperties)
    if (!isScalar(value)) throw new TypeError('Search property filters require finite scalar values.');
  const text = options.text?.toLowerCase();
  return hits(index, options.kind ?? 'all').filter((hit) => {
    const { entity } = hit;
    if (options.type !== undefined && entity.type !== options.type) return false;
    if (
      options.layer !== undefined &&
      (hit.kind !== 'element' || getElementType(hit.entity.type)?.category !== options.layer)
    )
      return false;
    if (!requiredProperties.every(([key, value]) => ownProperty(entity, key) === value)) return false;
    if (text === undefined) return true;
    const label =
      hit.kind === 'element' ? hit.entity.name + ' ' + (hit.entity.description ?? '') : (hit.entity.label ?? '');
    return [entity.id, entity.type, label, ...Object.values(entity.properties ?? {}).map(String)]
      .join(' ')
      .toLowerCase()
      .includes(text);
  });
}

export class ArchiMateQueryError extends Error {
  constructor(
    readonly column: number,
    detail: string,
  ) {
    super('Column ' + String(column) + ': ' + detail);
    this.name = 'ArchiMateQueryError';
  }
}

type QueryToken = {
  readonly kind: 'word' | 'string' | 'number' | 'operator' | '(' | ')' | 'end';
  readonly text: string;
  readonly column: number;
};
type Operator = '=' | '!=' | '>' | '>=' | '<' | '<=' | 'contains';
type Expression =
  | {
      readonly kind: 'compare';
      readonly field: string;
      readonly operator: Operator;
      readonly value: ArchiMatePropertyValue;
    }
  | { readonly kind: 'and'; readonly left: Expression; readonly right: Expression }
  | { readonly kind: 'or'; readonly left: Expression; readonly right: Expression };

function tokenizeQuery(source: string): QueryToken[] {
  if (source.length > 16384) throw new ArchiMateQueryError(1, 'Query exceeds 16384 characters.');
  const tokens: QueryToken[] = [];
  let offset = 0;
  while (offset < source.length) {
    const character = source[offset] ?? '';
    if (/\s/u.test(character)) {
      offset++;
      continue;
    }
    const column = offset + 1;
    if (character === '(' || character === ')') {
      tokens.push({ kind: character, text: character, column });
      offset++;
      continue;
    }
    if (character === '"' || character === "'") {
      const quote = character;
      let value = '';
      let closed = false;
      offset++;
      while (offset < source.length) {
        const next = source[offset++] ?? '';
        if (next === quote) {
          closed = true;
          break;
        }
        if (next.charCodeAt(0) < 32) throw new ArchiMateQueryError(offset, 'Control character in quoted text.');
        if (next !== '\\') {
          value += next;
          continue;
        }
        const escape = source[offset++] ?? '';
        const escapes = new Map([
          ['n', '\n'],
          ['r', '\r'],
          ['t', '\t'],
          ['b', '\b'],
          ['f', '\f'],
          ['\\', '\\'],
          ['"', '"'],
          ["'", "'"],
          ['/', '/'],
        ]);
        if (escape === 'u') {
          const digits = source.slice(offset, offset + 4);
          if (!/^[\da-fA-F]{4}$/u.test(digits))
            throw new ArchiMateQueryError(offset + 1, 'Expected four Unicode escape digits.');
          value += String.fromCharCode(Number.parseInt(digits, 16));
          offset += 4;
        } else {
          const decoded = escapes.get(escape);
          if (decoded === undefined) throw new ArchiMateQueryError(offset, 'Invalid string escape.');
          value += decoded;
        }
      }
      if (!closed) throw new ArchiMateQueryError(column, 'Unclosed quoted text.');
      tokens.push({ kind: 'string', text: value, column });
      continue;
    }
    const operator = /^(?:!=|>=|<=|=|>|<)/u.exec(source.slice(offset))?.[0];
    if (operator) {
      tokens.push({ kind: 'operator', text: operator, column });
      offset += operator.length;
      continue;
    }
    const numeric = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/u.exec(source.slice(offset))?.[0];
    if (numeric) {
      tokens.push({ kind: 'number', text: numeric, column });
      offset += numeric.length;
      continue;
    }
    const word = /^[a-zA-Z_]\w*(?:[-.]\w+)*/u.exec(source.slice(offset))?.[0];
    if (word) {
      tokens.push({ kind: 'word', text: word, column });
      offset += word.length;
      continue;
    }
    throw new ArchiMateQueryError(column, 'Unexpected character ' + JSON.stringify(character) + '.');
  }
  tokens.push({ kind: 'end', text: '', column: source.length + 1 });
  return tokens;
}

function parseQuery(source: string): Expression {
  const tokens = tokenizeQuery(source);
  let cursor = 0;
  let conditions = 0;
  const current = (): QueryToken => {
    const token = tokens[cursor];
    if (!token) throw new Error('Query parser advanced past its end token.');
    return token;
  };
  const consume = (): QueryToken => {
    const token = current();
    cursor++;
    return token;
  };
  const primary = (depth: number): Expression => {
    if (depth > 64) throw new ArchiMateQueryError(current().column, 'Query nesting exceeds 64 levels.');
    if (current().kind === '(') {
      consume();
      const expression = disjunction(depth + 1);
      if (current().kind !== ')') throw new ArchiMateQueryError(current().column, 'Expected a closing parenthesis.');
      consume();
      return expression;
    }
    if (++conditions > 256) throw new ArchiMateQueryError(current().column, 'Query exceeds 256 comparisons.');
    const field = consume();
    if (
      field.kind !== 'word' ||
      (!['id', 'name', 'type', 'layer', 'kind'].includes(field.text) &&
        !/^property\.[a-zA-Z_]\w*(?:-\w+)*$/u.test(field.text))
    )
      throw new ArchiMateQueryError(field.column, 'Expected id, name, type, layer, kind or property.<key>.');
    const operator = consume();
    const supported: readonly Operator[] = ['=', '!=', '>', '>=', '<', '<=', 'contains'];
    const found = supported.find((value) => value === operator.text);
    if (found === undefined || (operator.kind !== 'operator' && operator.kind !== 'word'))
      throw new ArchiMateQueryError(operator.column, 'Expected a comparison operator.');
    const token = consume();
    let value: ArchiMatePropertyValue;
    if (token.kind === 'number') {
      value = Number(token.text);
      if (!Number.isFinite(value)) throw new ArchiMateQueryError(token.column, 'Expected a finite number.');
    } else if (token.kind === 'string') value = token.text;
    else if (token.kind === 'word') value = token.text === 'true' ? true : token.text === 'false' ? false : token.text;
    else throw new ArchiMateQueryError(token.column, 'Expected a scalar value.');
    return { kind: 'compare', field: field.text, operator: found, value };
  };
  const conjunction = (depth: number): Expression => {
    let result = primary(depth);
    while (current().kind === 'word' && current().text === 'and') {
      consume();
      result = { kind: 'and', left: result, right: primary(depth) };
    }
    return result;
  };
  const disjunction = (depth: number): Expression => {
    let result = conjunction(depth);
    while (current().kind === 'word' && current().text === 'or') {
      consume();
      result = { kind: 'or', left: result, right: conjunction(depth) };
    }
    return result;
  };
  const expression = disjunction(0);
  if (current().kind !== 'end') throw new ArchiMateQueryError(current().column, 'Unexpected trailing input.');
  return expression;
}

function fieldValue(hit: ArchiMateSearchHit, field: string): ArchiMatePropertyValue | undefined {
  if (field.startsWith('property.')) return ownProperty(hit.entity, field.slice(9));
  switch (field) {
    case 'id':
      return hit.entity.id;
    case 'type':
      return hit.entity.type;
    case 'kind':
      return hit.kind;
    case 'name':
      return hit.kind === 'element' ? hit.entity.name : hit.entity.label;
    case 'layer':
      return hit.kind === 'element' ? getElementType(hit.entity.type)?.category : undefined;
    default:
      throw new Error('Unknown parsed query field.');
  }
}

function matches(hit: ArchiMateSearchHit, expression: Expression): boolean {
  if (expression.kind === 'and') return matches(hit, expression.left) && matches(hit, expression.right);
  if (expression.kind === 'or') return matches(hit, expression.left) || matches(hit, expression.right);
  const actual = fieldValue(hit, expression.field);
  if (actual === undefined) return false;
  const expected = expression.value;
  switch (expression.operator) {
    case '=':
      return actual === expected;
    case '!=':
      return actual !== expected;
    case 'contains':
      return typeof actual === 'string' && typeof expected === 'string' && actual.includes(expected);
    case '>':
      return typeof actual === 'number' && typeof expected === 'number' && actual > expected;
    case '>=':
      return typeof actual === 'number' && typeof expected === 'number' && actual >= expected;
    case '<':
      return typeof actual === 'number' && typeof expected === 'number' && actual < expected;
    case '<=':
      return typeof actual === 'number' && typeof expected === 'number' && actual <= expected;
  }
}

/** Parse a bounded comparison language; no query text is executed as code. Missing fields never match. */
export function queryArchiMate(
  index: ArchiMateModelIndex,
  expression: string,
  options: { readonly kind?: ArchiMateSearchKind } = {},
): readonly ArchiMateSearchHit[] {
  const parsed = parseQuery(expression);
  return hits(index, options.kind ?? 'all').filter((hit) => matches(hit, parsed));
}

/** Follow declared relationships. Paths are one deterministic shortest route per reached element. */
export function traverseArchiMate(
  index: ArchiMateModelIndex,
  rootId: string,
  options: ArchiMateTraversalOptions = {},
): ArchiMateTraversalResult {
  if (!index.elementsById.has(rootId)) throw new RangeError('Unknown root element "' + rootId + '".');
  const direction = options.direction ?? 'outgoing';
  if (!['incoming', 'outgoing', 'both'].includes(direction))
    throw new RangeError('Direction must be incoming, outgoing or both.');
  if (options.depth !== undefined && (!Number.isSafeInteger(options.depth) || options.depth < 0))
    throw new RangeError('Depth must be a nonnegative safe integer.');
  const depth = options.depth ?? Infinity;
  const types = options.relationshipTypes === undefined ? undefined : new Set(options.relationshipTypes);
  if (types)
    for (const type of types)
      if (!relationshipTypes.some((candidate) => candidate === type))
        throw new RangeError('Unknown relationship type "' + type + '".');
  const levels = new Map([[rootId, 0]]);
  const parents = new Map<string, { readonly elementId: string; readonly relationshipId: string }>();
  const queue = [rootId];
  const traversed = new Set<string>();
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const id = queue[cursor];
    if (id === undefined) throw new Error('Traversal queue has an empty entry.');
    const level = levels.get(id);
    if (level === undefined) throw new Error('Traversal element has no level.');
    if (level >= depth) continue;
    const edges = new Set<string>();
    if (direction !== 'incoming') for (const edge of index.outgoing.get(id) ?? []) edges.add(edge);
    if (direction !== 'outgoing') for (const edge of index.incoming.get(id) ?? []) edges.add(edge);
    for (const edgeId of [...edges].sort(compare)) {
      const edge = index.relationshipsById.get(edgeId);
      if (!edge) throw new Error('Indexed relationship is missing.');
      if (types !== undefined && !types.has(edge.type)) continue;
      const target = edge.source === id ? edge.target : edge.source;
      traversed.add(edge.id);
      if (levels.has(target)) continue;
      levels.set(target, level + 1);
      parents.set(target, { elementId: id, relationshipId: edge.id });
      queue.push(target);
    }
  }
  const elementIds = [...levels.keys()].sort(compare);
  const paths = elementIds.map((elementId): ArchiMateTraversalPath => {
    const elementIds = [elementId];
    const relationshipIds: string[] = [];
    for (let current = elementId; current !== rootId;) {
      const parent = parents.get(current);
      if (!parent) throw new Error('Reached element has no path to the root.');
      elementIds.push(parent.elementId);
      relationshipIds.push(parent.relationshipId);
      current = parent.elementId;
    }
    return { elementId, elementIds: elementIds.reverse(), relationshipIds: relationshipIds.reverse() };
  });
  return { elementIds, relationshipIds: [...traversed].sort(compare), paths };
}

/** Reachability is model evidence, not proof of business impact; affected views contain reached identities. */
export function impactArchiMate(
  index: ArchiMateModelIndex,
  rootId: string,
  options: ArchiMateTraversalOptions = {},
): ArchiMateImpactResult {
  const reached = traverseArchiMate(index, rootId, { ...options, direction: options.direction ?? 'both' });
  const views = new Set<string>();
  for (const id of reached.elementIds) for (const view of index.viewsByElement.get(id) ?? []) views.add(view);
  for (const id of reached.relationshipIds) for (const view of index.viewsByRelationship.get(id) ?? []) views.add(view);
  return { ...reached, viewIds: [...views].sort(compare) };
}
