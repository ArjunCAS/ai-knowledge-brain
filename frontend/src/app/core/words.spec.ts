import { NoteSummary } from './models';
import { countHits, searchWords } from './words';

const note = {
  title: 'Kafka vs RabbitMQ',
  summary: 'A log that can be replayed.',
  tags: ['queues'],
} as NoteSummary;

describe('searchWords', () => {
  it('drops the small words of a question', () => {
    expect(searchWords('How do I roll back a bad release?')).toEqual([
      'roll',
      'back',
      'bad',
      'release',
    ]);
  });

  it('keeps Tamil and Hindi words in one piece', () => {
    expect(searchWords('காபி எப்படி?')).toEqual(['காபி', 'எப்படி']);
    expect(searchWords('हिन्दी में')).toEqual(['हिन्दी', 'में']);
  });
});

describe('countHits', () => {
  it('looks in the title, the summary and the tags', () => {
    expect(countHits(note, ['kafka', 'replayed', 'queues', 'redis'])).toBe(3);
  });
});
