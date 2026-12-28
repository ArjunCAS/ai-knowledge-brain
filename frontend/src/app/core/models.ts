/** Shapes the API sends. They mirror backend/app/models.py and answering.py. */

export type Space = 'demo' | 'private';

export interface NoteSummary {
  id: number;
  type: 'note' | 'url';
  title: string;
  source: string | null;
  summary: string | null;
  tags: string[];
  status: 'ready' | 'pending';
  created_at: string;
}

export interface Note extends NoteSummary {
  content: string;
}

/** A slice of a note. */
export interface Passage {
  chunk_id: number;
  item_id: number;
  title: string;
  text: string;
  similarity: number | null;
  meaning_rank: number | null;
  word_rank: number | null;
}

/** A passage the model was given, numbered the way the model cites it. */
export interface ReadPassage extends Passage {
  n: number;
}

export interface CitedSource {
  n: number;
  quote_start: number;
  quote_end: number;
  support: number;
  weak: boolean;
}

/** answer.slice(start, end) is a claim, backed by these sources. */
export interface Citation {
  start: number;
  end: number;
  sources: CitedSource[];
}

export interface Candidate {
  chunk_id: number;
  item_id: number;
  title: string;
  similarity: number | null;
  meaning_rank: number | null;
  word_rank: number | null;
  read: boolean;
}

export interface Trace {
  model: string;
  embed_ms: number;
  search_ms: number;
  first_token_ms?: number | null;
  answer_ms?: number | null;
  total_ms: number;
  input_tokens?: number | null;
  output_tokens?: number | null;
  thinking_tokens?: number | null;
  candidates: Candidate[];
}

export type AskEvent =
  | { name: 'passages'; data: { passages: ReadPassage[] } }
  | { name: 'text'; data: { text: string } }
  | { name: 'cite'; data: Citation }
  | { name: 'trace'; data: Trace }
  | { name: 'done'; data: { found: boolean; cited: number[] } }
  | { name: 'problem'; data: { message: string } };

export interface Point {
  x: number;
  y: number;
}

export interface ChartData {
  points: (Point & { id: number; title: string })[];
  regions: (Point & { label: string })[];
}

export interface SearchResult {
  results: Passage[];
  pin: Point | null;
}

export interface OperationStats {
  operation: string;
  calls: number;
  errors: number;
  avg_latency_ms: number | null;
  p95_latency_ms: number | null;
  avg_first_token_ms: number | null;
  input_tokens: number;
  output_tokens: number;
  thinking_tokens: number;
}
