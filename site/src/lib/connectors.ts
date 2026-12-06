import { relationshipConnectors, relationshipNames, validateArchiMate } from 'archimaid/language';
import type { Layer } from './notation';

type Glyph = keyof typeof relationshipConnectors;
type LineStyle = 'solid' | 'dotted' | 'dashed';
type Start = 'none' | 'dot' | 'diamond' | 'hollowDiamond' | 'small';
type End = 'none' | 'open' | 'filled' | 'hollow' | 'small' | 'half';

interface Notation {
  readonly tint: Layer;
  readonly line: LineStyle;
  readonly start: Start;
  readonly end: End;
}

// Keyed by every connector the language accepts, so adding one to the lexer fails the site build until it has a
// drawing here.
const notations: Record<Glyph, Notation> = {
  '*--': { tint: 'strategy', line: 'solid', start: 'diamond', end: 'none' },
  'o--': { tint: 'strategy', line: 'solid', start: 'hollowDiamond', end: 'none' },
  '@==>': { tint: 'business', line: 'solid', start: 'dot', end: 'filled' },
  '..|>': { tint: 'motivation', line: 'dotted', start: 'none', end: 'hollow' },
  '-->': { tint: 'application', line: 'solid', start: 'none', end: 'open' },
  '..': { tint: 'technology', line: 'dotted', start: 'none', end: 'none' },
  '<..': { tint: 'technology', line: 'dotted', start: 'small', end: 'none' },
  '..>': { tint: 'technology', line: 'dotted', start: 'none', end: 'small' },
  '<..>': { tint: 'technology', line: 'dotted', start: 'small', end: 'small' },
  '-.->': { tint: 'motivation', line: 'dashed', start: 'none', end: 'open' },
  '---': { tint: 'composite', line: 'solid', start: 'none', end: 'none' },
  '--/': { tint: 'composite', line: 'solid', start: 'none', end: 'half' },
  '==>': { tint: 'implementation', line: 'solid', start: 'none', end: 'filled' },
  '-.=>': { tint: 'implementation', line: 'dashed', start: 'none', end: 'filled' },
  '--|>': { tint: 'application', line: 'solid', start: 'none', end: 'hollow' },
};

const accessLabels = { unspecified: undefined, read: 'read', write: 'write', readWrite: 'read/write' } as const;

export const NOTATION_WIDTH = 220;
const END_X = NOTATION_WIDTH - 6;

export interface Connector extends Notation {
  readonly glyph: Glyph;
  readonly name: string;
  readonly longForm: string;
  readonly x1: number;
  readonly x2: number;
  readonly dashArray: string | undefined;
  readonly endX: number;
}

const lineStart: Record<Start, number> = { none: 6, dot: 10, diamond: 24, hollowDiamond: 24, small: 6 };
const lineEnd: Record<End, number> = { none: END_X, open: END_X, filled: END_X - 11, hollow: END_X - 14, small: END_X, half: END_X };
const dashArrays: Record<LineStyle, string | undefined> = { solid: undefined, dotted: '1 5', dashed: '8 6' };

function connectorName(glyph: Glyph): string {
  const definition = relationshipConnectors[glyph];
  const name = relationshipNames[definition.type];
  if ('access' in definition) {
    const access = accessLabels[definition.access];
    return access ? `${name}, ${access}` : name;
  }
  if ('directed' in definition && definition.directed) return `${name}, directed`;
  return name;
}

function longForm(glyph: Glyph): string {
  const definition = relationshipConnectors[glyph];
  const base = `relationship ${definition.type} id a -> b`;
  if ('access' in definition && definition.access !== 'unspecified') return `${base} access ${definition.access}`;
  if ('directed' in definition && definition.directed) return `${base} directed`;
  return base;
}

// The page shows the long form as working syntax, so it must parse to the same relationship as the connector.
function assertLongFormMatches(glyph: Glyph, statement: string): void {
  const diagram = (relationship: string): string =>
    `archimate-beta\n  element node a "A"\n  element node b "B"\n  ${relationship}\n`;
  const short = validateArchiMate(diagram(`a ${glyph} b`)).model?.relationships[0];
  const long = validateArchiMate(diagram(statement)).model?.relationships[0];
  if (!short || !long) throw new Error(`The syntax page shows "${statement}", which no longer parses.`);
  const { id: _shortId, ...shortRest } = short;
  const { id: _longId, ...longRest } = long;
  if (JSON.stringify(shortRest) !== JSON.stringify(longRest)) {
    throw new Error(`"${statement}" no longer means the same as "a ${glyph} b".`);
  }
}

export function connector(glyph: Glyph): Connector {
  const notation = notations[glyph];
  const statement = longForm(glyph);
  assertLongFormMatches(glyph, statement);
  return {
    ...notation,
    glyph,
    name: connectorName(glyph),
    longForm: statement,
    x1: lineStart[notation.start],
    x2: lineEnd[notation.end],
    dashArray: dashArrays[notation.line],
    endX: END_X,
  };
}

export const allConnectors: readonly Connector[] = (Object.keys(relationshipConnectors) as Glyph[]).map(connector);
