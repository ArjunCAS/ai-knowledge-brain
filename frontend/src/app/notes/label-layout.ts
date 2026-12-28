export interface Dot {
  id: number;
  x: number;
  y: number;
  /** Size of its label in pixels. */
  width: number;
  height: number;
  /** Labels with a higher priority get their place first. */
  priority: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GAP = 9; // from the dot to its label
const DOT = 5; // half the space a dot needs

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * Give each dot a spot for its label that covers no other label and no other dot, trying the
 * right side first, then left, below and above. A dot with no free spot gets none: a missing
 * label can be hovered, two labels on top of each other can't be read.
 */
export function placeLabels(
  dots: Dot[],
  bounds: { width: number; height: number },
  obstacles: Box[] = [],
): Map<number, Box> {
  const placed = new Map<number, Box>();
  const taken: Box[] = [...obstacles];
  const dotBoxes = dots.map((d) => ({
    id: d.id,
    x: d.x - DOT,
    y: d.y - DOT,
    width: 2 * DOT,
    height: 2 * DOT,
  }));

  for (const d of [...dots].sort((a, b) => b.priority - a.priority || a.id - b.id)) {
    const { width, height } = d;
    const middle = d.y - height / 2;
    const spots: [number, number][] = [
      [d.x + GAP, middle],
      [d.x - GAP - width, middle],
      [d.x - width / 2, d.y + GAP],
      [d.x - width / 2, d.y - GAP - height],
      [d.x + GAP, d.y + 2],
      [d.x + GAP, d.y - height - 2],
      [d.x - GAP - width, d.y + 2],
      [d.x - GAP - width, d.y - height - 2],
    ];
    for (const [x, y] of spots) {
      const box = { x, y, width, height };
      const inside =
        x >= 4 && y >= 4 && x + width <= bounds.width - 4 && y + height <= bounds.height - 4;
      if (!inside || taken.some((t) => overlaps(t, box))) continue;
      if (dotBoxes.some((o) => o.id !== d.id && overlaps(o, box))) continue;
      placed.set(d.id, box);
      taken.push(box);
      break;
    }
  }
  return placed;
}
