import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ProfilePageComponent } from './profile-page';
import { Profile } from '../../shared/models/profile.model';
import { Track } from '../../shared/models/track.model';
import { AUDIO_ELEMENT } from '../../shared/services/player.service';

const track = (id: string): Track => ({
  id,
  title: `Disque ${id}`,
  originalName: 'a.mp3',
  mimeType: 'audio/mpeg',
  size: 1,
  hasCover: false,
  createdAt: '2026-11-01T10:00:00Z',
});

const profile = (extra: Partial<Profile> = {}): Profile => ({
  id: 'u1',
  name: 'Nina',
  bio: 'Piano et voix',
  createdAt: '2026-10-01T10:00:00Z',
  mine: true,
  stats: { tracks: 2, ratings: 7, comments: 3, friends: 1 },
  top: [],
  favorites: [track('t1')],
  tracks: [],
  recent: [{ track: track('t2'), date: '2026-11-20T10:00:00Z', review: { value: 4, comments: ['Je groove de fou'] } }],
  ...extra,
});

describe('ProfilePageComponent', () => {
  let fixture: ComponentFixture<ProfilePageComponent>;
  let component: ProfilePageComponent;
  let http: HttpTestingController;

  async function open(data: Profile) {
    TestBed.configureTestingModule({
      imports: [ProfilePageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({})) } },
        { provide: AUDIO_ELEMENT, useValue: () => document.createElement('audio') },
      ],
    });
    localStorage.setItem('gpc_token', 'jeton');
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ProfilePageComponent);
    component = fixture.componentInstance;
    http.expectOne('/api/users/me/profile').flush(data);
    await fixture.whenStable();
    if (data.favorites.length) http.expectOne('/api/favorites').flush(['t1']);
    await fixture.whenStable();
  }

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  const text = () => (fixture.nativeElement as HTMLElement).textContent!;

  it('affiche la présentation, les chiffres, les favoris et les dernières notes', async () => {
    await open(profile());
    expect(text()).toContain('Piano et voix');
    expect(text()).toContain('Notes données');
    expect(text()).toContain('Disque t1');
    expect(text()).toContain('Disque t2');
    expect(text()).toContain('Je groove de fou');
    expect(fixture.nativeElement.querySelector('[aria-label="Retirer des favoris Disque t1"]')).not.toBeNull();
  });

  it('affiche la note et le commentaire sous un disque à la une', async () => {
    await open(profile({ top: [{ ...track('t1'), review: { value: 5, comments: ['Mon préféré'] } }] }));
    const first = (fixture.nativeElement as HTMLElement).querySelector('.shelf.top li')!;
    expect(first.textContent).toContain('Mon préféré');
    expect(first.querySelector('app-stars')).not.toBeNull();
  });

  it('met un favori à la une puis recharge', async () => {
    await open(profile());
    component.toggleTop(track('t1'));
    const request = http.expectOne('/api/users/me/top');
    expect(request.request.body).toEqual({ trackIds: ['t1'] });
    request.flush({ top: ['t1'] });
    http.expectOne('/api/users/me/profile').flush(profile({ top: [track('t1')] }));
    await fixture.whenStable();
    expect(text()).toContain('Retirer de la une');
  });

  it('enregistre le nom et la présentation', async () => {
    await open(profile());
    component.edit();
    component.form.setValue({ name: 'Nina S.', bio: '  Jazz vocal ', visibility: 'friends' });
    component.save();
    const request = http.expectOne('/api/users/me');
    expect(request.request.body).toEqual({ name: 'Nina S.', bio: 'Jazz vocal', profileVisibility: 'friends' });
    request.flush({ id: 'u1', name: 'Nina S.', email: 'n@example.com', bio: 'Jazz vocal', createdAt: '' });
    expect(component.profile()?.bio).toBe('Jazz vocal');
  });

  it('envoie la photo une fois recadrée', async () => {
    await open(profile());
    const input = document.createElement('input');
    const file = new File(['x'], 'moi.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [file] });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    component.changeAvatar({ target: input } as unknown as Event);
    expect(component.toCrop()).toBe(file);
    http.expectNone('/api/users/me/avatar');
    component.uploadAvatar(file);
    const request = http.expectOne('/api/users/me/avatar');
    expect(request.request.method).toBe('PUT');
    request.flush({ id: 'u1', name: 'Nina', email: 'n@example.com', hasAvatar: true, createdAt: '' });
    await fixture.whenStable();
    http.expectOne('/api/users/u1/avatar').flush(new Blob(['img']));
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('img[alt="Photo de Nina"]')).not.toBeNull();
    vi.restoreAllMocks();
  });

  it('un profil réservé aux amis ne montre que le nom', async () => {
    await open(profile({ mine: false, restricted: true, favorites: [], recent: [], bio: '' }));
    expect(text()).toContain('réservé aux amis');
    expect(text()).not.toContain('Dernières notes');
  });

  it("sur le profil d'un autre, on ne peut rien modifier", async () => {
    await open(profile({ mine: false }));
    expect(text()).not.toContain('Modifier mon profil');
    expect(text()).not.toContain('Mettre à la une');
  });
});
