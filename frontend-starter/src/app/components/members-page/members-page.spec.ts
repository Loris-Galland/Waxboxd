import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { MembersPageComponent } from './members-page';

describe('MembersPageComponent', () => {
  let fixture: ComponentFixture<MembersPageComponent>;
  let component: MembersPageComponent;
  let http: HttpTestingController;

  const answer = (...names: string[]) => ({
    items: names.map((name, i) => ({ id: `u${i}`, name, hasAvatar: false, mine: i === 0 })),
    total: names.length,
    page: 1,
    pages: 1,
  });
  const text = () => (fixture.nativeElement as HTMLElement).textContent!;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [MembersPageComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MembersPageComponent);
    component = fixture.componentInstance;
    http.expectOne('/api/users?q=&page=1&limit=24').flush(answer('Nina', 'Chet'));
    await fixture.whenStable();
  });

  afterEach(() => {
    http.verify();
  });

  it('affiche les membres avec un lien vers leur profil', () => {
    expect(text()).toContain('Chet');
    expect(text()).toContain("C'est toi");
    expect(fixture.nativeElement.querySelector('a[href="/users/u1"]')).not.toBeNull();
  });

  it('cherche par nom après une pause de saisie', async () => {
    const pause = () => new Promise((resolve) => setTimeout(resolve, 350));
    component.search.setValue(' ni ');
    await pause();
    http.expectOne('/api/users?q=ni&page=1&limit=24').flush(answer());
    await fixture.whenStable();
    expect(text()).toContain('Personne ne correspond');
  });

  it('affiche une erreur quand le serveur échoue', async () => {
    component.load();
    http
      .expectOne('/api/users?q=&page=1&limit=24')
      .flush({ message: 'Serveur indisponible' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Serveur indisponible');
  });
});
