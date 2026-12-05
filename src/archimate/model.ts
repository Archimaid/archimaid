import type { SpecifiedAccessMode } from './catalogue.js';

export type ArchiMateDirection = 'TB' | 'BT' | 'LR' | 'RL';
export type ArchiMateLayout = 'architecture' | 'framework' | 'graph' | 'custom';

// Top, right, bottom or left, as in Mermaid architecture diagrams.
export type ArchiMateSide = 'T' | 'R' | 'B' | 'L';

export type ArchiMateLinkTarget = '_blank' | '_self' | '_parent' | '_top';

export interface ArchiMateLink {
  readonly href: string;
  readonly tooltip?: string;
  readonly target?: ArchiMateLinkTarget;
}

export type ArchiMatePropertyValue = string | number | boolean;

export interface ArchiMateElement {
  readonly id: string;
  readonly type: string;
  readonly properties?: Readonly<Record<string, ArchiMatePropertyValue>>;
  readonly name: string;
  readonly description?: string;
  readonly link?: ArchiMateLink;
}

export interface ArchiMateRelationship {
  readonly id: string;
  readonly type: string;
  readonly properties?: Readonly<Record<string, ArchiMatePropertyValue>>;
  readonly source: string;
  readonly target: string;
  readonly label?: string;
  readonly access?: SpecifiedAccessMode;
  readonly directed?: boolean;
}

export interface ArchiMateNote {
  readonly id: string;
  readonly text: string;
  readonly on?: string;
}

// Without a relationship, nesting only groups the child visually inside its parent.
export interface ArchiMateNesting {
  readonly child: string;
  readonly parent: string;
  readonly relationship?: string;
}

/**
 * A pinned element or note in custom layout, in grid units from the top-left corner of the diagram,
 * or of the parent's content area for a nested element. Width and height are minimums.
 */
export interface ArchiMatePosition {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width?: number;
  readonly height?: number;
}

// The side where a relationship leaves its source or enters its target; the router chooses an omitted side.
export interface ArchiMateAnchor {
  readonly relationship: string;
  readonly source?: ArchiMateSide;
  readonly target?: ArchiMateSide;
}

/** Canonical model data, independent of any diagram's presentation. */
export interface ArchiMateSemanticModel {
  readonly elements: readonly ArchiMateElement[];
  readonly relationships: readonly ArchiMateRelationship[];
}

export interface ArchiMateModel extends ArchiMateSemanticModel {
  readonly direction: ArchiMateDirection;
  readonly layout?: ArchiMateLayout;
  readonly title?: string;
  readonly accTitle?: string;
  readonly accDescription?: string;
  readonly notes?: readonly ArchiMateNote[];
  readonly nesting?: readonly ArchiMateNesting[];
  // Read only in custom layout; other layouts ignore them.
  readonly positions?: readonly ArchiMatePosition[];
  readonly anchors?: readonly ArchiMateAnchor[];
}
