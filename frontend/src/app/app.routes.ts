import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { AskPage } from './ask/ask';
import { Session } from './core/session';

const ownerOnly = () => inject(Session).signedIn() || inject(Router).createUrlTree(['/']);

export const routes: Routes = [
  { path: '', component: AskPage, title: 'Ask | Knowledge Brain' },
  {
    path: 'notes',
    title: 'Notes | Knowledge Brain',
    loadComponent: () => import('./notes/notes').then((m) => m.NotesPage),
  },
  {
    path: 'notes/:id',
    title: 'Note | Knowledge Brain',
    loadComponent: () => import('./notes/note').then((m) => m.NotePage),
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
