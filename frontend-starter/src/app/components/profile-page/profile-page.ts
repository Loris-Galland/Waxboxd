import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, EMPTY, map, startWith, Subject, switchMap } from 'rxjs';
import { Profile } from '../../shared/models/profile.model';
import { Track } from '../../shared/models/track.model';
import { ProfileService } from '../../shared/services/profile.service';
import { SleeveComponent } from '../../shared/components/sleeve/sleeve';
import { StarsComponent } from '../../shared/components/stars/stars';
import { HeartComponent } from '../../shared/components/heart/heart';
import { CoverPlayComponent } from '../../shared/components/cover-play/cover-play';
import { ImageCropperComponent } from '../../shared/components/image-cropper/image-cropper';
import { AvatarComponent } from '../../shared/components/avatar/avatar';
import { IMAGE_TYPES, validateImageFile } from '../../shared/validators/image-file';

export const TOP_SIZE = 4;
/** The original can be big: only the cropped square (512 px) is sent. */
const MAX_SOURCE_SIZE = 15 * 1024 * 1024;

/**
 * Profile in the spirit of a film diary: four pinned records, favourites and latest
 * ratings. /profile is mine (editable), /users/:id is somebody else's.
 */
@Component({
  imports: [DatePipe, ReactiveFormsModule, RouterLink, SleeveComponent, StarsComponent, HeartComponent, AvatarComponent, CoverPlayComponent, ImageCropperComponent],
  templateUrl: './profile-page.html',
  styleUrl: './profile-page.css',
})
export class ProfilePageComponent {
  private readonly service = inject(ProfileService);

  readonly profile = signal<Profile | null>(null);
  readonly error = signal('');
  readonly editing = signal(false);
  readonly saving = signal(false);
  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2)] }),
    bio: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(300)] }),
    visibility: new FormControl<'public' | 'friends'>('public', { nonNullable: true }),
  });
  protected readonly topSize = TOP_SIZE;
  protected readonly imageTypes = IMAGE_TYPES.join(',');
  readonly avatarVersion = signal(0);
  readonly uploadingAvatar = signal(false);
  /** Picture waiting to be cropped. */
  readonly toCrop = signal<File | null>(null);
  /** Asks for the profile on screen again. */
  private readonly reload$ = new Subject<void>();

  constructor() {
    // The component is reused when going from one profile to another: follow the URL.
    // switchMap drops a late answer about a profile that is no longer on screen.
    inject(ActivatedRoute)
      .paramMap.pipe(
        map((params) => params.get('id') ?? 'me'),
        switchMap((id) => {
          this.profile.set(null);
          this.error.set('');
          this.editing.set(false);
          this.toCrop.set(null);
          return this.reload$.pipe(
            startWith(undefined),
            switchMap(() =>
              this.service.get(id).pipe(
                catchError((error: HttpErrorResponse) => {
                  this.fail(error, this.profile() ? 'Impossible de recharger le profil.' : 'Profil introuvable.');
                  return EMPTY;
                }),
              ),
            ),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((profile) => this.profile.set(profile));
  }

  reload(): void {
    this.reload$.next();
  }

  edit(): void {
    const profile = this.profile();
    if (!profile) return;
    this.form.setValue({ name: profile.name, bio: profile.bio, visibility: profile.visibility ?? 'public' });
    this.editing.set(true);
  }

  save(): void {
    if (this.form.invalid || this.saving()) return;
    const { name, bio, visibility } = this.form.getRawValue();
    this.saving.set(true);
    this.error.set('');
    this.service.save(name.trim(), bio.trim(), visibility).subscribe({
      next: (user) => {
        this.profile.update((p) => p && { ...p, name: user.name, bio: user.bio ?? '', visibility });
        this.saving.set(false);
        this.editing.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.fail(error, "Le profil n'a pas été enregistré.");
      },
    });
  }

  changeAvatar(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const invalid = validateImageFile(file, MAX_SOURCE_SIZE);
    this.error.set(invalid ?? '');
    if (!invalid) this.toCrop.set(file);
  }

  uploadAvatar(file: File): void {
    this.toCrop.set(null);
    this.uploadingAvatar.set(true);
    this.service.uploadAvatar(file).subscribe({
      next: () => {
        this.uploadingAvatar.set(false);
        this.profile.update((p) => p && { ...p, hasAvatar: true });
        this.avatarVersion.update((v) => v + 1);
      },
      error: (error: HttpErrorResponse) => {
        this.uploadingAvatar.set(false);
        this.fail(error, "La photo n'a pas été envoyée.");
      },
    });
  }

  isTop(track: Track): boolean {
    return this.profile()?.top.some((t) => t.id === track.id) ?? false;
  }

  toggleTop(track: Track): void {
    const top = this.profile()?.top ?? [];
    const ids = this.isTop(track) ? top.filter((t) => t.id !== track.id).map((t) => t.id) : [...top.map((t) => t.id), track.id];
    if (ids.length > TOP_SIZE) return;
    this.error.set('');
    this.service.setTop(ids).subscribe({
      next: () => this.reload(),
      error: (error: HttpErrorResponse) => this.fail(error, "La une n'a pas été changée."),
    });
  }

  private fail(error: HttpErrorResponse, message: string): void {
    console.error('[ProfilePage]', message, error);
    this.error.set(error.error?.message ?? message);
  }
}
