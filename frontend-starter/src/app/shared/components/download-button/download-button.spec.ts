import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { DownloadButtonComponent } from './download-button';

describe('DownloadButtonComponent', () => {
  afterEach(() => vi.restoreAllMocks());

  it("télécharge le fichier sous son nom d'origine", async () => {
    TestBed.configureTestingModule({
      imports: [DownloadButtonComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(DownloadButtonComponent);
    fixture.componentRef.setInput('track', { id: 't1', title: 'Riff', originalName: 'riff.mp3' });
    await fixture.whenStable();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:son');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    let saved = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved = this.download;
    });

    fixture.nativeElement.querySelector('button').click();
    TestBed.inject(HttpTestingController).expectOne('/api/tracks/t1/audio').flush(new Blob(['son']));

    expect(saved).toBe('riff.mp3');
  });
});
