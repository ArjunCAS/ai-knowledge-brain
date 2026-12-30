import { answerSegments, keepOptionsWhole, markSentences, mergeCitations } from './segments';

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

describe('markSentences', () => {
  const text = 'One here. Two here. Three here.';

  it('marks the main sentence and the others, and keeps every character', () => {
    const pieces = markSentences(text, 'Two here.', ['Three here.', 'Two here.']);
    expect(pieces.map((p) => p.text).join('')).toBe(text);
    expect(pieces.filter((p) => p.mark)).toEqual([
      { text: 'Two here.', mark: 'main' },
      { text: 'Three here.', mark: 'other' },
    ]);
  });

  it('ignores a sentence that is empty or not in the note', () => {
    expect(markSentences(text, '', ['Four here.'])).toEqual([{ text, mark: null }]);
  });

  it('marks overlapping sentences once', () => {
    const pieces = markSentences(text, 'One here. Two here.', ['Two here.']);
    expect(pieces.filter((p) => p.mark)).toEqual([{ text: 'One here. Two here.', mark: 'main' }]);
  });
});

describe('keepOptionsWhole', () => {
  it('finds command options, but leaves ordinary hyphens alone', () => {
    const whole = (text: string) =>
      keepOptionsWhole(text)
        .filter((piece) => piece.whole)
        .map((piece) => piece.text);
    expect(whole('git revert -m 1, or git reset --hard')).toEqual(['-m', '--hard']);
    expect(whole('a well-known on-call rule')).toEqual([]);
  });
});
