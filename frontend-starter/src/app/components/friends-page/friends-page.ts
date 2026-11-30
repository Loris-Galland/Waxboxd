import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Activity, FriendLink, FriendLists } from '../../shared/models/social.model';
import { SocialService } from '../../shared/services/social.service';

/** Friends (invite, accept, remove) and what they did recently. */
@Component({
  imports: [DatePipe, ReactiveFormsModule, RouterLink],
  templateUrl: './friends-page.html',
  styleUrl: './friends-page.css',
})
export class FriendsPageComponent {
  private readonly social = inject(SocialService);

  readonly lists = signal<FriendLists>({ friends: [], incoming: [], outgoing: [] });
  readonly feed = signal<Activity[]>([]);
  readonly email = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] });
  readonly sending = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  /** Friendship whose removal waits for a second click. */
  readonly confirming = signal<string | null>(null);

  constructor() {
    this.refresh();
  }

  invite(): void {
    if (this.email.invalid || this.sending()) return;
    this.sending.set(true);
    this.clearMessages();
    this.social.invite(this.email.value.trim()).subscribe({
      next: ({ status, name }) => {
        this.message.set(status === 'accepted' ? `${name} et toi êtes maintenant amis.` : `Invitation envoyée à ${name}.`);
        this.email.reset();
        this.sending.set(false);
        this.refresh();
      },
      error: (error: HttpErrorResponse) => {
        this.sending.set(false);
        this.fail(error, "L'invitation n'est pas partie.");
      },
    });
  }

  accept(link: FriendLink): void {
    this.clearMessages();
    this.social.accept(link.id).subscribe({
      next: () => this.refresh(),
      error: (error: HttpErrorResponse) => this.fail(error, "Impossible d'accepter."),
    });
  }

  remove(link: FriendLink): void {
    this.clearMessages();
    this.confirming.set(null);
    this.social.removeFriend(link.id).subscribe({
      next: () => this.refresh(),
      error: (error: HttpErrorResponse) => this.fail(error, 'Impossible de retirer.'),
    });
  }

  private refresh(): void {
    this.social.friends().subscribe({
      next: (lists) => this.lists.set(lists),
      error: (error: HttpErrorResponse) => this.fail(error, 'Impossible de charger tes amis.'),
    });
    this.social.activity().subscribe({
      next: (feed) => this.feed.set(feed),
      error: (error: HttpErrorResponse) => this.fail(error, "Impossible de charger l'activité."),
    });
  }

  private clearMessages(): void {
    this.message.set('');
    this.error.set('');
  }

  private fail(error: HttpErrorResponse, message: string): void {
    console.error('[FriendsPage]', message, error);
    this.error.set(error.error?.message ?? message);
  }
}
