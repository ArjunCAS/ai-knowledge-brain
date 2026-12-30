/** The shapes behind the map. Pure functions: no page, no state. */

export type Point = [x: number, y: number];
export type Polygon = Point[];

/** The part of a convex polygon where a*x + b*y <= c. The same polygon if that is all of it. */
export function clip(polygon: Polygon, a: number, b: number, c: number): Polygon {
  if (polygon.every(([x, y]) => a * x + b * y <= c)) return polygon;
  const out: Polygon = [];
  polygon.forEach((p, i) => {
    const q = polygon[(i + 1) % polygon.length];
    const dp = a * p[0] + b * p[1] - c;
    const dq = a * q[0] + b * q[1] - c;
    if (dp <= 0) out.push(p);
    if (dp < 0 !== dq < 0 && dp !== dq) {
      const t = dp / (dp - dq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  });
  return out;
}

export function areaAndCentre(polygon: Polygon): { area: number; x: number; y: number } {
  let twice = 0;
  let x = 0;
  let y = 0;
  polygon.forEach(([x0, y0], i) => {
    const [x1, y1] = polygon[(i + 1) % polygon.length];
    const cross = x0 * y1 - x1 * y0;
    twice += cross;
    x += (x0 + x1) * cross;
    y += (y0 + y1) * cross;
  });
  if (Math.abs(twice) < 1e-6) return { area: 0, x: 0, y: 0 };
  return { area: Math.abs(twice / 2), x: x / (3 * twice), y: y / (3 * twice) };
}

export interface Box {
  x: number; // the middle
  y: number;
  width: number;
  height: number;
}

/** A roomy upright box inside a convex polygon, for the text. `shape` is the width to aim for per height. */
export function roomyBox(polygon: Polygon, shape: number): Box {
  const middle = areaAndCentre(polygon);
  const { x } = middle;
  let best: Box = { x, y: middle.y, width: 0, height: 0 };
  let bestScore = 0;
  for (const shift of [0, -12, 12]) {
    const y = middle.y + shift;
    for (const ratio of [0.75, 1, 1.35, 1.8, 2.4]) {
      // Each side of the polygon allows the box to grow until a corner touches it.
      let half = Infinity;
      polygon.forEach(([x0, y0], i) => {
        const [x1, y1] = polygon[(i + 1) % polygon.length];
        const [sideX, sideY] = [x1 - x0, y1 - y0];
        const reach = Math.abs(sideY) * ratio + Math.abs(sideX);
        if (reach) half = Math.min(half, (sideX * (y - y0) - sideY * (x - x0)) / reach);
      });
      const score = half * half * ratio * (1 - 0.12 * Math.abs(Math.log(ratio / shape)));
      if (half > 0 && score > bestScore) {
        bestScore = score;
        best = { x, y, width: half * ratio * 2, height: half * 2 };
      }
    }
  }
  return best;
}

/** An outline as `count` evenly spaced points, starting at the top left, so one shape can turn into another. */
export function spread(polygon: Polygon, count: number): Polygon {
  const next = (i: number) => polygon[(i + 1) % polygon.length];
  const lengths = polygon.map((p, i) => Math.hypot(next(i)[0] - p[0], next(i)[1] - p[1]));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const out: Polygon = [];
  let side = 0;
  let before = 0; // length of the sides already passed
  for (let k = 0; k < count; k++) {
    const at = (k / count) * total;
    while (side < polygon.length - 1 && at > before + lengths[side]) before += lengths[side++];
    const t = (at - before) / (lengths[side] || 1);
    const [p, q] = [polygon[side], next(side)];
    out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
  }
  const start = out.reduce((s, p, i) => (p[0] + p[1] < out[s][0] + out[s][1] ? i : s), 0);
  return [...out.slice(start), ...out.slice(0, start)];
}

/** How many lines a text needs. `letter` is the average width of a letter, as a share of the font size. */
export function countLines(words: number[], fontSize: number, width: number, letter: number) {
  let lines = 1;
  let x = 0;
  for (const length of words) {
    const word = length * letter * fontSize;
    if (x && x + word > width) {
      lines++;
      x = 0;
    }
    x += word + letter * 0.6 * fontSize;
  }
  return lines;
}
