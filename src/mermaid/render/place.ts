import type { Arrangement, PlacedNode } from '../architectureLayout.js';
import type { LayoutGraph } from './graph.js';
import {
  compoundLabelInset,
  iconInset,
  iconRightInset,
  iconSize,
  noteInset,
  type EdgeEndpoint,
  type NodeAppearance,
  type NoteAppearance,
  type PositionedNode,
} from './shared.js';

export interface PlacedElement {
  readonly appearance: NodeAppearance;
  readonly box: PositionedNode;
  readonly compound: boolean;
}

export interface PlacedNote {
  readonly appearance: NoteAppearance;
  readonly box: PositionedNode;
}

export interface Placement {
  // In drawing order: containers before their members.
  readonly elements: readonly PlacedElement[];
  readonly notes: readonly PlacedNote[];
  // Visible outlines by model id, for elements and for notes.
  readonly endpoints: ReadonlyMap<string, EdgeEndpoint>;
  // Compound titles and icons, by element id, that relationships must not cross.
  readonly decorations: ReadonlyMap<string, readonly PositionedNode[]>;
}

export function placeDiagram(root: Arrangement, graph: LayoutGraph): Placement {
  const placedNodes: PlacedElement[] = [];
  const placedNotes: PlacedNote[] = [];
  const nodeBoxes = new Map<string, EdgeEndpoint>();
  function placeNodes(children: readonly PlacedNode[]): void {
    for (const node of children) {
      const { x, y: top, width, height } = node;
      const layoutBox = { x, y: top, width, height };
      const note = graph.notes.get(node.id);
      if (note) {
        placedNotes.push({ appearance: note, box: layoutBox });
        nodeBoxes.set(note.note.id, { box: layoutBox, outline: 'note' });
        continue;
      }
      const appearance = graph.nodes.get(node.id);
      if (!appearance) {
        throw new Error('Layout contains an unknown ArchiMate element.');
      }
      const box = {
        ...layoutBox,
        y: layoutBox.y + appearance.notesHeight,
        height: layoutBox.height - appearance.notesHeight,
      };
      placedNodes.push({ appearance, box, compound: Boolean(node.children?.length) });
      nodeBoxes.set(appearance.element.id, { box, outline: appearance.notation.outline });
      let y = layoutBox.y;
      for (const attached of graph.overlays.get(appearance.element.id) ?? []) {
        const position = {
          x: box.x + box.width - attached.width - noteInset,
          y,
          width: attached.width,
          height: attached.height,
        };
        placedNotes.push({ appearance: attached, box: position });
        nodeBoxes.set(attached.note.id, { box: position, outline: 'note', overlayHost: box });
        y += attached.height + noteInset;
      }
      if (node.children) placeNodes(node.children);
    }
  }
  placeNodes(root.children);
  const decorations = new Map(
    placedNodes
      .filter(({ compound }) => compound)
      .map(({ appearance: { element, label, notation }, box }) => {
        const titleBox = {
          x: box.x + (box.width - label.width) / 2,
          y: box.y + compoundLabelInset,
          width: label.width,
          height: label.height,
        };
        const iconBox = {
          x: box.x + box.width - iconRightInset(notation.outline) - iconSize,
          y: box.y + iconInset,
          width: iconSize,
          height: iconSize,
        };
        return [element.id, notation.icon?.length ? [titleBox, iconBox] : [titleBox]] as const;
      }),
  );
  return { elements: placedNodes, notes: placedNotes, endpoints: nodeBoxes, decorations };
}
