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

/** Cut a passage around its quoted ranges, joining ranges that overlap. */
export function quoteSegments(
  text: string,
  ranges: [number, number][],
): { text: string; quoted: boolean }[] {
  const joined: [number, number][] = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    if (end <= start) continue;
    const last = joined.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else joined.push([start, end]);
  }
  const out: { text: string; quoted: boolean }[] = [];
  let at = 0;
  for (const [start, end] of joined) {
    if (start > at) out.push({ text: text.slice(at, start), quoted: false });
    out.push({ text: text.slice(start, end), quoted: true });
    at = end;
  }
  if (at < text.length) out.push({ text: text.slice(at), quoted: false });
  return out;
}
