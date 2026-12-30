import type { CitedNote, Quote, Stage } from '../ask/ask-store';
import { Candidate, MapPoint, NoteSummary } from '../core/models';
import { countHits } from '../core/words';
import type { Point } from './geometry';
import type { Cell } from './mosaic';

/** How a note should look on the map: only what differs from an ordinary cell. */
type Appearance = Partial<Pick<Cell, 'size' | 'look' | 'extra' | 'quote'>>;

const between = (value: number) => Math.min(0.95, Math.max(0.05, value));

/** Every note's place, from 0 to 1. A note that isn't embedded yet has none, so it gets a fixed odd spot. */
export function placeNotes(notes: NoteSummary[], points: MapPoint[]): Map<number, Point> {
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  const scale = (value: number, all: number[]) => {
    const [low, high] = [Math.min(...all), Math.max(...all)];
    return between(0.05 + (0.9 * (value - low)) / (high - low || 1));
  };
  const places = new Map<number, Point>(
    points.map((p) => [p.id, [scale(p.x, xs), 1 - scale(p.y, ys)]]),
  );
  for (const { id } of notes) {
    if (!places.has(id)) places.set(id, [between((id * 0.618) % 1), between((id * 0.382) % 1)]);
  }
  return places;
}

export function makeCells(
  notes: NoteSummary[],
  places: Map<number, Point>,
  hovered: number | null,
  appearanceOf: (note: NoteSummary) => Appearance,
): Cell[] {
  return notes.map((note) => {
    const { size = 1, look = '', extra = '', quote = null } = appearanceOf(note);
    return {
      id: note.id,
      subject: note.subject ?? 'none',
      title: note.title,
      home: places.get(note.id)!,
      size: size + (hovered === note.id ? 1.1 : 0),
      hovered: hovered === note.id,
      look,
      extra,
      quote,
    };
  });
}

/** While looking for notes: the ones that fit grow, the others go grey. */
export function whenFinding(
  shown: Set<number>,
  words: string[],
  ranking: number[],
): (note: NoteSummary) => Appearance {
  return (note) => {
    if (!shown.has(note.id)) return { size: 0.5, look: 'dim' };
    const rank = ranking.indexOf(note.id);
    const fit = rank >= 0 ? 3 - 0.4 * rank : words.length ? countHits(note, words) : 1;
    return { size: 1.7 + 0.6 * Math.max(0, Math.min(3, fit)) };
  };
}

const ordinal = (n: number) => {
  const last = n % 100 > 10 && n % 100 < 14 ? 0 : n % 10;
  return n + (['th', 'st', 'nd', 'rd'][last] ?? 'th');
};

/** Each note's best place in the two searches, in words. */
export function searchRanks(candidates: Candidate[]): Map<number, string> {
  const ranks = new Map<number, string>();
  for (const { item_id, meaning_rank, word_rank } of candidates) {
    if (ranks.has(item_id)) continue; // candidates are sorted, so the first one is the best
    const places = [
      meaning_rank ? `${ordinal(meaning_rank)} by meaning` : '',
      word_rank ? `${ordinal(word_rank)} by words` : '',
    ];
    ranks.set(item_id, places.filter(Boolean).join(', '));
  }
  return ranks;
}

/** With an answer on the page: the notes of one step stand out, and quoted ones show their sentence. */
export function whenAnswered(answer: {
  stage: Stage;
  finding: boolean;
  ranks: Map<number, string>;
  read: Set<number>;
  cited: Map<number, CitedNote>;
  /** The sentences behind the claim being pointed at, by note. */
  pointedAt: Map<number, Quote> | null;
}): (note: NoteSummary) => Appearance {
  const { stage, finding, ranks, read, cited, pointedAt } = answer;
  return ({ id }) => {
    switch (stage) {
      case 'compared':
        return { look: finding ? 'asking' : '' };
      case 'shortlisted':
        return ranks.has(id) ? { size: 2.8, extra: ranks.get(id) } : { size: 0.4, look: 'dim' };
      case 'read':
        return read.has(id) ? { size: 3.4 } : { size: 0.5, look: 'dim' };
      case 'quoted': {
        const note = cited.get(id);
        if (!note) return read.has(id) ? { size: 1.5, look: 'read' } : { size: 0.8, look: 'dim' };
        const mine = pointedAt?.get(id);
        return {
          look: pointedAt && !mine ? 'aside' : 'quoted',
          quote: { ...(mine ?? note.quotes[0]), number: note.number, pointedAt: !!mine },
        };
      }
    }
  };
}
