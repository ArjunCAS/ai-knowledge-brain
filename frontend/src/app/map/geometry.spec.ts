import { areaAndCentre, clip, countLines, Polygon, roomyBox, spread } from './geometry';

const square: Polygon = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
];

describe('clip', () => {
  it('cuts a square in half', () => {
    expect(areaAndCentre(clip(square, 1, 0, 50))).toEqual({ area: 5000, x: 25, y: 50 });
  });

  it('leaves nothing when everything is on the wrong side', () => {
    expect(clip(square, 1, 0, -1)).toEqual([]);
  });

  it('changes nothing when everything is on the right side', () => {
    expect(clip(square, 1, 0, 200)).toEqual(square);
  });
});

describe('roomyBox', () => {
  it('stays inside the shape', () => {
    const triangle: Polygon = [
      [0, 0],
      [300, 0],
      [0, 200],
    ];
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x / 300 + y / 200 <= 1.0001;
    const { x, y, width, height } = roomyBox(triangle, 1.25);
    expect(width * height).toBeGreaterThan(8000); // of 30,000. Text sits near the middle, not in a corner
    for (const sx of [-0.5, 0.5]) {
      for (const sy of [-0.5, 0.5]) {
        expect(inside(x + sx * width, y + sy * height)).toBe(true);
      }
    }
  });
});

describe('spread', () => {
  it('walks around the outline in even steps, from the top left', () => {
    const points = spread(square, 8);
    expect(points).toHaveLength(8);
    expect(points[0]).toEqual([0, 0]);
    points.forEach(([x, y], i) => {
      const [nextX, nextY] = points[(i + 1) % 8];
      expect(Math.hypot(nextX - x, nextY - y)).toBeCloseTo(50);
    });
  });
});

describe('countLines', () => {
  it('breaks where the next word no longer fits', () => {
    expect(countLines([5, 5, 5], 10, 100, 0.5)).toBe(1);
    expect(countLines([5, 5, 5], 10, 60, 0.5)).toBe(2);
    expect(countLines([5, 5, 5], 10, 30, 0.5)).toBe(3);
  });
});
