import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    title: 'ICON — Accesso',
    loadComponent: () => import('./features/auth/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'assets',
    title: 'ICON — Spazio di lavoro',
    canActivate: [authGuard],
    loadComponent: () => import('./features/assets/assets-page').then((m) => m.AssetsPage),
  },
  { path: '', pathMatch: 'full', redirectTo: 'assets' },
  {
    path: 'health',
    title: 'ICON — Verifica API',
    loadComponent: () => import('./features/health/health-page').then((m) => m.HealthPage),
  },
  { path: '**', redirectTo: 'assets' },
];
