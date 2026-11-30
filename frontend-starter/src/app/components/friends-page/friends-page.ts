import { Component, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../shared/services/auth.service';
import { FriendshipService } from '../../shared/services/friendship.service';
import { UserService } from '../../shared/services/user.service';
import { FriendshipRequest, FriendshipRequests } from '../../shared/models/friendship.model';
import { PublicUser } from '../../shared/models/public-user.model';

@Component({
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './friends-page.html',
  styleUrl: './friends-page.css',
})
export class FriendsPageComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly friendships = inject(FriendshipService);
  private readonly users = inject(UserService);

  readonly friends = signal<PublicUser[]>([]);
  readonly requests = signal<FriendshipRequests>({ incoming: [], outgoing: [] });
  readonly results = signal<PublicUser[]>([]);
  readonly searching = signal(false);
  readonly searchError = signal('');
  readonly loading = signal(false);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly success = signal('');
  readonly sendingId = signal<string | null>(null);
  readonly actingRequestId = signal<string | null>(null);
  readonly removingId = signal<string | null>(null);
  readonly page = signal(1);
  readonly pages = signal(1);

  readonly searchForm = new FormGroup({
    q: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  ngOnInit(): void {
    this.auth.profile().subscribe({
      next: () => this.load(),
      error: (err) => {
        console.error('[FriendsPage] Profil impossible à charger', err);
        this.load();
      },
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    let pending = 2;
    const done = () => {
      pending -= 1;
      if (pending === 0) this.loading.set(false);
    };

    this.friendships.list().subscribe({
      next: (response) => this.friends.set(response.items),
      error: (err) => {
        console.error('[FriendsPage] Liste des amis impossible', err);
        this.error.set('Impossible de charger vos amis.');
        done();
      },
      complete: done,
    });
    this.friendships.requests().subscribe({
      next: (response) => this.requests.set(response),
      error: (err) => {
        console.error('[FriendsPage] Demandes impossibles à charger', err);
        this.error.set('Impossible de charger les demandes d’amitié.');
        done();
      },
      complete: done,
    });
  }

  search(page = 1): void {
    const q = this.searchForm.controls.q.value.trim();
    if (!q) {
      this.searchForm.controls.q.markAsTouched();
      return;
    }
    this.searching.set(true);
    this.searchError.set('');
    this.users.search(q, page).subscribe({
      next: (response) => {
        const currentUserId = this.auth.currentUser()?.id;
        this.results.set(response.items.filter((user) => user.id !== currentUserId));
        this.page.set(response.page);
        this.pages.set(response.pages);
        this.searching.set(false);
      },
      error: (err) => {
        console.error('[FriendsPage] Recherche impossible', err);
        this.searching.set(false);
        this.searchError.set('Impossible de rechercher des utilisateurs.');
      },
    });
  }

  sendRequest(user: PublicUser): void {
    this.sendingId.set(user.id);
    this.actionError.set('');
    this.success.set('');
    this.friendships.sendRequest(user.id).subscribe({
      next: () => {
        this.sendingId.set(null);
        this.success.set(`Invitation envoyée à ${user.name}.`);
        this.load();
      },
      error: (err) => {
        console.error('[FriendsPage] Invitation impossible', err);
        this.sendingId.set(null);
        this.actionError.set(err.error?.message ?? 'Impossible d’envoyer cette invitation.');
      },
    });
  }

  respond(request: FriendshipRequest, status: 'accepted' | 'declined'): void {
    this.actingRequestId.set(request.id);
    this.actionError.set('');
    this.friendships.respond(request.id, status).subscribe({
      next: () => {
        this.actingRequestId.set(null);
        this.success.set(status === 'accepted' ? 'Demande acceptée.' : 'Demande refusée.');
        this.load();
      },
      error: (err) => {
        console.error('[FriendsPage] Réponse à la demande impossible', err);
        this.actingRequestId.set(null);
        this.actionError.set(err.error?.message ?? 'Impossible de répondre à cette demande.');
      },
    });
  }

  removeFriend(friend: PublicUser): void {
    if (!confirm(`Supprimer ${friend.name} de vos amis ? Les partages entre vous seront arrêtés.`)) return;
    this.removingId.set(friend.id);
    this.actionError.set('');
    this.friendships.remove(friend.id).subscribe({
      next: () => {
        this.removingId.set(null);
        this.success.set(`${friend.name} a été retiré de vos amis.`);
        this.load();
      },
      error: (err) => {
        console.error('[FriendsPage] Suppression de l’ami impossible', err);
        this.removingId.set(null);
        this.actionError.set(err.error?.message ?? 'Impossible de supprimer cet ami.');
      },
    });
  }
}
