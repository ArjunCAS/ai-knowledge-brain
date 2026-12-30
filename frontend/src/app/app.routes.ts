import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { AskPage } from './ask/ask';
import { Session } from './core/session';

const ownerOnly = () => inject(Session).signedIn() || inject(Router).createUrlTree(['/']);

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: AskPage, title: 'Ask | Knowledge Brain' },
  {
    path: 'notes',
    title: 'Notes | Knowledge Brain',
    loadComponent: () => import('./notes/notes').then((m) => m.NotesPage),
  },
  {
    // The address notes used to have. An open note is now ?note=12 on whichever page it was opened from.
    path: 'notes/:id',
    redirectTo: ({ params }) =>
      inject(Router).createUrlTree(['/notes'], { queryParams: { note: params['id'] } }),
  },
  {
    path: 'add',
    title: 'Add a note | Knowledge Brain',
    canActivate: [ownerOnly],
    loadComponent: () => import('./add/add').then((m) => m.AddPage),
  },
  {
    path: 'usage',
    title: 'Usage | Knowledge Brain',
    canActivate: [ownerOnly],
    loadComponent: () => import('./usage/usage').then((m) => m.UsagePage),
  },
  { path: '**', redirectTo: '' },
];
