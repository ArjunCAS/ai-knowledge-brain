import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ChartData, Note, NoteSummary, SearchResult } from './models';
import { Session } from './session';

/** The notes of the current space. Switching space reloads both lists. */
@Injectable({ providedIn: 'root' })
export class Library {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);

  readonly notes = httpResource<NoteSummary[]>(() => `/api/items?space=${this.session.space()}`, {
    defaultValue: [],
  });
  readonly chart = httpResource<ChartData>(() => `/api/map?space=${this.session.space()}`, {
    defaultValue: { points: [], regions: [] },
  });

  search(q: string): Promise<SearchResult> {
    return firstValueFrom(
      this.http.post<SearchResult>(`/api/search?space=${this.session.space()}`, { q }),
    );
  }

  async save(note: { type: 'note' | 'url'; title?: string; content?: string; source?: string }) {
    const saved = await firstValueFrom(this.http.post<Note>('/api/items', note));
    this.reload();
    return saved;
  }

  async finish(id: number): Promise<Note> {
    const note = await firstValueFrom(this.http.post<Note>(`/api/items/${id}/finish`, {}));
    this.reload();
    return note;
  }

  async remove(id: number): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/items/${id}`));
    this.reload();
  }

  private reload(): void {
    this.notes.reload();
    this.chart.reload();
  }
}
