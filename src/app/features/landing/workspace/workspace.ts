import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ClientSelectionService } from '../../../core/services/client-selection.service';
import { SessionStateService } from '../../../core/services/session-state.service';
import { UserRole } from '../../../core/enums/user-role.enum';
import { ClientDocument } from '../../../core/interface/client/client.models';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { ClientAssign } from '../../setting/client-assign/client-assign';
import { ClientlistAddupdate } from '../../setting/clientlist-addupdate/clientlist-addupdate';
import { ProductionList } from '../../connect/production/production-list/production-list';
import { CapaTracker } from '../../connect/capa/capa-tracker/capa-tracker';
import { Button } from 'primeng/button';
import { MyDashboard } from '../../connect/myDashboard/my-dashboard/my-dashboard';
import { DocumentLanding } from "../../connect/documents/document-landing/document-landing";

type WorkspaceTab =
  | 'dashboard'
  | 'demographics'
  | 'production'
  | 'documents'
  | 'workforce'
  | 'issue-reporting'
  | 'billing'
  | 'reports';

type WorkspaceMode = 'add' | 'view' | 'edit';

interface WorkspaceMenu {
  id: WorkspaceTab;
  label: string;
  icon: string;
  description: string;
}

// Tabs available while creating a new client
const ADD_MODE_TABS: WorkspaceTab[] = ['demographics', 'documents', 'workforce'];

@Component({
  selector: 'app-workspace',
  standalone: true,
  imports: [
    ToastModule,
    ClientAssign,
    ClientlistAddupdate,
    ProductionList,
    CapaTracker,
    Button,
    MyDashboard,
    DocumentLanding,
  ],
  providers: [MessageService],
  templateUrl: './workspace.html',
  styleUrl: './workspace.scss',
})

export class Workspace {
  private readonly route = inject(ActivatedRoute);
  private readonly clientSelection = inject(ClientSelectionService);
  private readonly sessionState = inject(SessionStateService);
  private readonly router = inject(Router);

  // Selected Client (from header)
  readonly selectedClient = this.clientSelection.selectedClient;
  readonly clientId = this.clientSelection.selectedClientId;
  readonly clientName = this.clientSelection.selectedClientName;

  // Route Query Params (?mode=add|view|edit&id=123)
  private readonly queryParams = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });

  // Mode from the route. If absent (opened from the header), behaves like edit.
  readonly mode = computed<WorkspaceMode>(() => {
    const m = this.queryParams().get('mode');
    return m === 'add' || m === 'view' || m === 'edit' ? m : 'edit';
  });

  readonly isAddMode = computed(() => this.mode() === 'add');
  readonly isRouted = computed(() => this.queryParams().has('mode'));

  readonly routeClientId = computed<number | null>(() => {
    const raw = this.queryParams().get('id');
    if (raw === null) return null;
    const id = Number(raw);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  });

  // Set after a new client is saved in add mode
  readonly createdClientId = signal<number | null>(null);
  readonly createdClientName = signal<string | null>(null);

  // Client id used by all child components (0 = not saved yet)
  readonly editingId = computed(
    () => this.createdClientId() ?? this.routeClientId() ?? this.clientId() ?? 0,
  );

  // Name shown in the header, banner and child components
  readonly clientLabel = computed(() => {
    const created = this.createdClientName();
    if (created) return created;
    if (this.isAddMode()) return 'New Client';

    // Name passed from the list through router state (re-evaluates on param change)
    this.queryParams();
    const stateClient = history.state?.client as { clientName?: string } | undefined;

    return stateClient?.clientName ?? this.clientName() ?? '';
  });

  // Whether the workspace has anything to show
  readonly hasContext = computed(
    () => this.isAddMode() || this.routeClientId() !== null || !!this.selectedClient(),
  );

  // Used to recreate child components only when the loaded client changes
  readonly workspaceKey = computed(() =>
    this.isAddMode() ? 'add' : (this.routeClientId() ?? this.clientId() ?? 0),
  );

  // Preserve existing Client Management permissions
  readonly canAccessClientManagement = computed(
    () => this.sessionState.userRole() === UserRole.SuperAdmin,
  );

  // -------------------- WORKSPACE TAB PERMISSIONS --------------------
  readonly canViewProduction = computed(() =>
    this.sessionState.userRole() !== UserRole.Client
  );

  readonly canViewBilling = computed(() => {
    const role = this.sessionState.userRole();
    return role === UserRole.SuperAdmin || role === UserRole.Client;
  });

  // view => read-only; add/edit => editable (still requires permission)
  readonly readOnly = computed(() => this.mode() === 'view' || !this.canAccessClientManagement());

  // Workspace State
  readonly activeTab = signal<WorkspaceTab>('dashboard');
  readonly documents = signal<ClientDocument[]>([]);

  // -------------------- WORKSPACE MENU CONFIGURATION --------------------
  readonly allMenus: WorkspaceMenu[] = [
    {
      id: 'dashboard',
      label: 'My Dashboard',
      icon: 'pi pi-home',
      description: 'Overview of client operations and performance.',
    },
    {
      id: 'demographics',
      label: 'Client Info',
      icon: 'pi pi-building',
      description: 'View client information and business details.',
    },
    {
      id: 'documents',
      label: 'Documents',
      icon: 'pi pi-file',
      description: 'Access client documents and operational files.',
    },
    {
      id: 'workforce',
      label: 'Work Force',
      icon: 'pi pi-users',
      description: 'View assigned employees and workforce details.',
    },
    {
      id: 'production',
      label: 'Production',
      icon: 'pi pi-chart-bar',
      description: 'Manage production activities and daily tasks.',
    },
    {
      id: 'issue-reporting',
      label: 'Issue Reporting',
      icon: 'pi pi-flag',
      description: 'Report and track client-related issues.',
    },
    {
      id: 'billing',
      label: 'Billing',
      icon: 'pi pi-wallet',
      description: 'Manage client billing and invoice information.',
    },
    {
      id: 'reports',
      label: 'Reports',
      icon: 'pi pi-chart-line',
      description: 'Access operational and performance reports.',
    },
  ];

  // -------------------- FILTER WORKSPACE TABS BY ROLE --------------------
  readonly menus = computed(() =>
    this.allMenus.filter(menu => {
      if (menu.id === 'production') return this.canViewProduction();
      if (menu.id === 'billing') return this.canViewBilling();
      return true;
    })
  );

  readonly activeMenu = computed(() => this.menus().find(menu => menu.id === this.activeTab()));

  constructor() {
    // Reset workspace when the mode or the loaded client changes
    effect(() => {
      this.workspaceKey();
      const add = this.isAddMode();

      untracked(() => {
        this.activeTab.set(add ? 'demographics' : 'dashboard');
        this.documents.set([]);
        this.createdClientId.set(null);
        this.createdClientName.set(null);
      });
    });
  }

  // -------------------- WORKSPACE TAB ACCESS --------------------
  isTabEnabled(tab: WorkspaceTab): boolean {
    return this.menus().some(menu => menu.id === tab)
      && (!this.isAddMode() || ADD_MODE_TABS.includes(tab));
  }

  // -------------------- WORKSPACE TAB NAVIGATION --------------------
  selectTab(tab: WorkspaceTab): void {
    if (!this.isTabEnabled(tab)) return;
    this.activeTab.set(tab);
  }

  // -------------------- CLIENT INFO FINISH --------------------
  onClientInfoCompleted(): void {
    this.selectTab('documents');
  }

  // -------------------- DOCUMENTS FINISH --------------------
  onDocumentsCompleted(): void {
    this.selectTab('workforce');
  }

  // Call this when the Client Info form saves a new client
  onClientSaved(id: number, name?: string): void {
    this.createdClientId.set(id);
    this.createdClientName.set(name ?? null);
  }
  cancel(): void {
    void this.router.navigateByUrl('/app/connect/setting/client-management');
  }
}
