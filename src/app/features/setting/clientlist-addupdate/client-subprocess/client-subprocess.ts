import { Component, DestroyRef, Input, OnChanges, OnInit, SimpleChanges, computed, inject, signal, ViewChild } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, startWith, forkJoin } from 'rxjs';
import { InputTextModule } from 'primeng/inputtext';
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
import { ProcessRecord, SubprocessRecord } from '../../../../core/interface/client/client.models';
import { parseDateTime, formatDateTime } from '../../../../shared/utils/date.utils';
import { DateTimePicker } from '../../../../shared/components/date-time-picker/date-time-picker';

@Component({
  selector: 'app-client-subprocess',
  standalone: true,
  imports: [ReactiveFormsModule, InputTextModule, DatePickerModule, SelectModule, ToggleSwitchModule, DateTimePicker,
    ToastModule, ConfirmDialogModule, ButtonModule, GlobalTable],
  providers: [MessageService, ConfirmationService],
  templateUrl: './client-subprocess.html'
})

export class ClientSubprocess implements OnInit, OnChanges {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messages = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly excelExport = inject(ExcelExportService);
  readonly viewingSubprocessId = signal<number | null>(null);

  @Input() clientId = 0;
  @Input() readOnly = false;
  @ViewChild(GlobalTable) grid?: GlobalTable<any>;

  readonly processes = signal<ProcessRecord[]>([]);
  readonly subprocesses = signal<SubprocessRecord[]>([]);
  readonly loadingProcesses = signal(false);
  readonly loadingSubprocesses = signal(false);
  readonly savingSubprocess = signal(false);
  readonly editingSubprocessId = signal<number | null>(null);
  readonly deleting = signal(false);
  readonly subprocessSearch = signal('');

  // Client-Specific Process Options
  readonly clientProcessOptions = computed(() =>
    this.processes()
      .filter(item => item.active === 1 || item.compiledId === this.subprocessForm.controls.parentId.value)
      .map(item => ({
        label: item.process,
        value: item.compiledId
      }))
  );

  private readonly baseUrl = environment.apiBaseUrl;
  private get subprocessEndpoint(): string { return `${this.baseUrl}/api/Clients/${this.clientId}/subprocesses`; }
  get subProcessesGridEndpoint(): string { return `${this.baseUrl}/api/Clients/${this.clientId}/subprocesses/grid`; }
  private requestVersion = 0;

  readonly subprocessForm = this.fb.nonNullable.group({
    parentId: [0, [Validators.required, Validators.min(1)]],
    subProcess: ['', [
      Validators.required,
      Validators.pattern(/\S/),
      Validators.maxLength(500)
    ]],
    effDate: this.fb.control<Date | null>(null, Validators.required),
    active: [true],
    terminationDate: this.fb.control<Date | null>(null)
  });

  readonly processNames = computed(() => {
    const names = new Map<number, string>();

    for (const item of this.processes()) {
      names.set(item.compiledId, item.process);
      names.set(item.psid, item.process);
    }

    return names;
  });

  readonly filteredSubprocesses = computed(() => {
    const keyword = this.subprocessSearch().trim().toLowerCase();
    if (!keyword) return this.subprocesses();
    return this.subprocesses().filter(item =>
      [
        this.getProcessName(item.parentId),
        item.subProcess,
        item.effDate,
        item.active === 1 ? 'Active' : 'Inactive'
      ].some(value => String(value ?? '').toLowerCase().includes(keyword))
    );
  });

  ngOnInit(): void {
    this.subprocessForm.controls.active.valueChanges
      .pipe(startWith(this.subprocessForm.controls.active.value), takeUntilDestroyed(this.destroyRef))
      .subscribe(active => {
        const control = this.subprocessForm.controls.terminationDate;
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
      this.cancelSubprocessEdit();
      this.processes.set([]);
      this.subprocesses.set([]);
      if (this.clientId > 0) this.loadAll();
    }
  }

  private applyReadOnly(): void {
    if (this.readOnly || this.viewingSubprocessId() !== null) {
      this.subprocessForm.disable({ emitEvent: false });
    } else {
      this.subprocessForm.enable({ emitEvent: false });
    }
  }

  getFieldError(formType: 'subprocess', field: string): boolean {
    const control = this.subprocessForm.get(field);
    return !!control && control.invalid && (control.touched || control.dirty);
  }

  getProcessName(psid: number): string {
    return this.processNames().get(psid) ?? '-';
  }

  private getErrorMessage(error: HttpErrorResponse, fallback: string): string {
    return typeof error.error?.message === 'string' ? error.error.message : fallback;
  }

  loadAll(): void {
    if (this.clientId <= 0) return;
    const clientId = this.clientId;
    const version = this.requestVersion;
    this.loadingProcesses.set(true);
    this.loadingSubprocesses.set(true);
    forkJoin({
      processes: this.http.get<ApiResponse<ProcessRecord[]>>(
        `${this.baseUrl}/api/Clients/${clientId}/processes`,
        { params: { includeInactive: 'false' } }
      ),
      subprocesses: this.http.get<ApiResponse<SubprocessRecord[]>>(
        `${this.baseUrl}/api/Clients/${clientId}/subprocesses`,
        { params: { includeInactive: 'false' } }
      )
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) {
            this.loadingProcesses.set(false);
            this.loadingSubprocesses.set(false);
          }
        })
      )
      .subscribe({
        next: ({ processes, subprocesses }) => {
          if (version !== this.requestVersion) return;
          if (processes.success && Array.isArray(processes.data)) {
            this.processes.set(processes.data);
          } else {
            showMessage(this.messages, 'error', 'Process Load Failed',
              processes.message || 'Unable to load processes.');
          }
          if (subprocesses.success && Array.isArray(subprocesses.data)) {
            this.subprocesses.set(subprocesses.data);
          } else {
            showMessage(this.messages, 'error', 'Subprocess Load Failed',
              subprocesses.message || 'Unable to load subprocesses.');
          }
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Load Failed',
            this.getErrorMessage(error, 'Unable to load processes and subprocesses.'));
        }
      });
  }

  loadSubprocesses(): void {
    if (this.clientId <= 0) return;
    const clientId = this.clientId;
    const version = this.requestVersion;
    this.loadingSubprocesses.set(true);
    this.http.get<ApiResponse<SubprocessRecord[]>>(
      `${this.baseUrl}/api/Clients/${clientId}/subprocesses`,
      { params: { includeInactive: 'false' } }
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) this.loadingSubprocesses.set(false);
        })
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (response.success && Array.isArray(response.data)) {
            this.subprocesses.set(response.data);
          } else {
            showMessage(this.messages, 'error', 'Load Failed',
              response.message || 'Unable to load subprocesses.');
          }
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Load Failed',
            this.getErrorMessage(error, 'Unable to load subprocesses.'));
        }
      });
  }

  // -------------------- LOAD SUBPROCESS FOR VIEW / EDIT --------------------
  editSubprocess(compiledId: number, viewOnly = false): void {
    if ((!viewOnly && this.readOnly) || this.loadingSubprocesses() || this.savingSubprocess()) return;
    if (!Number.isSafeInteger(compiledId) || compiledId <= 0) return;

    const clientId = this.clientId;
    const version = this.requestVersion;

    this.loadingSubprocesses.set(true);

    this.http.get<ApiResponse<SubprocessRecord>>(`${this.subprocessEndpoint}/${compiledId}`)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (version === this.requestVersion) this.loadingSubprocesses.set(false);
        })
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion || clientId !== this.clientId) return;

          if (!response.success || !response.data) {
            showMessage(this.messages, 'error', 'Load Failed', response.message || 'Unable to load subprocess.');
            return;
          }

          const data = response.data;

          if (data.clientId !== clientId) {
            showMessage(this.messages, 'error', 'Invalid Subprocess', 'This subprocess does not belong to the selected client.');
            return;
          }

          const selectedProcess = this.processes().find(
            item => item.psid === data.parentId || item.compiledId === data.parentId
          );

          this.editingSubprocessId.set(viewOnly ? null : data.compiledId);
          this.viewingSubprocessId.set(viewOnly ? data.compiledId : null);

          this.subprocessForm.patchValue({
            parentId: selectedProcess?.compiledId ?? 0,
            subProcess: data.subProcess ?? '',
            effDate: parseDateTime(data.effDate),
            active: data.active === 1,
            terminationDate: data.active === 1 ? null : parseDateTime(data.termDate)
          });

          this.subprocessForm.markAsPristine();
          this.subprocessForm.markAsUntouched();
          this.applyReadOnly();
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Load Failed', this.getErrorMessage(error, 'Unable to load subprocess.'));
        }
      });
  }

  saveSubprocess(): void {
    if (this.readOnly || this.viewingSubprocessId() !== null || this.savingSubprocess() || this.loadingSubprocesses() || this.deleting()) return;
    if (!this.validateClient()) return;
    this.subprocessForm.markAllAsTouched();
    if (this.subprocessForm.invalid) {
      showMessage(this.messages, 'warn', 'Validation Required',
        'Please complete the required subprocess fields.');
      return;
    }
    const values = this.subprocessForm.getRawValue();

    const selectedProcess = this.processes().find(
      item => item.compiledId === values.parentId && item.active === 1
    );

    if (!selectedProcess || !Number.isSafeInteger(selectedProcess.psid) || selectedProcess.psid <= 0) {
      showMessage(this.messages, 'warn', 'Invalid Process',
        'Please select a valid process.');
      return;
    }
    const isUpdate = this.editingSubprocessId() !== null;
    const clientId = this.clientId;
    const version = this.requestVersion;
    const payload = {
      compiledId: this.editingSubprocessId() ?? 0,
      clientId: this.clientId,
      parentId: selectedProcess.psid,
      subProcess: values.subProcess.trim(),
      active: values.active ? 1 : 0,
      effDate: formatDateTime(values.effDate),
      termDate: values.active ? null : formatDateTime(values.terminationDate)
    };
    this.savingSubprocess.set(true);
    this.http.post<ApiResponse<unknown> | null>(this.subprocessEndpoint, payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.savingSubprocess.set(false))
      )
      .subscribe({
        next: response => {
          if (version !== this.requestVersion) return;
          if (response?.success === false) {
            showMessage(this.messages, 'error', 'Save Failed',
              response.message || 'Unable to save subprocess.');
            return;
          }
          showMessage(this.messages, 'success',
            isUpdate ? 'Subprocess Updated' : 'Subprocess Added',
            response?.message || 'Subprocess saved successfully.');
          this.cancelSubprocessEdit();
          this.loadSubprocesses();
          this.grid?.page.set(1);
          this.grid?.reload();
        },
        error: (error: HttpErrorResponse) => {
          if (version !== this.requestVersion) return;
          showMessage(this.messages, 'error', 'Save Failed',
            this.getErrorMessage(error, 'Unable to save subprocess.'));
        }
      });
  }

  deleteSubprocess(compiledId: number): void {
    if (this.readOnly || this.deleting() || this.savingSubprocess()) return;
    if (!Number.isSafeInteger(compiledId) || compiledId <= 0) return;
    const subprocess = this.subprocesses().find(item => item.compiledId === compiledId);
    this.confirmationService.confirm({
      header: 'Delete Subprocess',
      message: `Are you sure you want to delete ${subprocess?.subProcess ?? 'this subprocess'}? All related activity and its related documents will also be deleted automatically.`,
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
          `${this.subprocessEndpoint}/${compiledId}`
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
                  response.message || 'Unable to delete subprocess.');
                return;
              }
              showMessage(this.messages, 'success', 'Subprocess Deleted',
                response?.message || 'Subprocess deleted successfully.');
              if (this.editingSubprocessId() === compiledId) this.cancelSubprocessEdit();
              this.loadSubprocesses();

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
                this.getErrorMessage(error, 'Unable to delete subprocess.'));
            }
          });
      }
    });
  }

  private validateClient(): boolean {
    if (Number.isSafeInteger(this.clientId) && this.clientId > 0) return true;
    showMessage(this.messages, 'warn', 'Client Required',
      'Please save Client Demographics before adding subprocesses.');
    return false;
  }

  // -------------------- RESET SUBPROCESS FORM --------------------
  cancelSubprocessEdit(): void {
    this.editingSubprocessId.set(null);
    this.viewingSubprocessId.set(null);

    this.subprocessForm.reset({
      parentId: 0,
      subProcess: '',
      effDate: null,
      active: true,
      terminationDate: null
    });

    this.applyReadOnly();
  }

  async exportSubprocesses(): Promise<void> {
    const data = this.filteredSubprocesses().map(item => ({
      process: this.getProcessName(item.parentId),
      subProcess: item.subProcess,
      effDate: item.effDate,
      active: item.active
    }));
    if (!data.length) {
      showMessage(this.messages, 'warn', 'No Data', 'No subprocesses available to export.');
      return;
    }
    try {
      await this.excelExport.export({
        fileName: `CONNECT_Client_Subprocesses_${this.clientId}.xlsx`,
        sheetName: 'Subprocesses',
        columns: [
          { header: 'Process', key: 'process', width: 35 },
          { header: 'Subprocess', key: 'subProcess', width: 35 },
          { header: 'Effective Date', key: 'effDate', width: 20, type: 'date' },
          { header: 'Status', key: 'active', width: 15, type: 'number' }
        ],
        data
      });
    } catch (error) {
      console.error('Subprocess Excel export failed:', error);
      showMessage(this.messages, 'error', 'Export Failed', 'Unable to export subprocesses.');
    }
  }

  // -------------------- GLOBAL GRID ACTIONS --------------------
  onSubProcessAction(event: GridActionEvent<Record<string, any>>): void {
    const sub = event.row as SubprocessRecord;

    switch (event.method) {
      case 'viewProcess':
        this.editSubprocess(sub.compiledId, true);
        break;

      case 'editSubProcess':
        this.editSubprocess(sub.compiledId);
        break;

      case 'deleteSubProcess':
        this.deleteSubprocess(sub.compiledId);
        break;

      default:
        showMessage(this.messages, 'warn', 'Action Not Configured', `No handler is configured for ${event.method}.`);
    }
  }

}
