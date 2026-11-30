import { Routes } from '@angular/router';
import { authGuard } from './shared/guards/auth.guard';
import { LoginPageComponent } from './components/login-page/login-page';
import { ProfilePageComponent } from './components/profile-page/profile-page';
import { RegisterPageComponent } from './components/register-page/register-page';
import { TracksPageComponent } from './components/tracks-page/tracks-page';
import { UsersSearchPageComponent } from './components/users-search-page/users-search-page';
import { PublicProfilePageComponent } from './components/public-profile-page/public-profile-page';
import { FriendsPageComponent } from './components/friends-page/friends-page';
import { SharedTracksPageComponent } from './components/shared-tracks-page/shared-tracks-page';
import { SearchPageComponent } from './components/search-page/search-page';
import { PlaylistsPageComponent } from './components/playlists-page/playlists-page';
import { PlaylistDetailPageComponent } from './components/playlist-detail-page/playlist-detail-page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'tracks' },
  { path: 'login', component: LoginPageComponent },
  { path: 'register', component: RegisterPageComponent },
  { path: 'profile', component: ProfilePageComponent, canActivate: [authGuard] },
  { path: 'tracks', component: TracksPageComponent, canActivate: [authGuard] },
  { path: 'search', component: SearchPageComponent, canActivate: [authGuard] },
  { path: 'users', component: UsersSearchPageComponent, canActivate: [authGuard] },
  { path: 'users/:id', component: PublicProfilePageComponent, canActivate: [authGuard] },
  { path: 'friends', component: FriendsPageComponent, canActivate: [authGuard] },
  { path: 'shared', component: SharedTracksPageComponent, canActivate: [authGuard] },
  { path: 'playlists', component: PlaylistsPageComponent, canActivate: [authGuard] },
  { path: 'playlists/:id', component: PlaylistDetailPageComponent, canActivate: [authGuard] },
  { path: '**', redirectTo: 'tracks' },
];
