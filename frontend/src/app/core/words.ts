import { NoteSummary } from './models';

const COMMON = new Set(
  (
    'a an and are as at be but by can did do does for from had has have how i if in into is it its ' +
    'made make me my not of on or should so that the their this to was what when which who why ' +
    'will with you your'
  ).split(' '),
);

/** The words worth looking for. \p{M} keeps the vowel signs of Tamil and Hindi inside their word. */
export function searchWords(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{M}\p{N}_-]+/gu) ?? [];
  return words.filter((word) => word.length > 1 && !COMMON.has(word));
}

/** How many of the words a note has in its title, summary or tags. */
export function countHits(note: NoteSummary, words: string[]): number {
  const text = `${note.title} ${note.summary ?? ''} ${note.tags.join(' ')}`.toLowerCase();
  return words.filter((word) => text.includes(word)).length;
}
