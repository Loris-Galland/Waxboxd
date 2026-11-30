import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TrackPageComponent } from './track-page';
import { TrackDetail } from '../../shared/models/track.model';

const detail = (extra: Partial<TrackDetail> = {}): TrackDetail => ({
  id: 't1',
  title: 'So What',
  originalName: 's.mp3',
  mimeType: 'audio/mpeg',
  size: 10,
  hasCover: false,
  duration: 100,
  createdAt: '2026-11-01T10:00:00Z',
  peaks: [0.2, 0.4],
  visibility: 'public',
  ownerName: 'Bill',
  mine: false,
  myRating: null,
  ...extra,
});

describe('TrackPageComponent', () => {
  let fixture: ComponentFixture<TrackPageComponent>;
  let component: TrackPageComponent;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:morceau');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    TestBed.configureTestingModule({
      imports: [TrackPageComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 't1' }) } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TrackPageComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  async function load(track: TrackDetail) {
    http.expectOne('/api/tracks/t1').flush(track);
    http.expectOne('/api/tracks/t1/comments').flush([]);
    if (track.mine) {
      http.expectOne('/api/friends').flush({
        friends: [{ id: 'f1', userId: 'u2', name: 'Nina' }],
        incoming: [],
        outgoing: [],
      });
    }
    await fixture.whenStable();
    // The heart button loads the favourites of the session.
    http.match('/api/favorites').forEach((request) => request.flush([]));
  }

  const page = () => fixture.nativeElement as HTMLElement;

  it("sur le morceau d'un autre : on peut noter mais pas régler la visibilité", async () => {
    await load(detail());
    expect(page().textContent).toContain('Ta note');
    expect(page().querySelector('[aria-label="Visibilité"]')).toBeNull();

    component.rate(4);
    const request = http.expectOne('/api/tracks/t1/rating');
    expect(request.request.body).toEqual({ value: 4 });
    request.flush({ ratingAvg: 4, ratingCount: 1, myRating: 4 });
    await fixture.whenStable();
    expect(component.track()?.myRating).toBe(4);
  });

  it('retire la note avec la valeur 0', async () => {
    await load(detail({ myRating: 3 }));
    component.rate(0);
    const request = http.expectOne('/api/tracks/t1/rating');
    expect(request.request.method).toBe('DELETE');
    request.flush({ ratingAvg: 0, ratingCount: 0, myRating: null });
  });

  it('publie un commentaire et vide le champ', async () => {
    await load(detail());
    component.comment.setValue('  Superbe  ');
    component.send();
    const request = http.expectOne('/api/tracks/t1/comments');
    expect(request.request.body).toEqual({ text: 'Superbe' });
    request.flush({ id: 'c1', text: 'Superbe', authorName: 'Moi', createdAt: '2026-11-30T10:00:00Z', canDelete: true });
    await fixture.whenStable();
    expect(page().querySelector('.comments')?.textContent).toContain('Superbe');
    expect(component.comment.value).toBe('');
  });

  it('sur mon morceau privé : partage avec un ami coché', async () => {
    await load(detail({ mine: true, visibility: 'private', sharedWith: [] }));
    expect(page().textContent).toContain('Ta note');

    (page().querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    const request = http.expectOne('/api/tracks/t1/shares');
    expect(request.request.body).toEqual({ userIds: ['u2'] });
    request.flush({ sharedWith: ['u2'] });
    expect(component.track()?.sharedWith).toEqual(['u2']);
  });

  it('passe mon morceau en public', async () => {
    await load(detail({ mine: true, visibility: 'private' }));
    component.setVisibility('public');
    const request = http.expectOne('/api/tracks/t1/visibility');
    expect(request.request.body).toEqual({ visibility: 'public' });
    request.flush(detail({ visibility: 'public' }));
    expect(component.track()?.visibility).toBe('public');
  });
});
