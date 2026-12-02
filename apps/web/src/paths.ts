import type { ViewMode } from "./viewMode.ts";

/** A polyline with its corners rounded off (radius r, smaller where a segment is short). */
export function roundedPath(points: [number, number][], r = 6): string {
  if (points.length < 3) return points.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
  let d = `M${points[0]![0]} ${points[0]![1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i - 1]!;
    const [x, y] = points[i]!;
    const [nx, ny] = points[i + 1]!;
    const inLen = Math.hypot(x - px, y - py);
    const outLen = Math.hypot(nx - x, ny - y);
    const rr = Math.min(r, inLen / 2, outLen / 2);
    const ax = x - ((x - px) / (inLen || 1)) * rr;
    const ay = y - ((y - py) / (inLen || 1)) * rr;
    const bx = x + ((nx - x) / (outLen || 1)) * rr;
    const by = y + ((ny - y) / (outLen || 1)) * rr;
    d += ` L${ax} ${ay} Q${x} ${y} ${bx} ${by}`;
  }
  const [lx, ly] = points.at(-1)!;
  return `${d} L${lx} ${ly}`;
}

/**
 * The SVG path for an edge. In plan view an edge between neighbouring columns is one smooth curve through the gap,
 * and a longer route keeps its path along the gaps between rows with softer corners.
 */
export function edgePath(points: [number, number][], view: ViewMode): string {
  if (view !== "nodes") return roundedPath(points);
  if (points.length === 4 && points[1]![0] === points[2]![0]) {
    const [[x0, y0], [xm], , [x1, y1]] = points as [[number, number], [number, number], [number, number], [number, number]];
    return `M${x0} ${y0} C${xm} ${y0} ${xm} ${y1} ${x1} ${y1}`;
  }
  return roundedPath(points, 14);
}
