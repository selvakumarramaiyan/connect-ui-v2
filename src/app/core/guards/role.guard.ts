import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { SessionStateService } from '../services/session-state.service';
import { UserRole } from '../enums/user-role.enum';
import { ALL_APP_ROLES, getRoleLandingRoute } from '../constants/role-permissions';

/**
 * Route authorization is based on app.routes.ts data.allowedRoles.
 * The sidebar controls visibility only, not authorization.
 */
export const roleGuard: CanActivateChildFn = (route, state) => {
  const session = inject(SessionStateService);
  const router = inject(Router);

  // -------------------- AUTHENTICATION CHECK --------------------
  if (!session.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }

  // -------------------- USER ROLE VALIDATION --------------------
  const role = session.userRole();
  if (role === null || role === undefined || !ALL_APP_ROLES.includes(role)) {
    return router.createUrlTree(['/access-denied']);
  }

  // -------------------- APP DEFAULT LANDING --------------------
  // /app landing is handled by appLandingGuard in app.routes.ts.
  const url = state.url.split(/[?#]/)[0];
  if (url === '/app' || url === '/app/') {
    return true;
  }

  // -------------------- ROUTE PERMISSION CHECK --------------------
  const allowedRoles = route.data['allowedRoles'] as readonly UserRole[] | undefined;
  if (!Array.isArray(allowedRoles) || !allowedRoles.length) {
    return router.createUrlTree([getRoleLandingRoute(role)]);
  }

  // -------------------- AUTHORIZED NAVIGATION --------------------
  if (allowedRoles.includes(role)) {
    return true;
  }

  // -------------------- UNAUTHORIZED NAVIGATION --------------------
  // Redirect to the role-specific permitted landing page.
  return router.createUrlTree([getRoleLandingRoute(role)]);
};
