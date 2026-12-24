import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { SessionStateService } from '../../../core/services/session-state.service';
import { UserRole } from '../../../core/enums/user-role.enum';
import { getRoleLandingRoute } from '../../../core/constants/role-permissions';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-access-denied',
  standalone: true,
  imports: [ButtonModule],
  templateUrl: './access-denied.html'
})
export class AccessDenied {
  private readonly router = inject(Router);
  private readonly sessionState = inject(SessionStateService);

  // -------------------- BACK TO HOME --------------------
  backToHome(): void {
    const role = this.sessionState.userRole();

    if (!this.sessionState.isAuthenticated()) {
      void this.router.navigateByUrl('/login');
      return;
    }

    void this.router.navigateByUrl(getRoleLandingRoute(role as UserRole));
  }
}