import type { Point } from '../architectureLayout.js';
import type { ArchiMateModel } from '../../archimate/model.js';
import type { ArchiMateLogger } from '../archimateDiagram.js';
import type { ArchiMateSide } from '../../archimate/model.js';
import { bundleKind, routeArchitecture, type RouteBundle, type RoutingNode } from '../orthogonalRouter.js';
import type { Side } from '../routing/primitives.js';
import { clipCorner, overlayRoute } from './endpoints.js';
import type { LayoutGraph } from './graph.js';
import type { Placement } from './place.js';
import { type EdgeAppearance, type EdgeEndpoint } from './shared.js';

export interface RoutedEdge {
  readonly id: string;
  readonly appearance: EdgeAppearance;
  readonly points: Point[];
  readonly bundle: RouteBundle | undefined;
}

export interface RouteInputs {
  readonly model: ArchiMateModel;
  readonly graph: LayoutGraph;
  readonly placement: Placement;
  readonly parents: ReadonlyMap<string, string>;
  readonly logger: ArchiMateLogger | undefined;
}

const anchorSides = { T: 'top', R: 'right', B: 'bottom', L: 'left' } satisfies Record<ArchiMateSide, Side>;

function architectureRoutes({
  model,
  graph,
  placement,
  parents,
  logger,
}: RouteInputs): ReturnType<typeof routeArchitecture> {
  const noteHosts = new Map((model.notes ?? []).map((note) => [note.id, note.on]));
  const anchors = new Map(
    model.layout === 'custom' ? (model.anchors ?? []).map((anchor) => [anchor.relationship, anchor]) : [],
  );
  const routingNodes = new Map<string, RoutingNode>();
  for (const [key, endpoint] of placement.endpoints) {
    const parent = parents.get(noteHosts.get(key) ?? key);
    const obstacles = placement.decorations.get(key);
    routingNodes.set(key, {
      box: endpoint.box,
      ...(parent && { parent }),
      ...(obstacles && { decorations: obstacles }),
    });
  }
  return routeArchitecture(
    routingNodes,
    Array.from(graph.edges).flatMap(([edgeId, appearance]) => {
      if (appearance.overlayLane !== undefined) return [];
      const { relationship } = appearance;
      const anchor = anchors.get(relationship.id);
      // A shared trunk leaves from a side of its own choosing, so an anchored relationship runs alone.
      const bundled = !anchor && !noteHosts.has(relationship.source) && !noteHosts.has(relationship.target);
      return [
        {
          id: edgeId,
          source: relationship.source,
          target: relationship.target,
          sourceMarker: appearance.notation.start !== 'none',
          targetMarker: appearance.notation.end !== 'none',
          ...(bundled && { bundling: bundleKind(relationship) }),
          ...(anchor?.source && { sourceSide: anchorSides[anchor.source] }),
          ...(anchor?.target && { targetSide: anchorSides[anchor.target] }),
        },
      ];
    }),
    logger,
  );
}

function endpointsOf(placement: Placement, appearance: EdgeAppearance): readonly [EdgeEndpoint, EdgeEndpoint] {
  const source = placement.endpoints.get(appearance.relationship.source);
  const target = placement.endpoints.get(appearance.relationship.target);
  if (!source || !target) {
    throw new Error(`Missing positioned endpoints of relationship "${appearance.relationship.id}".`);
  }
  return [source, target];
}

// Relationships within one attached-note group run in a channel beside the host.
function overlayPoints(
  graph: LayoutGraph,
  appearance: EdgeAppearance,
  source: EdgeEndpoint,
  target: EdgeEndpoint,
): Point[] | undefined {
  const host = source.overlayHost ?? target.overlayHost;
  const laneCount =
    appearance.overlayKey === undefined ? undefined : graph.overlayLaneCounts.get(appearance.overlayKey);
  return host && laneCount && appearance.overlayLane !== undefined
    ? overlayRoute(source, target, host, (appearance.overlayLane + 1) / (laneCount + 1))
    : undefined;
}

export function routeDiagram(inputs: RouteInputs): RoutedEdge[] {
  const { graph, placement } = inputs;
  const planned = architectureRoutes(inputs);
  return Array.from(graph.edges, ([id, appearance]) => {
    const [source, target] = endpointsOf(placement, appearance);
    let points = overlayPoints(graph, appearance, source, target);
    if (!points) {
      const path = planned.routes.get(id);
      const start = path?.[0];
      const next = path?.[1];
      const end = path?.at(-1);
      const previous = path?.at(-2);
      if (!path || !start || !next || !end || !previous) {
        throw new Error(`Missing architecture route for relationship "${appearance.relationship.id}".`);
      }
      points = path.slice();
      points[0] = clipCorner(start, next, source);
      points[points.length - 1] = clipCorner(end, previous, target);
    }
    return {
      id,
      appearance,
      points,
      bundle: planned.bundles.get(id),
    };
  });
}
