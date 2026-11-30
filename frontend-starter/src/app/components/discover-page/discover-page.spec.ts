import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { DiscoverPageComponent } from './discover-page';
import { Track } from '../../shared/models/track.model';

const track: Track = {
  id: 't1',
  title: 'Blue in Green',
  artist: 'Miles',
  originalName: 'b.mp3',
  mimeType: 'audio/mpeg',
  size: 10,
  hasCover: false,
  createdAt: '2026-11-01T10:00:00Z',
  visibility: 'public',
  ratingAvg: 4.5,
  ratingCount: 2,
  ownerName: 'Bill',
  mine: false,
};

describe('DiscoverPageComponent', () => {
  let fixture: ComponentFixture<DiscoverPageComponent>;
  let component: DiscoverPageComponent;
  let http: HttpTestingController;

  const expectList = () => http.expectOne((r) => r.url === '/api/discover');
  const flush = (items: Track[]) =>
    expectList().flush({ items, total: items.length, page: 1, limit: 12, pages: 1 });

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [DiscoverPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DiscoverPageComponent);
    component = fixture.componentInstance;
    flush([track]);
    await fixture.whenStable();
    http.match('/api/favorites').forEach((request) => request.flush([]));
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
  });

  it('affiche le titre, la personne qui a posté et la note', () => {
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('Blue in Green');
    expect(page.textContent).toContain('Postée par Bill');
    expect(page.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Note de 4,5 sur 5');
  });

  it('redemande la liste avec le bon classement et le bon périmètre', () => {
    component.showSort('top');
    const byRating = expectList();
    expect(byRating.request.params.get('sort')).toBe('top');
    byRating.flush({ items: [], total: 0, page: 1, limit: 12, pages: 1 });

    component.showScope('shared');
    const shared = expectList();
    expect(shared.request.params.get('scope')).toBe('shared');
    expect(shared.request.params.get('sort')).toBe('top');
    shared.flush({ items: [], total: 0, page: 1, limit: 12, pages: 1 });
  });

  it("affiche l'erreur du serveur", async () => {
    component.load();
    expectList().flush({ message: 'Base indisponible' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Base indisponible');
  });
});
