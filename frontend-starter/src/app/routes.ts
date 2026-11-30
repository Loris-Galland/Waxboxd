import { Routes } from '@angular/router';
import { authGuard } from './shared/guards/auth.guard';

// loadComponent: each page is its own JS chunk, downloaded only when the route is visited.
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'discover' },
  {
    path: 'discover',
    canActivate: [authGuard],
    loadComponent: () => import('./components/discover-page/discover-page').then((m) => m.DiscoverPageComponent),
  },
  {
    path: 'friends',
    canActivate: [authGuard],
    loadComponent: () => import('./components/friends-page/friends-page').then((m) => m.FriendsPageComponent),
  },
  {
    path: 'login',
    loadComponent: () => import('./components/login-page/login-page').then((m) => m.LoginPageComponent),
  },
  {
    path: 'register',
    loadComponent: () => import('./components/register-page/register-page').then((m) => m.RegisterPageComponent),
  },
  {
    path: 'profile',
    canActivate: [authGuard],
    loadComponent: () => import('./components/profile-page/profile-page').then((m) => m.ProfilePageComponent),
  },
  {
    path: 'members',
    canActivate: [authGuard],
    loadComponent: () => import('./components/members-page/members-page').then((m) => m.MembersPageComponent),
  },
  {
    path: 'users/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./components/profile-page/profile-page').then((m) => m.ProfilePageComponent),
  },
  {
    path: 'tracks',
    canActivate: [authGuard],
    loadComponent: () => import('./components/tracks-page/tracks-page').then((m) => m.TracksPageComponent),
  },
  {
    path: 'tracks/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./components/track-page/track-page').then((m) => m.TrackPageComponent),
  },
  {
    path: 'studio/:id',
    canActivate: [authGuard],
    loadComponent: () => import('./components/studio-page/studio-page').then((m) => m.StudioPageComponent),
  },
  { path: '**', redirectTo: 'discover' },
];
