import { DecimalPipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import { Component } from '@angular/core';
import { OperationStats } from '../core/models';

const NAMES: Record<string, string> = {
  answer: 'Writing answers',
  embed: 'Embedding notes',
  embed_query: 'Embedding questions',
  enrich: 'Summaries and tags',
};

@Component({
  selector: 'app-usage',
  imports: [DecimalPipe],
  templateUrl: './usage.html',
  styleUrl: './usage.css',
})
export class UsagePage {
  protected readonly stats = httpResource<{ by_operation: OperationStats[] }>(() => '/api/stats');

  protected name(operation: string): string {
    return NAMES[operation] ?? operation;
  }
}
