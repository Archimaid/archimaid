import type { Point } from '../architectureLayout.js';
import { cornerRadius, layoutPadding, noteFold, noteInset, type EdgeEndpoint, type PositionedNode } from './shared.js';

export function clipCorner(point: Point, adjacent: Point, { box, outline }: EdgeEndpoint): Point {
  const horizontal = Math.abs(point.x - adjacent.x) > Math.abs(point.y - adjacent.y);
  if (outline === 'note') {
    const cornerDistance = box.x + box.width - point.x + point.y - box.y;
    const inset = Math.max(0, noteFold - cornerDistance);
    return horizontal ? { x: point.x - inset, y: point.y } : { x: point.x, y: point.y + inset };
  }
  if (outline !== 'rounded' && outline !== 'chamfered') {
    return point;
  }

  const distance = horizontal
    ? Math.min(point.y - box.y, box.y + box.height - point.y)
    : Math.min(point.x - box.x, box.x + box.width - point.x);
  const delta = Math.max(0, cornerRadius - Math.max(0, distance));
  const inset = outline === 'rounded' ? cornerRadius - Math.sqrt(cornerRadius ** 2 - delta ** 2) : delta;
  return horizontal
    ? { x: point.x + Math.sign(point.x - adjacent.x) * inset, y: point.y }
    : { x: point.x, y: point.y + Math.sign(point.y - adjacent.y) * inset };
}

export function overlayRoute(source: EdgeEndpoint, target: EdgeEndpoint, host: PositionedNode, lane: number): Point[] {
  const hostRight = host.x + host.width;
  // Attached notes end before the host's right edge. Put the channel in the layout padding.
  const channel = hostRight + noteInset + ((layoutPadding - noteInset) * lane) / 2;
  const port = ({ box, overlayHost }: EdgeEndpoint): Point => ({
    x: box.x + box.width,
    y: overlayHost
      ? box.y + box.height * (0.4 + 0.2 * lane)
      : Math.min(
          Math.max(host.y + cornerRadius + noteInset * lane, box.y + cornerRadius),
          box.y + box.height - cornerRadius,
        ),
  });
  const start = port(source);
  const end = port(target);
  return [start, { x: channel, y: start.y }, { x: channel, y: end.y }, end];
}
