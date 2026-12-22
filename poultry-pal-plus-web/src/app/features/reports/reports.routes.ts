import { Routes } from '@angular/router';

export default [
  {
    path: 'weekly',
    title: 'Weekly reports',
    loadComponent: () => import('./weekly/weekly-reports-page'),
  },
  {
    path: '',
    title: 'Reports',
    loadComponent: () => import('./reports-page'),
  },
] satisfies Routes;
