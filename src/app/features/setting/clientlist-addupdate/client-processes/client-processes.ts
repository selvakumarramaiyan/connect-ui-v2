import { Component, DestroyRef, Input, OnChanges, OnInit, SimpleChanges, inject, signal, ViewChild, computed } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, startWith } from 'rxjs';
import { DatePickerModule } from 'primeng/datepicker';
import { SelectModule } from 'primeng/select';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ConfirmationService, MessageService } from 'primeng/api';
import { environment } from '../../../../../environments/environment';
import { ExcelExportService } from '../../../../core/downloads/excel-export.service';
import { showMessage } from '../../../../shared/utils/notification.utils';
import { ApiResponse } from '../../../../core/auth/models/api-response.model';
import { ButtonModule } from 'primeng/button';
import { GlobalTable, GridActionEvent } from '../../../../shared/components/global-table/global-table';
import { InputNumberModule } from 'primeng/inputnumber';
import { ProcessMaster, ProcessOption, ProcessRecord } from '../../../../core/interface/client/client.models';
import { parseDateTime, formatDateTime } from '../../../../shared/utils/date.utils';
import { DateTimePicker } from '../../../../shared/components/date-time-picker/date-time-picker';

@Component({
  selector: 'app-client-processes',
  standalone: true,
  imports: [ReactiveFormsModule, DatePickerModule, SelectModule, ToggleSwitchModule, DateTimePicker,
    ToastModule, ConfirmDialogModule, InputNumberModule, ButtonModule, GlobalTable],
  providers: [MessageService, ConfirmationService],
  templateUrl: './client-processes.html'
})

export class ClientProcesses implements OnInit, OnChanges {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messages = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly excelExport = inject(ExcelExportService);

  @Input() clientId = 0;
  @Input() readOnly = false;
  @ViewChild(GlobalTable) grid?: GlobalTable<any>;

  readonly processes = signal<ProcessRecord[]>([]);
  readonly loadingProcesses = signal(false);
  readonly savingProcess = signal(false);
  readonly editingProcessId = signal<number | null>(null);
  readonly deleting = signal(false);
  readonly processSearch = signal('');
  readonly processOptions = signal<ProcessOption[]>([]);
  readonly loadingProcessOptions = signal(false);
  readonly viewingProcessId = signal<number | null>(null);

  private readonly baseUrl = environment.apiBaseUrl;
  private get processEndpoint(): string { return `${this.baseUrl}/api/Clients/${this.clientId}/processes`; }
  get processesGridEndpoint(): string { return `${this.baseUrl}/api/Clients/${this.clientId}/processes/grid`; }
  private readonly processMasterEndpoint = `${this.baseUrl}/api/process?includeInactive=false`;
  private requestVersion = 0;

  readonly processForm = this.fb.nonNullable.group({
    processId: [0, [Validators.required, Validators.min(1)]],
    fte: this.fb.control<number | null>(null, Validators.min(0)),
    effDate: this.fb.control<Date | null>(null, Validators.required),
    active: [true],
    terminationDate: this.fb.control<Date | null>(null)
  });

  readonly filteredProcesses = computed(() => {
    const keyword = this.processSearch().trim().toLowerCase();
    if (!keyword) return this.processes();
    return this.processes().filter(item =>
      [
        item.process,
        item.fte,
        item.effDate,
        item.active === 1 ? 'Active' : 'Inactive'
      ].some(value => String(value ?? '').toLowerCase().includes(keyword))
    );
  });

  ngOnInit(): void {
    this.loadProcessOptions();
    this.processForm.controls.active.valueChanges
      .pipe(startWith(this.processForm.controls.active.value), takeUntilDestroyed(this.destroyRef))
      .subscribe(active => {
        const control = this.processForm.controls.terminationDate;
        if (active) {
          control.clearValidators();
          control.setValue(null, { emitEvent: false });
          control.markAsUntouched();
        } else {
          control.setValidators(Validators.required);
        }
        control.updateValueAndValidity({ emitEvent: false });
      });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['readOnly']) this.applyReadOnly();
    if (changes['clientId']) {
      this.requestVersion++;
      this.cancelProcessEdit();
      this.processes.set([]);
      if (this.clientId > 0) this.loadProcesses();
    }
  }

  private applyReadOnly(): void {
    if (this.readOnly || this.viewingProcessId() !== null) {
      this.processForm.disable({ emitEvent: false });
    } else {
      this.processForm.enable({ emitEvent: false });
    }
  }

  getFieldError(formType: 'process', field: string): boolean {
    const control = this.processForm.get(field);
    return !!control && control.invalid && (control.touched || control.dirty);
  }

  private getErrorMessage(error: HttpErrorResponse, fallback: string): string {
    return typeof error.error?.message === 'string' ? error.error.message : fallback;
  }

  loadProcesses(): void {
    if (this.clientId <= 0) return;
    const clientId = this.clientId;
    const version = this.requestVersion;
    this.loadingProcesses.set(true);
    this.http.get<ApiResponse<ProcessRecord[]>>(
      `${this.baseUrl}/api/Clients/${clientId}/processes`,
      { params: { includeInactive: 'false' } }
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) this.loadingProcesses.set(false);
        })
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (response.success && Array.isArray(response.data)) {
            this.processes.set(response.data);
          } else {
            showMessage(this.messages, 'error', 'Load Failed',
              response.message || 'Unable to load processes.');
          }
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Load Failed',
            this.getErrorMessage(error, 'Unable to load processes.'));
        }
      });
  }

  // -------------------- LOAD PROCESS FOR VIEW / EDIT --------------------
  editProcess(compiledId: number, viewOnly = false): void {
    if ((!viewOnly && this.readOnly) || this.loadingProcesses() || this.savingProcess()) return;
    if (!Number.isSafeInteger(compiledId) || compiledId <= 0) return;

    const clientId = this.clientId;
    const version = this.requestVersion;

    this.loadingProcesses.set(true);

    this.http.get<ApiResponse<ProcessRecord>>(`${this.processEndpoint}/${compiledId}`)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) this.loadingProcesses.set(false);
        })
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion || clientId !== this.clientId) return;

          if (!response.success || !response.data) {
            showMessage(this.messages, 'error', 'Load Failed', response.message || 'Unable to load process.');
            return;
          }

          const data = response.data;

          if (data.clientId !== clientId) {
            showMessage(this.messages, 'error', 'Invalid Process', 'This process does not belong to the selected client.');
            return;
          }

          const selectedProcess = this.processOptions().find(
            item => item.label.trim().toLowerCase() === (data.process ?? '').trim().toLowerCase()
          );

          this.editingProcessId.set(viewOnly ? null : data.compiledId);
          this.viewingProcessId.set(viewOnly ? data.compiledId : null);

          this.processForm.patchValue({
            processId: selectedProcess?.value ?? 0,
            fte: data.fte ?? null,
            effDate: parseDateTime(data.effDate),
            active: data.active === 1,
            terminationDate: data.active === 1 ? null : parseDateTime(data.termDate)
          });

          this.processForm.markAsPristine();
          this.processForm.markAsUntouched();
          this.applyReadOnly();
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Load Failed', this.getErrorMessage(error, 'Unable to load process.'));
        }
      });
  }

  saveProcess(): void {
    if (this.readOnly || this.viewingProcessId() !== null || this.savingProcess() || this.loadingProcesses() || this.deleting()) return;
    if (!this.validateClient()) return;
    this.processForm.markAllAsTouched();
    if (this.processForm.invalid) {
      showMessage(this.messages, 'warn', 'Validation Required',
        'Please complete the required process fields.');
      return;
    }
    const values = this.processForm.getRawValue();
    const isUpdate = this.editingProcessId() !== null;
    const clientId = this.clientId;
    const version = this.requestVersion;
    const selectedProcess = this.processOptions().find(
      item => item.value === values.processId
    );
    if (!selectedProcess) {
      showMessage(this.messages, 'warn', 'Invalid Process', 'Please select a valid process.');
      return;
    }
    const payload = {
      compiledId: this.editingProcessId() ?? 0,
      clientId: this.clientId,
      process: selectedProcess.label,
      effDate: formatDateTime(values.effDate),
      fte: values.fte,
      active: values.active ? 1 : 0,
      termDate: values.active ? null : formatDateTime(values.terminationDate)
    };
    this.savingProcess.set(true);
    this.http.post<ApiResponse<unknown> | null>(this.processEndpoint, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.savingProcess.set(false))
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (response?.success === false) {
            showMessage(this.messages, 'error', 'Save Failed',
              response.message || 'Unable to save process.');
            return;
          }
          showMessage(this.messages, 'success',
            isUpdate ? 'Process Updated' : 'Process Added',
            response?.message || 'Process saved successfully.');
          this.cancelProcessEdit();
          this.loadProcesses();
          this.grid?.page.set(1);
          this.grid?.reload();
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Save Failed',
            this.getErrorMessage(error, 'Unable to save process.'));
        }
      });
  }

  deleteProcess(compiledId: number): void {
    if (this.readOnly || this.deleting() || this.savingProcess()) return;
    if (!Number.isSafeInteger(compiledId) || compiledId <= 0) return;
    const process = this.processes().find(item => item.compiledId === compiledId);
    this.confirmationService.confirm({
      header: 'Delete Process',
      message: `Are you sure you want to delete ${process?.process ?? 'this process'}? All related Sub-Processes, activity and its related documents will also be deleted automatically`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      accept: () => {
        if (this.deleting()) return;
        const version = this.requestVersion;
        this.deleting.set(true);
        this.http.delete<ApiResponse<unknown> | null>(
          `${this.processEndpoint}/${compiledId}`
        )
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.deleting.set(false))
          )
          .subscribe({
            next: response => {
              if (version !== this.requestVersion) return;
              if (response?.success === false) {
                showMessage(this.messages, 'error', 'Delete Failed',
                  response.message || 'Unable to delete process.');
                return;
              }
              showMessage(this.messages, 'success', 'Process Deleted',
                response?.message || 'Process deleted successfully.');
              if (this.editingProcessId() === compiledId) this.cancelProcessEdit();
              this.loadProcesses();

              const grid = this.grid;
              if (grid) {
                if (grid.rows().length === 1 && grid.page() > 1) {
                  grid.page.set(grid.page() - 1);
                }

                grid.reload();
              }
            },
            error: (error: HttpErrorResponse) => {
              if (version !== this.requestVersion) return;
              showMessage(this.messages, 'error', 'Delete Failed',
                this.getErrorMessage(error, 'Unable to delete process.'));
            }
          });
      }
    });
  }

  private validateClient(): boolean {
    if (Number.isSafeInteger(this.clientId) && this.clientId > 0) return true;
    showMessage(this.messages, 'warn', 'Client Required',
      'Please save Client Demographics before adding processes.');
    return false;
  }

  // -------------------- RESET PROCESS FORM --------------------
  cancelProcessEdit(): void {
    this.editingProcessId.set(null);
    this.viewingProcessId.set(null);

    this.processForm.reset({
      processId: 0,
      fte: null,
      effDate: null,
      active: true,
      terminationDate: null
    });

    this.applyReadOnly();
  }

  async exportProcesses(): Promise<void> {
    const data = this.filteredProcesses();
    if (!data.length) {
      showMessage(this.messages, 'warn', 'No Data', 'No processes available to export.');
      return;
    }
    try {
      await this.excelExport.export({
        fileName: `CONNECT_Client_Processes_${this.clientId}.xlsx`,
        sheetName: 'Processes',
        columns: [
          { header: 'Process', key: 'process', width: 35 },
          { header: 'FTE', key: 'fte', width: 15, type: 'number' },
          { header: 'Effective Date', key: 'effDate', width: 20, type: 'date' },
          { header: 'Status', key: 'active', width: 15, type: 'number' }
        ],
        data
      });
    } catch (error) {
      console.error('Process Excel export failed:', error);
      showMessage(this.messages, 'error', 'Export Failed', 'Unable to export processes.');
    }
  }

  loadProcessOptions(): void {
    this.loadingProcessOptions.set(true);
    this.http.get<ApiResponse<ProcessMaster[]>>(this.processMasterEndpoint)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loadingProcessOptions.set(false))
      )
      .subscribe({
        next: response => {
          if (response.success && Array.isArray(response.data)) {
            this.processOptions.set(
              response.data.map(item => ({
                label: item.processName,
                value: item.id
              }))
            );
          } else {
            showMessage(
              this.messages,
              'error',
              'Load Failed',
              response.message || 'Unable to load process options.'
            );
          }
        },
        error: (error: HttpErrorResponse) => {
          showMessage(
            this.messages,
            'error',
            'Load Failed',
            error.error?.message || 'Unable to load process options.'
          );
        }
      });
  }

  // -------------------- GLOBAL GRID ACTIONS --------------------
  onProcessAction(event: GridActionEvent<Record<string, any>>): void {
    const process = event.row as ProcessRecord;

    switch (event.method) {
      case 'viewProcess':
        this.editProcess(process.compiledId, true);
        break;

      case 'editProcess':
        this.editProcess(process.compiledId);
        break;

      case 'deleteProcess':
        this.deleteProcess(process.compiledId);
        break;

      default:
        showMessage(this.messages, 'warn', 'Action Not Configured', `No handler is configured for ${event.method}.`);
    }
  }

}
