import { answerSegments, mergeCitations, quoteSegments } from './segments';

const source = (n: number) => ({ n, quote_start: 0, quote_end: 1, support: 1, weak: false });

describe('answerSegments', () => {
  it('keeps every character, cited or not', () => {
    const text = 'First claim. Then second.';
    const parts = answerSegments(text, [
      { start: 0, end: 11, sources: [source(1)] },
      { start: 18, end: 24, sources: [source(2)] },
    ]);
    expect(parts.map((p) => p.text).join('')).toBe(text);
    expect(parts.map((p) => p.cite)).toEqual([0, null, 1, null]);
  });
});

describe('mergeCitations', () => {
  it('folds "[1][2]" into one claim with two sources', () => {
    const one = mergeCitations([], { start: 0, end: 5, sources: [source(1)] });
    const two = mergeCitations(one, { start: 0, end: 5, sources: [source(2), source(1)] });
    expect(two).toHaveLength(1);
    expect(two[0].sources.map((s) => s.n)).toEqual([1, 2]);
  });
});

describe('quoteSegments', () => {
  it('joins overlapping quotes', () => {
    expect(
      quoteSegments('abcdefgh', [
        [4, 6],
        [1, 3],
        [2, 5],
      ]),
    ).toEqual([
      { text: 'a', quoted: false },
      { text: 'bcdef', quoted: true },
      { text: 'gh', quoted: false },
    ]);
  });

  it('ignores an empty quote', () => {
    expect(quoteSegments('abc', [[0, 0]])).toEqual([{ text: 'abc', quoted: false }]);
  });
});
