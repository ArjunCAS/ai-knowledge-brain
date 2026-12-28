import { AskEvent, Space } from './models';

/** Something the reader can act on, already worded for them. */
export class AskError extends Error {}

/**
 * Splits a server-sent event stream into events. Network chunks can end anywhere, even in the
 * middle of an event, so keep the unfinished tail for the next chunk.
 */
export class SseParser {
  private buffer = '';

  push(chunk: string): AskEvent[] {
    this.buffer += chunk;
    const blocks = this.buffer.split('\n\n');
    this.buffer = blocks.pop() ?? '';
    return blocks.flatMap((block) => {
      let name = '';
      let data = '';
      for (const line of block.split('\n')) {
        if (line.startsWith('event: ')) name = line.slice(7);
        else if (line.startsWith('data: ')) data += line.slice(6);
      }
      return name && data ? [{ name, data: JSON.parse(data) } as AskEvent] : [];
    });
  }
}

/**
 * Ask a question and yield events as they arrive.
 *
 * This uses fetch instead of EventSource on purpose. EventSource reconnects by itself when a
 * connection drops, which here would ask, and pay for, the same question again. It also cannot
 * send a POST or read the message of a 429.
 */
export async function* askStream(
  question: string,
  space: Space,
  signal: AbortSignal,
): AsyncGenerator<AskEvent> {
  let response: Response;
  try {
    response = await fetch(`/api/ask?space=${space}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: question }),
      signal,
    });
  } catch (e) {
    if (signal.aborted) return;
    throw new AskError("Can't reach the server. Check your connection, then ask again.");
  }
  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === 'string' ? body.detail : null;
    throw new AskError(detail ?? 'The server had a problem. Ask again in a minute.');
  }

  const parser = new SseParser();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let finished = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      for (const event of parser.push(value)) {
        finished ||= event.name === 'done' || event.name === 'problem';
        yield event;
      }
    }
  } catch (e) {
    if (signal.aborted) return;
    throw new AskError('The connection dropped before the answer finished. Ask again.');
  } finally {
    reader.releaseLock();
  }
  if (!finished && !signal.aborted) {
    throw new AskError('The connection dropped before the answer finished. Ask again.');
  }
}
