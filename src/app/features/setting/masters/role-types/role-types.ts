import { Component, DestroyRef, inject, ViewChild } from '@angular/core';
import { HttpErrorResponse, HttpParams } from '@angular/common/http';
import { finalize } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { GlobalTable, GridActionEvent } from '../../../../shared/components/global-table/global-table';
import { ActivatedRoute, Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { MastersService } from '../../../../core/services/masters.service';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { RoleTypeGridRequest, RoleTypeGridResponse, RoleTypeResponseDto } from '../../../../core/interface/masters.models';

@Component({
  selector: 'app-role-types',
  standalone: true,
  imports: [GlobalTable, ButtonModule, ToastModule,
    ConfirmDialogModule, TooltipModule],
  providers: [MessageService, ConfirmationService],
  templateUrl: './role-types.html',
  styleUrl: './role-types.scss'
})

export class RoleTypes {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly roleTypesService = inject(MastersService);
  private readonly confirmationService = inject(ConfirmationService);

  @ViewChild(GlobalTable) grid?: GlobalTable;
  readonly endpoint = this.roleTypesService.baseUrl + '/grid';

  isLoading = false;
  roleTypes: RoleTypeResponseDto[] = [];
  gridResponse: RoleTypeGridResponse | null = null;

  gridRequest: RoleTypeGridRequest = {
    page: 1,
    pageSize: 10,
    search: null,
    sortBy: 'RoleName',
    sortDirection: 'asc',
    active: false
  };

  private buildGridParams(): HttpParams {
    const request = this.gridRequest;
    let params = new HttpParams()
      .set('page', request.page)
      .set('pageSize', request.pageSize)
      .set('sortBy', request.sortBy)
      .set('sortDirection', request.sortDirection);

    if (request.search?.trim()) {
      params = params.set('search', request.search.trim());
    }

    if (request.active !== null) {
      params = params.set('active', request.active);
    }
    return params;
  }

  loadRoleTypes(): void {
    this.isLoading = true;
    const params = this.buildGridParams();
    this.roleTypesService.getGrid(params)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoading = false)
      )
      .subscribe({
        next: response => {

          if (!response.success) {
            this.messageService.add({
              severity: 'error',
              summary: 'Error',
              detail: response.message || 'Unable to load role types.'
            });
            return;
          }

          this.gridResponse = response.data;
          this.roleTypes = response.data.items;

        },
        error: (error: HttpErrorResponse) => {
          console.error('Role Types Grid API Error:', error);
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: error.error?.message || 'Failed to load role types.'
          });
        }
      });
  }

  onPageChange(page: number, pageSize: number): void {
    this.gridRequest.page = page;
    this.gridRequest.pageSize = pageSize;
    this.loadRoleTypes();
  }

  onSearch(search: string): void {
    this.gridRequest.search = search;
    this.gridRequest.page = 1;
    this.loadRoleTypes();
  }

  onSort(sortBy: string, direction: 'asc' | 'desc'): void {
    this.gridRequest.sortBy = sortBy;
    this.gridRequest.sortDirection = direction;
    this.gridRequest.page = 1;
    this.loadRoleTypes();
  }

  onActiveChange(active: boolean): void {
    this.gridRequest.active = active;
    this.gridRequest.page = 1;
    this.loadRoleTypes();
  }

  addRoleType(): void {
    void this.router.navigate(['form'], {
      relativeTo: this.route,
      queryParams: { mode: 'add' }
    });
  }

  editRoleType(roleId: number): void {
    void this.router.navigate(['form'], {
      relativeTo: this.route,
      queryParams: { mode: 'edit', roleId }
    });
  }

  viewRoleType(roleId: number): void {
    void this.router.navigate(['form'], {
      relativeTo: this.route,
      queryParams: { mode: 'view', roleId }
    });
  }

  onAction(event: GridActionEvent<Record<string, any>>): void {
    const { method, row } = event;
    const roleId = Number(row['roleId']);

    if (!Number.isInteger(roleId) || roleId <= 0) {
      console.error('Invalid Role Type ID:', row);
      return;
    }

    switch (method) {
      case 'viewRole':
        this.viewRoleType(roleId);
        break;

      case 'editRole':
        this.editRoleType(roleId);
        break;

      case 'deactivateRole':
        this.deactivateRoleType(row as RoleTypeResponseDto);
        break;

      default:
        console.warn('Unknown Role Type action:', method);
        break;
    }
  }
  
  deactivateRoleType(role: RoleTypeResponseDto): void {
    if (this.isLoading || role.roleId <= 0) return;

    this.confirmationService.confirm({
      header: 'Deactivate Role Type',
      message: `Are you sure you want to deactivate "${role.roleName}"?`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Yes, Deactivate',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',

      accept: () => {
        this.isLoading = true;

        this.roleTypesService.deleteRoleType(role.roleId)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.isLoading = false)
          )
          .subscribe({
            next: response => {
              if (response?.success === false || response?.data === false) {
                this.messageService.add({
                  severity: 'error',
                  summary: 'Error',
                  detail: response?.message || 'Unable to deactivate Role Type.'
                });
                return;
              }

              this.messageService.add({
                severity: 'success',
                summary: 'Success',
                detail: response?.message || 'Role Type deactivated successfully.'
              });

              this.grid?.reload();
            },

            error: (error: HttpErrorResponse) => {
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: error.error?.message || 'Unable to deactivate Role Type.'
              });
            }
          });
      }
    });
  }

  exportExcel(): void {
    this.grid?.exportExcel();
  }
}