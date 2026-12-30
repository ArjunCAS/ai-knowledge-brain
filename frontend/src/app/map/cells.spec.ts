import { Candidate, NoteSummary } from '../core/models';
import { makeCells, placeNotes, searchRanks, whenAnswered, whenFinding } from './cells';

const note = (id: number, title = `Note ${id}`) =>
  ({ id, title, summary: '', tags: [], subject: 'code' }) as unknown as NoteSummary;
const notes = [note(1), note(2), note(3)];

describe('placeNotes', () => {
  it('fits every note on the map, also one that has no place yet', () => {
    const points = [
      { id: 1, x: -9, y: 4, near: [] },
      { id: 2, x: 30, y: 8, near: [] },
    ];
    const places = placeNotes(notes, points);
    expect([...places.keys()].sort()).toEqual([1, 2, 3]);
    for (const place of places.values()) {
      for (const value of place) {
        expect(value).toBeGreaterThanOrEqual(0.05);
        expect(value).toBeLessThanOrEqual(0.95);
      }
    }
  });

  it('copes with a single note', () => {
    const places = placeNotes([note(1)], [{ id: 1, x: 0, y: 0, near: [] }]);
    expect(places.get(1)!.every(Number.isFinite)).toBe(true);
  });
});

describe('whenFinding', () => {
  it('grows what was found, the best one most, and greys out the rest', () => {
    const appearance = whenFinding(new Set([1, 2]), [], [2, 1]);
    expect(appearance(note(3)).look).toBe('dim');
    expect(appearance(note(2)).size!).toBeGreaterThan(appearance(note(1)).size!);
    expect(appearance(note(1)).size!).toBeGreaterThan(1);
  });
});

describe('searchRanks', () => {
  it("says a note's place in both searches, using its best passage", () => {
    const candidate = (item_id: number, meaning_rank: number | null, word_rank: number | null) =>
      ({ item_id, meaning_rank, word_rank }) as Candidate;
    const ranks = searchRanks([
      candidate(1, 1, 22),
      candidate(2, null, 3),
      candidate(1, 12, null),
      candidate(3, 11, null),
    ]);
    expect(ranks.get(1)).toBe('1st by meaning, 22nd by words');
    expect(ranks.get(2)).toBe('3rd by words');
    expect(ranks.get(3)).toBe('11th by meaning');
  });
});

describe('whenAnswered', () => {
  const quote = { text: 'Restart it.', loose: false };
  const answer = {
    stage: 'quoted' as const,
    finding: false,
    ranks: new Map([[1, '1st by meaning']]),
    read: new Set([1, 2]),
    cited: new Map([[1, { number: 1, quotes: [quote] }]]),
    pointedAt: null,
  };
  const looks = (part: object) =>
    makeCells(notes, placeNotes(notes, []), null, whenAnswered({ ...answer, ...part }));

  it('shows the sentence of a quoted note, and tells read notes from the rest', () => {
    const cells = looks({});
    expect(cells.map((cell) => cell.look)).toEqual(['quoted', 'read', 'dim']);
    expect(cells[0].quote).toMatchObject({ text: 'Restart it.', number: 1, pointedAt: false });
  });

  it('shows the sentence behind the claim you point at', () => {
    const other = { text: 'Then check the logs.', loose: false };
    const [first] = looks({ pointedAt: new Map([[1, other]]) });
    expect(first.quote).toMatchObject({ text: other.text, pointedAt: true });
    expect(looks({ pointedAt: new Map([[2, other]]) })[0].look).toBe('aside');
  });

  it('shows the shortlist with the places in both searches', () => {
    const cells = looks({ stage: 'shortlisted' });
    expect(cells.map((cell) => cell.extra)).toEqual(['1st by meaning', '', '']);
    expect(cells.map((cell) => cell.look)).toEqual(['', 'dim', 'dim']);
  });
});
