import { Box, Dot, placeLabels } from './label-layout';

const bounds = { width: 600, height: 400 };
const touch = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

describe('placeLabels', () => {
  it('never puts one label on another or outside the chart', () => {
    const dots: Dot[] = Array.from({ length: 80 }, (_, id) => ({
      id,
      x: (id * 137) % 600,
      y: (id * 71) % 400,
      width: 110,
      height: 18,
      priority: 0,
    }));
    const boxes = [...placeLabels(dots, bounds).values()];
    expect(boxes.length).toBeGreaterThan(10);
    boxes.forEach((a, i) => {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= 600 && a.y + a.height <= 400).toBe(true);
      boxes.slice(i + 1).forEach((b) => expect(touch(a, b)).toBe(false));
    });
  });

  it('gives a crowded spot to the note that matters most', () => {
    const at = (id: number, priority: number): Dot => ({
      id,
      x: 300,
      y: 200,
      width: 500,
      height: 300,
      priority,
    });
    expect([...placeLabels([at(1, 0), at(2, 5)], { width: 900, height: 400 }).keys()][0]).toBe(2);
  });

  it('keeps clear of obstacles', () => {
    const dot: Dot = { id: 1, x: 100, y: 100, width: 60, height: 20, priority: 0 };
    const wall = { x: 105, y: 80, width: 80, height: 40 };
    const box = placeLabels([dot], bounds, [wall]).get(1)!;
    expect(touch(box, wall)).toBe(false);
  });
});
