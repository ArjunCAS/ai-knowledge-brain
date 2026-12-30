import { Citation } from './models';

export interface Segment {
  text: string;
  /** Index into the citations, or null for plain text. */
  cite: number | null;
}

/** Cut the answer into plain and cited pieces, in reading order. */
export function answerSegments(text: string, citations: Citation[]): Segment[] {
  const out: Segment[] = [];
  let at = 0;
  citations.forEach((c, i) => {
    if (c.start < at || c.end <= c.start) return; // "[1][2]" sends the same claim twice; see mergeCitations
    if (c.start > at) out.push({ text: text.slice(at, c.start), cite: null });
    out.push({ text: text.slice(c.start, c.end), cite: i });
    at = c.end;
  });
  if (at < text.length) out.push({ text: text.slice(at), cite: null });
  return out;
}

/** Add a citation, folding it into the last one when both mark the same claim. */
export function mergeCitations(all: Citation[], next: Citation): Citation[] {
  const last = all.at(-1);
  if (last && last.start === next.start && last.end === next.end) {
    const known = new Set(last.sources.map((s) => s.n));
    const sources = [...last.sources, ...next.sources.filter((s) => !known.has(s.n))];
    return [...all.slice(0, -1), { ...last, sources }];
  }
  return [...all, next];
}

export interface MarkedPiece {
  text: string;
  mark: 'main' | 'other' | null;
}

/** Cut a note around the sentences to mark: the one the reader came for, and the others that were used. */
export function markSentences(text: string, main: string, others: string[]): MarkedPiece[] {
  const ranges: { start: number; end: number; mark: 'main' | 'other' }[] = [];
  for (const [n, quote] of [main, ...others].entries()) {
    const start = quote ? text.indexOf(quote) : -1;
    const end = start + quote.length;
    if (start < 0 || ranges.some((r) => start < r.end && r.start < end)) continue;
    ranges.push({ start, end, mark: n === 0 ? 'main' : 'other' });
  }
  ranges.sort((a, b) => a.start - b.start);

  const out: MarkedPiece[] = [];
  let at = 0;
  for (const { start, end, mark } of ranges) {
    if (start > at) out.push({ text: text.slice(at, start), mark: null });
    out.push({ text: text.slice(start, end), mark });
    at = end;
  }
  if (at < text.length) out.push({ text: text.slice(at), mark: null });
  return out;
}

/** Cut text around command options, so "-m" or "--force" never breaks after its dash. */
export function keepOptionsWhole(text: string): { text: string; whole: boolean }[] {
  return text
    .split(/(?<=^|\s)(--?[a-z][\w-]*)/i)
    .map((piece, i) => ({ text: piece, whole: i % 2 === 1 }))
    .filter((piece) => piece.text);
}
