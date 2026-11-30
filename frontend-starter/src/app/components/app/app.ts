import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../shared/services/auth.service';
import { ThemeService } from '../../shared/services/theme.service';
import { PlayerBarComponent } from '../../shared/components/player-bar/player-bar';
import { TrumpetComponent } from '../../shared/components/trumpet/trumpet';

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, PlayerBarComponent, TrumpetComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class AppComponent {
  protected readonly auth = inject(AuthService);
  protected readonly theme = inject(ThemeService);
  private readonly router = inject(Router);

  // Déconnexion : vide le token/l'utilisateur courant puis renvoie vers /login
  logout(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/login');
  }
}
