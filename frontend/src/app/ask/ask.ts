import { Component, computed, ElementRef, inject, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Icon } from '../core/icon';
import { Library } from '../core/library';
import { Citation, Subject } from '../core/models';
import { PlainText } from '../core/plain-text';
import { Reading } from '../core/reading';
import { Session } from '../core/session';
import { Legend } from '../notes/legend';
import { AskStore, Run } from './ask-store';
import { HowItGotThere } from './how';

const EXAMPLES: { subject: Subject; question: string }[] = [
  {
    subject: 'operations',
    question: 'Why did restarting the servers make the checkout outage worse?',
  },
  { subject: 'code', question: 'How do I roll back a bad release?' },
  { subject: 'everyday', question: "My coffee filter isn't dripping. What do I do?" },
];
const UNANSWERABLE = 'Which hotel should I book in Coonoor?';

@Component({
  selector: 'app-ask',
  imports: [FormsModule, HowItGotThere, Icon, Legend, PlainText, RouterLink],
  templateUrl: './ask.html',
  styleUrl: './ask.css',
})
export class AskPage {
  protected readonly store = inject(AskStore);
  protected readonly library = inject(Library);
  protected readonly reading = inject(Reading);
  protected readonly session = inject(Session);

  protected readonly examples = EXAMPLES;
  protected readonly unanswerable = UNANSWERABLE;
  private readonly box = viewChild.required<ElementRef<HTMLTextAreaElement>>('question');

  protected readonly hasLooseClaims = computed(() =>
    this.store.citations().some((citation) => this.isLoose(citation)),
  );

  protected ask(question: string): void {
    const q = question.trim();
    if (q.length < 2) return;
    this.reading.close();
    void this.store.ask(q);
  }

  /** Enter asks. Shift+Enter starts a new line, and Enter inside an input method picks a word. */
  protected enter(event: Event): void {
    const { shiftKey, isComposing } = event as KeyboardEvent;
    if (shiftKey || isComposing) return;
    event.preventDefault();
    if (!this.store.busy()) this.ask(this.store.draft());
  }

  protected askSomethingElse(): void {
    this.reading.close();
    this.store.clear();
    this.box().nativeElement.focus();
  }

  protected reopen(run: Run): void {
    this.reading.close();
    this.store.reopen(run);
  }

  protected isLoose(citation: Citation): boolean {
    return citation.sources.every((source) => source.weak);
  }

  /** The notes behind a claim, with the number and colour they have on the map. */
  protected notesOf(citation: Citation): { id: number; number: number; subject: string }[] {
    const ids = new Set(citation.sources.map((source) => this.store.noteOf(source)));
    return [...ids].flatMap((id) => {
      const cited = id === null ? undefined : this.store.cited().get(id);
      if (id === null || !cited) return [];
      const subject = this.library.byId().get(id)?.subject ?? 'none';
      return [{ id, number: cited.number, subject }];
    });
  }

  protected point(claim: number | null): void {
    this.store.claim.set(claim);
    if (claim !== null) this.store.pickedStage.set(null);
  }

  /** The link opens the note. This picks the sentence to show there. */
  protected markQuote(citation: Citation): void {
    const source = citation.sources[0];
    const id = this.store.noteOf(source);
    if (id !== null) this.reading.mark.set({ id, text: this.store.quoteOf(source).text });
  }
}
