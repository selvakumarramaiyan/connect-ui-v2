import { ALL_APP_ROLES, CONNECT_ROLES } from '../../core/constants/role-permissions';
import { UserRole } from '../../core/enums/user-role.enum';
import { SidebarMenuItem, SidebarProject } from '../../core/interface/sidebar-menu.models';

// --------------------------- INTERFACES ---------------------------
interface MenuDefinition {
  label: string;
  icon?: string;
  route?: string;
  children?: MenuDefinition[];
  allowedRoles?: readonly UserRole[];
}

interface ProjectDefinition {
  id: string;
  label: string;
  icon: string;
  items: MenuDefinition[];
}

// --------------------------- ROLE PERMISSIONS ---------------------------
const SUPER_ADMIN_ONLY: readonly UserRole[] = [UserRole.SuperAdmin];
const LMS_ADMIN_ROLES: readonly UserRole[] = [UserRole.SuperAdmin, UserRole.LMSAdmin];
const LEARN_HUB_ROLES: readonly UserRole[] = [
  UserRole.SuperAdmin,
  UserRole.Auditor,
  UserRole.User,
  UserRole.Client,
  UserRole.TeamLead,
  UserRole.Manager,
  UserRole.LMSAdmin,
  UserRole.Bot,
  UserRole.PracticeLead,
];

// --------------------------- MENU HELPERS ---------------------------
function page(
  label: string,
  icon = 'pi pi-circle',
  allowedRoles?: readonly UserRole[],
  route?: string,
): MenuDefinition {
  return { label, icon, allowedRoles, route };
}

function group(
  label: string,
  children: MenuDefinition[],
  icon = 'pi pi-folder',
  allowedRoles?: readonly UserRole[],
): MenuDefinition {
  return { label, icon, children, allowedRoles };
}

function trainingSettingPage(label: string, action: string): MenuDefinition {
  return page(
    label,
    'pi pi-circle',
    LMS_ADMIN_ROLES,
    `/app/learn-hub/soft-skills-training-setting/${action}`,
  );
}

// -------------------- TECHNICAL SKILLS SETTING PAGE --------------------
function technicalSettingPage(label: string, action: string): MenuDefinition {
  return page(
    label,
    'pi pi-circle',
    LMS_ADMIN_ROLES,
    `/app/learn-hub/technical-skills-setting/${action}`
  );
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// --------------------------- MENU PROCESSING ---------------------------
function filterMenusByRole(items: MenuDefinition[], role: UserRole): MenuDefinition[] {
  return items.flatMap((item) => {
    if (item.allowedRoles?.length && !item.allowedRoles.includes(role)) return [];
    if (!item.children) return [item];

    const children = filterMenusByRole(item.children, role);
    if (!children.length && item.label !== 'Soft Skills') return [];

    return [{ ...item, children }];
  });
}

function buildItems(items: MenuDefinition[], path: string[]): SidebarMenuItem[] {
  return items.map((item) => {
    const currentPath = [...path, slug(item.label)];

    return {
      id: currentPath.join('-'),
      label: item.label,
      icon: item.icon,
      ...(item.children !== undefined
        ? { children: buildItems(item.children, currentPath) }
        : { route: item.route ?? `/app/${currentPath.join('/')}` }),
    };
  });
}

function project(definition: ProjectDefinition, items: MenuDefinition[]): SidebarProject {
  return {
    id: definition.id,
    label: definition.label,
    icon: definition.icon,
    items: buildItems(items, [definition.id]),
  };
}

// --------------------------- SIDEBAR PROJECT DEFINITIONS ---------------------------
const PROJECT_DEFINITIONS: ProjectDefinition[] = [
  // CONNECT
  {
    id: 'connect',
    label: 'Connect',
    icon: 'pi pi-desktop',
    items: [
      page('Home', 'pi pi-home', CONNECT_ROLES, '/app/connect/home'),
      page('Workspace', 'pi pi-th-large', CONNECT_ROLES, '/app/connect/workspace'),
      group(
        'Setting',
        [
          page('User Management'),
          page('Client Management'),
          group('Masters', [page('Role Types')], 'pi pi-sitemap')
        ],
        'pi pi-cog',
        SUPER_ADMIN_ONLY
      )
    ]
  },
  // LEARN HUB
  {
    id: 'learn-hub',
    label: 'Learn Hub',
    icon: 'pi pi-book',
    items: [
      group(
        'Soft Skills',
        [
          group(
            'Settings',
            [
              trainingSettingPage('Add and Update Process', 'add-and-update-process'),
              trainingSettingPage('Add and Update Module', 'add-and-update-module'),
              trainingSettingPage('Add and Update SubProcess', 'add-and-update-subprocess'),
            ],
            'pi pi-cog',
            LMS_ADMIN_ROLES,
          ),
        ],
        'pi pi-users',
      ),

      group(
        'Technical Skills',
        [
          group('Home', [page('Dashboard'), page('Pre-Domain')], 'pi pi-home'),
          group(
            'Resource Center (Main Menu)',
            [
              group('Tax administration (Sub Menu)', [
                group('Basics (Modules)', [page('Tax Pre Domain (Course)')]),
              ]),
            ],
            'pi pi-book',
          ),
          group(
            'Menu Setting',
            [
              technicalSettingPage('Add and Update Main Menu', 'add-and-update-main-menu'),
              technicalSettingPage('Add and Update Modules', 'add-and-update-modules'),
              technicalSettingPage('Add and Update Sub Menu', 'add-and-update-sub-menu'),
              technicalSettingPage('Add and Update Course Menu', 'add-and-update-course-menu')
            ],
            'pi pi-cog',
            LMS_ADMIN_ROLES
          ),

          group('Add & View QA', [page('Add Question and Answer'), page('View & Update QA')]),
          group('Assign Module / Course', [
            page('Module Allocation'),
            page('Re-assign Course'),
            page('Assign Next Module'),
          ]),
          group(
            'Report',
            [
              page('User Performance Scorecard'),
              page('Time Monitor'),
              page('PreDomain Scorecard'),
              page('Users Reports'),
            ],
            'pi pi-chart-bar',
          ),
          group('Notification', [page('Update Notification')], 'pi pi-bell'),
          group('Add Updates', [page('Process Updates')]),
        ],
        'pi pi-desktop',
      ),

      group(
        'Security Protocols',
        [
          group('Home', [page('Dashboard'), page('Archives')], 'pi pi-home'),
          group(
            'Resource Center (Main Menu)',
            [group('Information Technology (Departments)', [page('Cybersecurity (Courses)')])],
            'pi pi-book',
          ),
          group(
            'Menu Setting',
            [
              page('Add and Update Main Menu'),
              page('Add and Update Departments'),
              page('Add and Update Courses'),
            ],
            'pi pi-cog',
            LMS_ADMIN_ROLES,
          ),
          group('Add & View QA', [page('Add Question and Answer')]),
          group(
            'Report',
            [page('Phishing Awareness Results'), page('POSH Awareness Results')],
            'pi pi-chart-bar',
          ),
          group('Unlock', [page('Unlock Access')], 'pi pi-lock-open'),
          group('Notification', [page('Update Notification')], 'pi pi-bell'),
        ],
        'pi pi-shield',
      ),

      group(
        'Skill Check',
        [
          group('Home', [page('Dashboard')], 'pi pi-home'),
          group(
            'Resource Center (Main Menu)',
            [page('Skill Check Assessment (Sub Menu)')],
            'pi pi-book',
          ),
          page('QA Upload', 'pi pi-circle', LMS_ADMIN_ROLES),
          page('Reports'),
          page('Approve 3rd Attempt'),
        ],
        'pi pi-check-circle',
      ),
    ],
  },
  // USER PROFILE
  {
    id: 'user-profile',
    label: 'User Profile',
    icon: 'pi pi-user',
    items: [
      page('My Profile', 'pi pi-user', undefined, '/app/connect/user-profile/my-profile'),
      page('Change Password', 'pi pi-lock', undefined, '/app/connect/user-profile/change-password'),
      page('Login History', 'pi pi-history', undefined, '/app/connect/user-profile/login-history'),
    ],
  },
];

// --------------------------- PROJECT ROLE ACCESS ---------------------------
function getAllowedProjectIds(role: UserRole): readonly string[] {
  if (!ALL_APP_ROLES.includes(role)) return [];

  // -------------------- LMS ADMIN --------------------
  if (role === UserRole.LMSAdmin) {
    return ['learn-hub', 'user-profile'];
  }

  // -------------------- CLIENT --------------------
  if (role === UserRole.Client) {
    return ['connect', 'user-profile'];
  }

  // -------------------- OTHER ROLES --------------------
  return ['connect', 'learn-hub', 'user-profile'];
}

// --------------------------- SIDEBAR PROJECT FILTERING ---------------------------
export function getSidebarProjectsByRole(
  role: UserRole | null,
  hasSelectedClient = false
): SidebarProject[] {
  if (role === null || !ALL_APP_ROLES.includes(role)) return [];

  const allowedProjectIds = getAllowedProjectIds(role);

  return PROJECT_DEFINITIONS
    .filter(definition => allowedProjectIds.includes(definition.id))
    .map(definition => {
      let items = filterMenusByRole(definition.items, role);

      if (definition.id === 'connect' && !hasSelectedClient) {
        items = items.filter(item => item.label !== 'Workspace');
      }

      return project(definition, items);
    })
    .filter(item => item.items.length > 0);
}

// --------------------------- DEFAULT SIDEBAR PROJECTS ---------------------------
export const SIDEBAR_PROJECTS: SidebarProject[] = getSidebarProjectsByRole(
  UserRole.SuperAdmin,
  true,
);
