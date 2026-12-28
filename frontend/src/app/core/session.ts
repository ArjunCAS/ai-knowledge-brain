import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Space } from './models';

interface SessionInfo {
  signed_in: boolean;
  private_enabled: boolean;
}

/** The server's own message when there is one, otherwise something a person can act on. */
export function messageFrom(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (typeof error.error?.detail === 'string') return error.error.detail;
    if (error.status === 0) return "Can't reach the server. Check your connection and try again.";
  }
  return 'The server had a problem. Try again in a minute.';
}

/** Who is here, and which notes they are looking at. */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly http = inject(HttpClient);
  private readonly info = signal<SessionInfo>({ signed_in: false, private_enabled: false });

  readonly signedIn = computed(() => this.info().signed_in);
  readonly privateEnabled = computed(() => this.info().private_enabled);
  readonly space = signal<Space>('demo');
  readonly isPrivate = computed(() => this.space() === 'private');

  async load(): Promise<void> {
    try {
      this.apply(await firstValueFrom(this.http.get<SessionInfo>('/api/session')));
    } catch {
      // Without a server the pages show their own errors; the shell should still appear.
    }
  }

  async signIn(passcode: string): Promise<void> {
    this.apply(await firstValueFrom(this.http.post<SessionInfo>('/api/session', { passcode })));
  }

  async signOut(): Promise<void> {
    this.apply(await firstValueFrom(this.http.delete<SessionInfo>('/api/session')));
  }

  private apply(info: SessionInfo): void {
    this.info.set(info);
    this.space.set(info.signed_in ? 'private' : 'demo');
  }
}
