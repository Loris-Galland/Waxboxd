import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { UploadFormComponent } from './upload-form';
import { Track } from '../../../shared/models/track.model';

const track = (id: string, title: string): Track => ({
  id,
  title,
  originalName: `${title}.mp3`,
  mimeType: 'audio/mpeg',
  size: 1024,
  hasCover: false,
  createdAt: '2026-10-01T10:00:00Z',
});

describe('UploadFormComponent', () => {
  let fixture: ComponentFixture<UploadFormComponent>;
  let component: UploadFormComponent;
  let http: HttpTestingController;
  const uploaded = vi.fn();

  beforeEach(async () => {
    uploaded.mockClear();
    TestBed.configureTestingModule({
      imports: [UploadFormComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(UploadFormComponent);
    component = fixture.componentInstance;
    component.uploaded.subscribe(uploaded);
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it("garde le commentaire quand il n'a pas pu être enregistré", async () => {
    component.file.set(new File(['abc'], 'riff.mp3', { type: 'audio/mpeg' }));
    component.newComment.setValue('Je groove');
    component.upload();
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/tracks').flush(track('t3', 'riff'));
    http.expectOne('/api/tracks/t3/comments').flush({ message: 'Panne' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(component.status()).toBe('success');
    expect(component.newComment.value).toBe('Je groove');
    expect(component.uploadError()).toContain('pas ton commentaire');
    expect(uploaded).toHaveBeenCalledTimes(1);
  });

  it("l'upload passe par uploading avec un pourcentage, puis success et recharge la liste", async () => {
    component.file.set(new File(['abc'], 'riff.mp3', { type: 'audio/mpeg' }));
    component.upload();
    expect(component.status()).toBe('uploading');
    expect(component.title.disabled).toBe(true);

    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/tracks');
    req.event({ type: HttpEventType.UploadProgress, loaded: 30, total: 120 });
    expect(component.progress()).toBe(25);

    req.flush(track('t3', 'riff.mp3'));
    await fixture.whenStable();

    expect(component.status()).toBe('success');
    expect(uploaded).toHaveBeenCalledTimes(1);
    expect(component.title.enabled).toBe(true);
  });

  it('envoie la note et le commentaire avec la musique', async () => {
    component.file.set(new File(['abc'], 'riff.mp3', { type: 'audio/mpeg' }));
    component.newRating.set(4);
    component.newComment.setValue('  Je groove  ');
    component.upload();
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/tracks').flush(track('t3', 'riff.mp3'));

    const rating = http.expectOne('/api/tracks/t3/rating');
    expect(rating.request.body).toEqual({ value: 4 });
    rating.flush({ ratingAvg: 4, ratingCount: 1, myRating: 4 });
    const comment = http.expectOne('/api/tracks/t3/comments');
    expect(comment.request.body).toEqual({ text: 'Je groove' });
    comment.flush({});
    await fixture.whenStable();
    expect(component.newRating()).toBe(0);
  });

  it('cherche la pochette en ligne quand le fichier n\'en a pas', async () => {
    component.file.set(new File(['abc'], 'Daft Punk - Get Lucky.mp3', { type: 'audio/mpeg' }));
    component.upload();
    const added = { ...track('t3', 'Get Lucky'), artist: 'Daft Punk', hasCover: false };
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/tracks').flush(added);
    const lookup = http.expectOne('/api/tracks/t3/cover/lookup');
    expect(lookup.request.body).toEqual({ artist: 'Daft Punk', title: 'Get Lucky' });
    lookup.flush({ message: 'Aucune pochette trouvée' }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();
    expect(component.status()).toBe('success');
  });

  it("l'upload en échec passe en error et affiche le message du serveur", async () => {
    component.file.set(new File(['abc'], 'riff.mp3', { type: 'audio/mpeg' }));
    component.upload();

    http
      .expectOne((r) => r.method === 'POST' && r.url === '/api/tracks')
      .flush({ message: 'Format audio non accepté' }, { status: 400, statusText: 'Bad Request' });
    await fixture.whenStable();

    expect(component.status()).toBe('error');
    expect(component.uploading()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Format audio non accepté');
  });
});
