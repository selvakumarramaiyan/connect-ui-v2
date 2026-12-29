import { Component, DestroyRef, ViewChild, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { environment } from '../../../../environments/environment';
import { GlobalTable, GridActionEvent } from '../../../shared/components/global-table/global-table';
import { ClientRecord } from '../../../core/interface/client/client.models';
import { ClientSelectionService } from '../../../core/services/client-selection.service';

@Component({
  selector: 'app-client-list',
  standalone: true,
  imports: [GlobalTable, ButtonModule, ToastModule, ConfirmDialogModule],
  providers: [ConfirmationService, MessageService],
  templateUrl: './client-list.html',
  styleUrl: './client-list.scss',
})
export class ClientList {
  // Dependencies
  private readonly router = inject(Router);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  // State
  readonly isDeleting = signal(false);

  private readonly clientSelection = inject(ClientSelectionService);

  // Global Table
  @ViewChild(GlobalTable) grid?: GlobalTable<ClientRecord>;

  // API Endpoint
  // readonly endpoint = `${environment.apiBaseUrl}/api/Clients/grid`;
  private readonly clientsUrl = `${environment.apiBaseUrl}/api/Clients`;
  readonly endpoint = `${this.clientsUrl}/grid`;
  private readonly clientFormRoute = '/app/connect/workspace';

  // Add Client
  addClient(): void {
    this.clientSelection.clear();
    void this.router.navigate([this.clientFormRoute], {
      queryParams: { mode: 'add' }
    });
  }

  // View Client
  viewClient(client: ClientRecord): void {
    const id = this.getClientId(client);

    if (id === null) {
      this.showError('Client ID is missing.');
      return;
    }
    this.setSelectedClient(client);

    void this.router.navigate([this.clientFormRoute], {
      queryParams: { mode: 'view', id },
      state: { client },
    });
  }

  // Edit Client
  editClient(client: ClientRecord): void {
    const id = this.getClientId(client);

    if (id === null) {
      this.showError('Client ID is missing.');
      return;
    }
    this.setSelectedClient(client);

    void this.router.navigate([this.clientFormRoute], {
      queryParams: { mode: 'edit', id },
      state: { client },
    });
  }

  // Handle GlobalTable Actions
  onAction(event: GridActionEvent<Record<string, any>>): void {
    const client = event.row as ClientRecord;

    switch (event.method) {
      case 'viewClient':
        this.viewClient(client);
        break;
      case 'editClient':
        this.editClient(client);
        break;
      case 'deleteClient':
      case 'deactivateClient':
        this.deleteClient(client);
        break;
      case 'restoreClient':
        this.restoreClient(client);
        break;
      default:
        this.messageService.add({
          severity: 'warn',
          summary: 'Action Not Configured',
          detail: `No handler is configured for ${event.method}.`,
          life: 1000,
        });
    }
  }

  // Client ID Helper
  private getClientId(client: ClientRecord): number | null {
    const id = client.clientId ?? client.clientID ?? client.id;

    return id !== undefined && Number.isSafeInteger(id) && id > 0 ? id : null;
  }

  // Delete / Deactivate Client
  deleteClient(client: ClientRecord): void {
    if (this.isDeleting()) return;

    const clientId = this.getClientId(client);
    if (clientId === null) {
      this.showError('Client ID is missing.');
      return;
    }

    this.confirmationService.confirm({
      header: 'Delete Client',
      message: `Are you sure you want to delete ${client.clientName ?? 'this client'}? All related Process, Sub-Processes, activity and its related documents will also be deleted automatically`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => {
        if (this.isDeleting()) return;

        this.isDeleting.set(true);
        this.http
          .delete<{ success?: boolean; message?: string } | null>(`${this.clientsUrl}/${clientId}`)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.isDeleting.set(false)),
          )
          .subscribe({
            next: (response) => {
              // Supports 204 No Content and standard API response
              if (response?.success === false) {
                this.messageService.add({
                  severity: 'error',
                  summary: 'Delete Failed',
                  detail: response.message || 'Unable to delete client.',
                  life: 1000,
                });
                return;
              }

              this.messageService.add({
                severity: 'success',
                summary: 'Client Deleted',
                detail: response?.message || 'Client deleted successfully.',
                life: 1000,
              });

              // Refresh GlobalTable using the API
              this.grid?.reload();
            },
            error: (error: HttpErrorResponse) => {
              this.messageService.add({
                severity: 'error',
                summary: 'Delete Failed',
                detail: error.error?.message || 'Unable to delete client. Please try again.',
                life: 1000,
              });
            },
          });
      },
    });
  }

  // Restore Client
  restoreClient(client: ClientRecord): void {
    const id = this.getClientId(client);
    if (id === null) {
      this.showError('Client ID is missing.');
      return;
    }

    // Connect the restore endpoint when available.
    this.messageService.add({
      severity: 'info',
      summary: 'Restore Not Configured',
      detail: 'Client restore API integration is pending.',
      life: 1000,
    });
  }

  // Export Currently Loaded API Page
  async exportExcel(): Promise<void> {
    try {
      await this.grid?.exportExcel();
    } catch (error) {
      console.error('Client Excel export failed:', error);
      this.showError('Unable to export clients to Excel.');
    }
  }

  // Error Notification
  private showError(detail: string): void {
    this.messageService.add({
      severity: 'error',
      summary: 'Error',
      detail,
      life: 1000,
    });
  }
  // Set Selected Client
  private setSelectedClient(client: ClientRecord): void {
    const id = this.getClientId(client);

    if (id === null) return;

    this.clientSelection.selectClient({
      id,
      name: client.clientName ?? 'Unknown Client',
    });
  }
}
