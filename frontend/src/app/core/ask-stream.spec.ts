import { AskError, askStream, SseParser } from './ask-stream';

const WIRE =
  'event: text\ndata: {"text": "Hi 🚀"}\n\nevent: done\ndata: {"found": true, "cited": []}\n\n';

function respondWith(chunks: string[], init?: ResponseInit) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(c) {
      chunks.forEach((x) => c.enqueue(encoder.encode(x)));
      c.close();
    },
  });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, init)));
}

async function collect() {
  const names: string[] = [];
  for await (const e of askStream('q', 'demo', new AbortController().signal)) names.push(e.name);
  return names;
}

afterEach(() => vi.unstubAllGlobals());

describe('SseParser', () => {
  it('gives the same events however the stream is cut', () => {
    for (let size = 1; size <= WIRE.length; size++) {
      const parser = new SseParser();
      const events = [];
      for (let i = 0; i < WIRE.length; i += size)
        events.push(...parser.push(WIRE.slice(i, i + size)));
      expect(events).toEqual([
        { name: 'text', data: { text: 'Hi 🚀' } },
        { name: 'done', data: { found: true, cited: [] } },
      ]);
    }
  });
});

describe('askStream', () => {
  it('yields events in order', async () => {
    respondWith([WIRE.slice(0, 20), WIRE.slice(20)]);
    expect(await collect()).toEqual(['text', 'done']);
  });

  it("passes on the server's own words for a rate limit", async () => {
    respondWith(['{"detail": "Wait a minute."}'], { status: 429 });
    await expect(collect()).rejects.toThrow(new AskError('Wait a minute.'));
  });

  it('notices when the stream ends too early', async () => {
    respondWith(['event: text\ndata: {"text": "Half"}\n\n']);
    await expect(collect()).rejects.toThrow('connection dropped');
  });
});
