import { CanActivateFn, Router, Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { roleGuard } from './core/guards/role.guard';
import { ALL_APP_ROLES, CONNECT_ROLES, LEARN_HUB_ROLES, SUPER_ADMIN_ONLY, LMS_ADMIN_ROLES, getRoleLandingRoute } from './core/constants/role-permissions';
import { inject } from '@angular/core';
import { SessionStateService } from './core/services/session-state.service';

// -------------------- APPLICATION LANDING GUARD --------------------
const appLandingGuard: CanActivateFn = () => {
  const router = inject(Router);
  const session = inject(SessionStateService);

  if (!session.isAuthenticated()) {
    return router.createUrlTree(['/login']);
  }

  const role = session.userRole();

  if (role === null || !ALL_APP_ROLES.includes(role)) {
    return router.createUrlTree(['/access-denied']);
  }

  return router.createUrlTree([getRoleLandingRoute(role)]);
};

// APPLICATION ROUTES
export const routes: Routes = [
  // -------------------- DEFAULT ROUTE --------------------
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'login'
  },

  // -------------------- AUTHENTICATION --------------------
  {
    path: 'login',
    loadComponent: () =>
      import('./features/auth/login/login').then(m => m.Login)
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/auth/forgotpassword/forgotpassword')
        .then(m => m.Forgotpassword)
  },
  {
    path: 'otp',
    loadComponent: () =>
      import('./features/auth/otp/otp').then(m => m.Otp)
  },
  {
    path: 'set-password',
    loadComponent: () =>
      import('./features/auth/setpassword/setpassword')
        .then(m => m.Setpassword)
  },

  // -------------------- ACCESS DENIED --------------------
  {
    path: 'access-denied',
    canActivate: [authGuard],
    data: {
      pageTitle: 'Access Denied'
    },
    loadComponent: () =>
      import('./features/auth/access-denied/access-denied')
        .then(m => m.AccessDenied)
  },

  // -------------------- AUTHENTICATED APPLICATION --------------------
  {
    path: 'app',
    canActivate: [authGuard],
    canActivateChild: [roleGuard],
    loadComponent: () =>
      import('./layouts/main-layout/main-layout')
        .then(m => m.MainLayout),

    children: [

      // -------------------- ROLE-BASED LANDING --------------------
      {
        path: '',
        pathMatch: 'full',
        data: {
          allowedRoles: ALL_APP_ROLES
        },
        canActivate: [appLandingGuard],
        children: []
      },

      // -------------------- CONNECT HOME --------------------
      {
        path: 'connect/home',
        data: {
          pageTitle: 'Home',
          allowedRoles: CONNECT_ROLES
        },
        loadComponent: () =>
          import('./features/landing/home/home')
            .then(m => m.Home)
      },

      // -------------------- CONNECT WORKSPACE --------------------
      {
        path: 'connect/workspace',
        data: {
          pageTitle: 'Workspace',
          allowedRoles: CONNECT_ROLES
        },
        loadComponent: () =>
          import('./features/landing/workspace/workspace')
            .then(m => m.Workspace)
      },

      // -------------------- CONNECT CAPA TRACKER --------------------
      {
        path: 'connect/capa-tracker',
        data: {
          pageTitle: 'CAPA Tracker',
          allowedRoles: CONNECT_ROLES
        },
        loadComponent: () =>
          import('./features/connect/capa/capa-landing/capa-landing')
            .then(m => m.CapaLanding)
      },
      {
        path: 'connect/capa-tracker/add-update',
        data: {
          pageTitle: 'CAPA Tracker',
          allowedRoles: CONNECT_ROLES
        },
        loadComponent: () =>
          import('./features/connect/capa/capalog-addupdate/capalog-addupdate')
            .then(m => m.CapalogAddupdate)
      },

      // -------------------- CONNECT USER MANAGEMENT --------------------
      {
        path: 'connect/setting/user-management',
        data: {
          pageTitle: 'User Management',
          allowedRoles: SUPER_ADMIN_ONLY
        },
        loadComponent: () =>
          import('./features/setting/user-list/user-list')
            .then(m => m.UserList)
      },
      {
        path: 'connect/setting/user-management/form',
        data: {
          pageTitle: 'User Account',
          allowedRoles: SUPER_ADMIN_ONLY
        },
        loadComponent: () =>
          import('./features/setting/userlist-addupdate/userlist-addupdate')
            .then(m => m.UserlistAddupdate)
      },

      // -------------------- CONNECT CLIENT MANAGEMENT --------------------
      {
        path: 'connect/setting/client-management',
        data: {
          pageTitle: 'Client Management',
          allowedRoles: SUPER_ADMIN_ONLY
        },
        loadComponent: () =>
          import('./features/setting/client-list/client-list')
            .then(m => m.ClientList)
      },
      {
        path: 'connect/setting/client-management/form',
        data: {
          pageTitle: 'Client Account',
          allowedRoles: SUPER_ADMIN_ONLY
        },
        loadComponent: () =>
          import('./features/setting/clientlist-addupdate/clientlist-addupdate')
            .then(m => m.ClientlistAddupdate)
      },

      // -------------------- CONNECT MASTER SETTINGS --------------------
      {
        path: 'connect/setting/masters/role-types',
        data: {
          pageTitle: 'Role Types',
          allowedRoles: SUPER_ADMIN_ONLY
        },
        loadComponent: () =>
          import('./features/setting/masters/role-types/role-types')
            .then(m => m.RoleTypes)
      },
      {
        path: 'connect/setting/masters/role-types/form',
        data: {
          pageTitle: 'Role Type',
          allowedRoles: SUPER_ADMIN_ONLY
        },
        loadComponent: () =>
          import('./features/setting/masters/roletypes-addupdate/roletypes-addupdate')
            .then(m => m.RoletypesAddupdate)
      },

      // -------------------- SHARED USER PROFILE --------------------
      {
        path: 'connect/user-profile/my-profile',
        data: {
          pageTitle: 'My Profile',
          allowedRoles: ALL_APP_ROLES
        },
        loadComponent: () =>
          import('./shared/components/userprofile/my-profile/my-profile')
            .then(m => m.MyProfile)
      },
      {
        path: 'connect/user-profile/change-password',
        data: {
          pageTitle: 'Change Password',
          allowedRoles: ALL_APP_ROLES
        },
        loadComponent: () =>
          import('./shared/components/userprofile/change-password/change-password')
            .then(m => m.ChangePassword)
      },
      {
        path: 'connect/user-profile/login-history',
        data: {
          pageTitle: 'Login History',
          allowedRoles: ALL_APP_ROLES
        },
        loadComponent: () =>
          import('./shared/components/userprofile/login-history/login-history')
            .then(m => m.LoginHistory)
      },

      // -------------------- LEARN HUB TRAINING SETTINGS --------------------
      {
        path: 'learn-hub/soft-skills-training-setting/add-and-update-process',
        data: {
          pageTitle: 'Add and Update Process',
          allowedRoles: LMS_ADMIN_ROLES,
          mode: 'process'
        },
        loadComponent: () =>
          import('./features/learn-hub/training-setting/training-setting')
            .then(m => m.TrainingSetting)
      },
      {
        path: 'learn-hub/soft-skills-training-setting/add-and-update-module',
        data: {
          pageTitle: 'Add and Update Module',
          allowedRoles: LMS_ADMIN_ROLES,
          mode: 'module'
        },
        loadComponent: () =>
          import('./features/learn-hub/training-setting/training-setting')
            .then(m => m.TrainingSetting)
      },
      {
        path: 'learn-hub/soft-skills-training-setting/add-and-update-subprocess',
        data: {
          pageTitle: 'Add and Update SubProcess',
          allowedRoles: LMS_ADMIN_ROLES,
          mode: 'subprocess'
        },
        loadComponent: () =>
          import('./features/learn-hub/training-setting/training-setting')
            .then(m => m.TrainingSetting)
      },

      // -------------------- LEARN HUB DASHBOARD --------------------
      {
        path: 'learn-hub/dashboard',
        data: {
          pageTitle: 'Soft Skills Dashboard',
          allowedRoles: LEARN_HUB_ROLES
        },
        loadComponent: () =>
          import('./features/learn-hub/soft-skills-dashboard/soft-skills-dashboard')
            .then(m => m.SoftSkillsDashboard)
      },

      // -------------------- LEARN HUB ARCHIVES --------------------
      {
        path: 'learn-hub/soft-skills/archives',
        data: {
          pageTitle: 'Soft Skills Archives',
          allowedRoles: LEARN_HUB_ROLES
        },
        loadComponent: () =>
          import('./features/learn-hub/soft-skills-archives/soft-skills-archives')
            .then(m => m.SoftSkillsArchives)
      },
      {
        path: 'learn-hub/soft-skills/archives/add-update',
        data: {
          pageTitle: 'Soft Skills Archives',
          allowedRoles: LMS_ADMIN_ROLES
        },
        loadComponent: () =>
          import('./features/learn-hub/soft-skills-archives-addupdate/soft-skills-archives-addupdate')
            .then(m => m.SoftSkillsArchivesAddupdate)
      },

      // -------------------- LEARN HUB CONTENT --------------------
      {
        path: 'learn-hub/content/:vId',
        data: {
          pageTitle: 'Soft Skills Content',
          allowedRoles: LEARN_HUB_ROLES
        },
        loadComponent: () =>
          import('./features/learn-hub/soft-skills-content/soft-skills-content')
            .then(m => m.SoftSkillsContent)
      },

      // -------------------- CONNECT PRODUCTION --------------------
      {
        path: 'connect/production',
        data: {
          pageTitle: 'Production',
          allowedRoles: CONNECT_ROLES
        },
        loadComponent: () =>
          import('./features/connect/production/production-list/production-list')
            .then(m => m.ProductionList)
      },

      // -------------------- LEARN HUB TECHNICAL SETTINGS --------------------
      {
        path: 'learn-hub/technical-skills-setting/add-and-update-main-menu',
        data: {
          pageTitle: 'Technical Skills Process',
          allowedRoles: LMS_ADMIN_ROLES,
          mode: 'process'
        },
        loadComponent: () =>
          import('./features/learn-hub/technical-skill/technical-setting/technical-setting')
            .then(m => m.TechnicalSetting)
      },
      {
        path: 'learn-hub/technical-skills-setting/add-and-update-modules',
        data: {
          pageTitle: 'Technical Skills Module',
          allowedRoles: LMS_ADMIN_ROLES,
          mode: 'module'
        },
        loadComponent: () =>
          import('./features/learn-hub/technical-skill/technical-setting/technical-setting')
            .then(m => m.TechnicalSetting)
      },
      {
        path: 'learn-hub/technical-skills-setting/add-and-update-sub-menu',
        data: {
          pageTitle: 'Technical Skills Sub Menu',
          allowedRoles: LMS_ADMIN_ROLES,
          mode: 'submodule'
        },
        loadComponent: () =>
          import('./features/learn-hub/technical-skill/technical-setting/technical-setting')
            .then(m => m.TechnicalSetting)
      },
      {
        path: 'learn-hub/technical-skills-setting/add-and-update-course-menu',
        data: {
          pageTitle: 'Technical Skills Course',
          allowedRoles: LMS_ADMIN_ROLES,
          mode: 'course'
        },
        loadComponent: () =>
          import('./features/learn-hub/technical-skill/technical-setting/technical-setting')
            .then(m => m.TechnicalSetting)
      },

      // -------------------- CONNECT REPORTS --------------------
      {
        path: 'connect/reports',
        data: {
          pageTitle: 'Reports',
          allowedRoles: CONNECT_ROLES
        },
        loadComponent: () =>
          import('./features/connect/reports/reports/reports')
            .then(m => m.Reports)
      }
    ]
  },

  // -------------------- UNKNOWN ROUTES --------------------
  {
    path: '**',
    redirectTo: 'login'
  }
];
