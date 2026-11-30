import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { FriendsPageComponent } from './friends-page';

describe('FriendsPageComponent', () => {
  let fixture: ComponentFixture<FriendsPageComponent>;
  let component: FriendsPageComponent;
  let http: HttpTestingController;

  const flushAll = () => {
    http.expectOne((r) => r.method === 'GET' && r.url === '/api/friends').flush({
      friends: [],
      incoming: [{ id: 'f1', userId: 'u2', name: 'Nina' }],
      outgoing: [],
    });
    http.expectOne('/api/activity').flush([
      { id: 'a1', type: 'rate', value: 5, actorName: 'Chet', trackId: 't1', trackTitle: 'So What', date: '2026-11-30T10:00:00Z' },
    ]);
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [FriendsPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FriendsPageComponent);
    component = fixture.componentInstance;
    flushAll();
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('affiche les invitations reçues et le fil des amis', () => {
    const text = fixture.nativeElement.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('Nina');
    expect(text).toContain('Chet a mis 5 sur 5 à So What');
  });

  it('accepte une invitation puis recharge', () => {
    component.accept(component.lists().incoming[0]);
    const request = http.expectOne('/api/friends/f1/accept');
    expect(request.request.method).toBe('PUT');
    request.flush({ status: 'accepted' });
    flushAll();
  });

  it("affiche l'erreur quand l'email est inconnu", async () => {
    component.email.setValue('x@example.com');
    component.invite();
    http
      .expectOne((r) => r.method === 'POST' && r.url === '/api/friends')
      .flush({ message: 'Aucun compte avec cet email' }, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Aucun compte avec cet email');
  });
});
