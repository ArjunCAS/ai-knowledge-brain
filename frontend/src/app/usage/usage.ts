import { httpResource } from '@angular/common/http';
import { Component, computed } from '@angular/core';
import { OperationStats } from '../core/models';

const JOBS: Record<string, string> = {
  answer: 'Answers',
  embed_query: 'Reading questions',
  enrich: 'Summaries',
  embed: 'Placing notes',
};

const count = (n: number) => n.toLocaleString('en');
const time = (ms: number | null) => (ms === null ? '' : `${(ms / 1000).toFixed(1)} s`);

const ROWS: { name: string; value: (s: OperationStats) => string; bad?: true }[] = [
  { name: 'Calls', value: (s) => count(s.calls) },
  { name: 'Failed', value: (s) => count(s.errors), bad: true },
  { name: 'Average time', value: (s) => time(s.avg_latency_ms) },
  { name: 'Slowest 5% took over', value: (s) => time(s.p95_latency_ms) },
  { name: 'First word after', value: (s) => time(s.avg_first_token_ms) },
  { name: 'Tokens read', value: (s) => (s.input_tokens ? count(s.input_tokens) : '') },
  {
    name: 'Tokens written',
    value: (s) => (s.output_tokens ? count(s.output_tokens + s.thinking_tokens) : ''),
  },
];

@Component({
  selector: 'app-usage',
  templateUrl: './usage.html',
  styleUrl: './usage.css',
})
export class UsagePage {
  protected readonly stats = httpResource<{ by_operation: OperationStats[] }>(() => '/api/stats');
  private readonly jobs = computed(() =>
    this.stats.hasValue() ? this.stats.value().by_operation : [],
  );
  protected readonly names = computed(() =>
    this.jobs().map((job) => JOBS[job.operation] ?? job.operation),
  );
  protected readonly rows = computed(() =>
    ROWS.map((row) => ({
      name: row.name,
      values: this.jobs().map(row.value),
      bad: this.jobs().map((job) => !!row.bad && job.errors > 0),
    })),
  );
}
