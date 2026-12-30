import { areaAndCentre } from './geometry';
import { Cell, Mosaic } from './mosaic';

const WIDTH = 900;
const HEIGHT = 800;

const cell = (id: number, part: Partial<Cell> = {}): Cell => ({
  id,
  subject: 'code',
  title: `Note number ${id}`,
  home: [(id * 0.618) % 1, (id * 0.382) % 1],
  size: 1,
  look: '',
  hovered: false,
  quote: null,
  extra: '',
  ...part,
});

/** Lay the cells out without motion, and measure what each one got. */
function layOut(cells: Cell[]) {
  const svg = () => document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const labels = cells.map(() => document.createElement('div'));
  const mosaic = new Mosaic(true);
  mosaic.resize(WIDTH, HEIGHT);
  mosaic.update(cells, cells.map(svg), labels);
  const areas = cells.map(({ id }) => areaAndCentre(mosaic.outline(id, 400) ?? []).area);
  return { mosaic, labels, areas };
}

const many = (count: number) => Array.from({ length: count }, (_, i) => cell(i + 1));

describe('Mosaic', () => {
  it('gives equal notes about equal cells that fill the map', () => {
    const { areas } = layOut(many(34));
    const mean = areas.reduce((a, b) => a + b) / areas.length;
    for (const area of areas) expect(Math.abs(area / mean - 1)).toBeLessThan(0.25);
    expect(areas.reduce((a, b) => a + b)).toBeGreaterThan(WIDTH * HEIGHT * 0.6);
  });

  it('gives a note more room when it matters more', () => {
    const cells = many(34);
    cells[4] = cell(5, { size: 4 });
    const { areas } = layOut(cells);
    const others = areas.filter((_, i) => i !== 4);
    expect(areas[4]).toBeGreaterThan(2.5 * Math.max(...others));
  });

  it('makes room for the sentence of a quoted note', () => {
    const cells = many(34);
    const text = 'Every worker reconnected at the same time, which made the outage worse.';
    cells[0] = cell(1, {
      look: 'quoted',
      quote: { text, number: 1, loose: false, pointedAt: false },
    });
    const { areas, labels } = layOut(cells);
    expect(areas[0]).toBeGreaterThan(WIDTH * HEIGHT * 0.15);
    expect(parseFloat(labels[0].style.fontSize)).toBeGreaterThan(16);
  });

  it('keeps every cell in proportion with hundreds of notes in a few clusters', () => {
    const cells = many(200).map((c) => ({
      ...c,
      home: [0.2 + 0.3 * (c.id % 3) + c.home[0] / 20, 0.5 + c.home[1] / 20] as [number, number],
      size: c.id % 9 ? 0.5 : 3,
    }));
    const { areas } = layOut(cells);
    expect(Math.min(...areas)).toBeGreaterThan(0);
    expect(Math.max(...areas)).toBeLessThan((WIDTH * HEIGHT) / 40); // the big ones should get 1/52
  });

  it('copes with one note, and with notes in the very same place', () => {
    expect(layOut(many(1)).areas[0]).toBeGreaterThan(WIDTH * HEIGHT * 0.8);
    const { areas } = layOut(many(5).map((c) => ({ ...c, home: [0.5, 0.5] })));
    expect(Math.min(...areas)).toBeGreaterThan(WIDTH * HEIGHT * 0.15);
  });

  it('gives the room of a deleted note to the others', () => {
    const cells = many(12);
    const { mosaic, labels } = layOut(cells);
    const left = cells.slice(1);
    const svg = () => document.createElementNS('http://www.w3.org/2000/svg', 'path');
    mosaic.update(left, left.map(svg), labels.slice(1));
    const area = left.reduce(
      (sum, { id }) => sum + areaAndCentre(mosaic.outline(id, 400)!).area,
      0,
    );
    expect(mosaic.outline(1, 60)).toBeNull();
    expect(area).toBeGreaterThan(WIDTH * HEIGHT * 0.75);
  });

  it('has no outline for a note it does not know', () => {
    expect(layOut(many(3)).mosaic.outline(99, 60)).toBeNull();
  });
});
