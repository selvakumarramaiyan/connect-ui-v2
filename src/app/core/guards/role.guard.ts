import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { SessionStateService } from '../services/session-state.service';
import { UserRole } from '../enums/user-role.enum';

/**
 * Route authorization is based on app.routes.ts data.allowedRoles.
 * The sidebar is for visibility only, not authorization.
 */
export const roleGuard: CanActivateChildFn = (route, state) => {
  const session = inject(SessionStateService);
  const router = inject(Router);

  if (!session.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }

  const role = session.userRole();
  if (role === null || role === undefined) {
    return router.createUrlTree(['/access-denied']);
  }

  // /app landing is handled by appLandingGuard in app.routes.ts.
  // This branch avoids rejecting the empty child route before its redirect.
  const url = state.url.split(/[?#]/)[0];
  if (url === '/app' || url === '/app/') {
    return true;
  }

  const allowedRoles = route.data['allowedRoles'] as readonly UserRole[] | undefined;
  if (!Array.isArray(allowedRoles) || !allowedRoles.length) {
    return router.createUrlTree(['/access-denied']);
  }

  return allowedRoles.includes(role)
    ? true
    : router.createUrlTree(['/access-denied']);
};
