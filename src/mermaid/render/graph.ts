import type { MeasuredNode } from '../architectureLayout.js';
import {
  getRelationshipNotation,
  relationshipNames,
  relationshipTypes,
  type SpecifiedAccessMode,
  type RelationshipType,
} from '../../archimate/catalogue.js';
import type { ArchiMateModel } from '../../archimate/model.js';
import type { MeasuredDiagram } from './measure.js';
import {
  headerLabelPadding,
  iconLabelGap,
  iconRightInset,
  iconSize,
  minimumElementWidth,
  minimumHeaderHeight,
  minimumNoteHeight,
  noteFold,
  noteInset,
  noteOverlap,
  plainLabelInset,
  type EdgeAppearance,
  type NodeAppearance,
  type NoteAppearance,
  type Relationship,
} from './shared.js';

function isRelationshipType(type: string): type is RelationshipType {
  return (relationshipTypes as readonly string[]).includes(type);
}

const accessModeWords = {
  read: 'read',
  write: 'write',
  readWrite: 'read and write',
} satisfies Record<SpecifiedAccessMode, string>;

function relationshipDescription(relationship: Relationship, names: ReadonlyMap<string, string>): string {
  const typeName = isRelationshipType(relationship.type) ? relationshipNames[relationship.type] : relationship.type;
  const mode = relationship.type === 'access' ? relationship.access && accessModeWords[relationship.access] : undefined;
  const qualifier = mode
    ? ` (${mode})`
    : relationship.type === 'association' && relationship.directed
      ? ' (directed)'
      : '';
  const source = names.get(relationship.source) ?? relationship.source;
  const target = names.get(relationship.target) ?? relationship.target;
  const description = `${source} — ${typeName}${qualifier} → ${target}`;
  return relationship.label ? `${description}: ${relationship.label}` : description;
}

interface LayoutNode extends MeasuredNode {
  children?: LayoutNode[];
}

interface LayoutEdge {
  readonly id: string;
  readonly sources: readonly [string];
  readonly targets: readonly [string];
}

export interface LayoutGraph {
  readonly input: { children: LayoutNode[]; edges: LayoutEdge[] };
  // Keyed by layout node id.
  readonly nodes: ReadonlyMap<string, NodeAppearance>;
  readonly notes: ReadonlyMap<string, NoteAppearance>;
  // Attached notes, keyed by the id of the element they are attached to.
  readonly overlays: ReadonlyMap<string, readonly NoteAppearance[]>;
  // Keyed by layout edge id.
  readonly edges: ReadonlyMap<string, EdgeAppearance>;
  readonly overlayLaneCounts: ReadonlyMap<string, number>;
}

interface LayoutNodes {
  readonly nodes: Map<string, NodeAppearance>;
  readonly notes: Map<string, NoteAppearance>;
  readonly overlays: Map<string, NoteAppearance[]>;
  // Layout node id by model id; an attached note shares its host's layout node.
  readonly nodeIds: Map<string, string>;
  readonly elementNodes: Map<string, LayoutNode>;
  readonly children: LayoutNode[];
}

function layoutNodes(measured: MeasuredDiagram, model: ArchiMateModel): LayoutNodes {
  const nodes = new Map<string, NodeAppearance>();
  const notes = new Map<string, NoteAppearance>();
  const overlays = new Map<string, NoteAppearance[]>();
  const nodeIds = new Map<string, string>();
  const children: LayoutNode[] = [];
  for (const [index, note] of (model.notes ?? []).entries()) {
    const label = measured.notes[index];
    if (!label) throw new Error(`The note "${note.id}" was not measured.`);
    const appearance = {
      note,
      label,
      width: Math.max(minimumElementWidth, label.width + 2 * (noteInset + noteFold)),
      height: Math.max(minimumNoteHeight, label.height + 2 * noteInset),
    };
    if (note.on !== undefined) {
      const attached = overlays.get(note.on);
      if (attached) attached.push(appearance);
      else overlays.set(note.on, [appearance]);
    } else {
      const id = `note${index}`;
      nodeIds.set(note.id, id);
      notes.set(id, appearance);
      children.push({ id, width: appearance.width, height: appearance.height });
    }
  }

  const elementNodes = new Map<string, LayoutNode>();
  for (const [index, { element, type, notation, label }] of measured.elements.entries()) {
    const internalId = `n${index}`;
    // Reserve the same space on both sides so centered labels clear the icon.
    const labelInset = notation.icon?.length
      ? iconRightInset(notation.outline) + iconSize + iconLabelGap
      : plainLabelInset;
    const attached = overlays.get(element.id) ?? [];
    const notesHeight = attached.length
      ? attached.reduce((height, note) => height + note.height, 0) + (attached.length - 1) * noteInset - noteOverlap
      : 0;
    const headerHeight = Math.max(minimumHeaderHeight, label.height + headerLabelPadding);
    const width = Math.max(
      minimumElementWidth,
      label.width + 2 * labelInset,
      ...attached.map(({ width }) => width + 2 * noteInset),
    );
    nodes.set(internalId, { element, type, notation, label, headerHeight, notesHeight });
    nodeIds.set(element.id, internalId);
    elementNodes.set(element.id, { id: internalId, width, height: headerHeight + notesHeight });
    for (const { note } of attached) nodeIds.set(note.id, internalId);
  }
  return { nodes, notes, overlays, nodeIds, elementNodes, children };
}

// Move members into their containers before arranging the hierarchy.
function nestLayoutNodes(model: ArchiMateModel, { elementNodes, children }: LayoutNodes): void {
  const nested = new Set<string>();
  for (const { parent, child } of model.nesting ?? []) {
    const container = elementNodes.get(parent);
    const member = elementNodes.get(child);
    if (!container || !member) {
      throw new Error(`Layout nodes for nesting "${child}" in "${parent}" are unavailable.`);
    }
    nested.add(member.id);
    (container.children ??= []).push(member);
  }
  for (const node of elementNodes.values()) {
    if (!nested.has(node.id)) children.push(node);
  }
}

interface LayoutEdges {
  readonly edges: Map<string, EdgeAppearance>;
  readonly overlayLaneCounts: Map<string, number>;
  readonly relationships: LayoutEdge[];
}

function layoutEdges(
  model: ArchiMateModel,
  measured: MeasuredDiagram,
  nodeIds: ReadonlyMap<string, string>,
): LayoutEdges {
  const edges = new Map<string, EdgeAppearance>();
  const overlayLaneCounts = new Map<string, number>();
  const nestingRelationships = new Set(model.nesting?.flatMap(({ relationship }) => relationship ?? []));
  const relationships: LayoutEdge[] = [];
  const endpointNames = new Map([
    ...model.elements.map(({ id, name }) => [id, name] as const),
    ...(model.notes ?? []).map(({ id, text }) => [id, text] as const),
  ]);
  for (const [index, relationship] of model.relationships.entries()) {
    if (nestingRelationships.has(relationship.id) && !relationship.label && relationship.access === undefined) {
      continue;
    }
    const source = nodeIds.get(relationship.source);
    const target = nodeIds.get(relationship.target);
    const notation = getRelationshipNotation(relationship.type, relationship.access, relationship.directed);
    if (!source || !target || !notation) {
      throw new Error(`SVG notation or endpoints for relationship "${relationship.id}" are unavailable.`);
    }

    const internalId = `e${index}`;
    const label = measured.relationshipLabels.get(relationship.id);
    const appearance: EdgeAppearance = {
      relationship,
      notation,
      label,
      accessibleName: relationshipDescription(relationship, endpointNames),
    };
    if (source === target && relationship.source !== relationship.target) {
      const host = source;
      const lane = overlayLaneCounts.get(host) ?? 0;
      appearance.overlayLane = lane;
      appearance.overlayKey = host;
      overlayLaneCounts.set(host, lane + 1);
    }
    edges.set(internalId, appearance);
    relationships.push({
      id: internalId,
      sources: [source],
      targets: [target],
    });
  }
  return { edges, overlayLaneCounts, relationships };
}

export function buildLayoutGraph(model: ArchiMateModel, measured: MeasuredDiagram): LayoutGraph {
  const placed = layoutNodes(measured, model);
  const { nodes, notes, overlays, nodeIds, children } = placed;
  nestLayoutNodes(model, placed);
  const { edges, overlayLaneCounts, relationships } = layoutEdges(model, measured, nodeIds);
  const input = {
    children,
    edges: relationships,
  };
  return { input, nodes, notes, overlays, edges, overlayLaneCounts };
}
