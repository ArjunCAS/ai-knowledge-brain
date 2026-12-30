import { HttpClient, httpResource } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MapPoint, Note, NoteSummary, Passage } from './models';
import { Session } from './session';

/** The notes of the current space. Switching space reloads them. */
@Injectable({ providedIn: 'root' })
export class Library {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);

  private readonly items = httpResource<NoteSummary[]>(
    () => `/api/items?space=${this.session.space()}`,
  );
  private readonly map = httpResource<{ points: MapPoint[] }>(
    () => `/api/map?space=${this.session.space()}`,
  );

  readonly failed = computed(() => !!this.items.error());
  /** The notes and their places on the map arrive separately. */
  readonly ready = computed(
    () => this.items.hasValue() && (this.map.hasValue() || !!this.map.error()),
  );
  readonly notes = computed(() => (this.items.hasValue() ? this.items.value() : []));
  readonly points = computed(() => (this.map.hasValue() ? this.map.value().points : []));
  readonly byId = computed(() => new Map(this.notes().map((note) => [note.id, note])));

  /** The notes closest in meaning, by their real similarity and not by how the map drew them. */
  near(id: number): NoteSummary[] {
    const point = this.points().find((p) => p.id === id);
    return (point?.near ?? []).flatMap((other) => this.byId().get(other) ?? []);
  }

  async search(q: string): Promise<Passage[]> {
    const url = `/api/search?space=${this.session.space()}`;
    return (await firstValueFrom(this.http.post<{ results: Passage[] }>(url, { q }))).results;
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

  reload(): void {
    this.items.reload();
    this.map.reload();
  }
}
