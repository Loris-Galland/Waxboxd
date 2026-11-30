import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AUDIO_ELEMENT, PlayerService } from './player.service';
import { AuthService } from './auth.service';
import { Track } from '../models/track.model';

const track: Track = {
  id: 't1',
  title: 'So What',
  originalName: 's.mp3',
  mimeType: 'audio/mpeg',
  size: 1,
  hasCover: false,
  duration: 100,
  createdAt: '2026-11-01T10:00:00Z',
};

describe('PlayerService', () => {
  let player: PlayerService;
  let http: HttpTestingController;
  let audio: HTMLAudioElement;

  beforeEach(() => {
    localStorage.setItem('gpc_token', 'jeton');
    audio = document.createElement('audio');
    vi.spyOn(audio, 'play').mockImplementation(async () => {
      audio.dispatchEvent(new Event('play'));
    });
    vi.spyOn(audio, 'pause').mockImplementation(() => {
      audio.dispatchEvent(new Event('pause'));
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:son');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AUDIO_ELEMENT, useValue: () => audio }],
    });
    player = TestBed.inject(PlayerService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const start = () => {
    player.play(track);
    http.expectOne('/api/tracks/t1/audio').flush(new Blob(['son']));
  };

  it("télécharge l'audio puis le joue", () => {
    start();
    expect(player.current()?.id).toBe('t1');
    expect(player.playing()).toBe(true);
    expect(audio.getAttribute('src')).toBe('blob:son');
  });

  it('met en pause sans retélécharger quand on reclique sur le même morceau', () => {
    start();
    player.play(track);
    expect(player.playing()).toBe(false);
  });

  it("s'arrête à la déconnexion", () => {
    start();
    TestBed.inject(AuthService).logout();
    TestBed.tick();
    expect(player.current()).toBeNull();
    expect(audio.getAttribute('src')).toBeNull();
  });

  it('explique quand le morceau a disparu', () => {
    player.play(track);
    http.expectOne('/api/tracks/t1/audio').flush(new Blob(), { status: 404, statusText: 'Not Found' });
    expect(player.error()).toContain("n'est plus disponible");
  });
});
