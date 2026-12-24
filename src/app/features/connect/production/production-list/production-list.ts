import { Component, computed, DestroyRef, ElementRef, inject, input, OnInit, signal, ViewChild } from '@angular/core';
import { MessageService, ConfirmationService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { DropdownOption, DropdownResolver, GlobalTable, GridActionEvent }
  from '../../../../shared/components/global-table/global-table';
import {
  ProductionGridItem, ProductionProcessOption, CreateProductionRequest,
  CreateProductionAuditRequest, ProductionDetailsResponse
}
  from '../../../../core/interface/production.models';
import { ProductionService } from '../../../../core/services/production.service';
import { FormsModule } from '@angular/forms';
import { DatePickerModule } from 'primeng/datepicker';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { CapaApiService } from '../../../../core/services/capa.service';
import { finalize, forkJoin, map, Observable, of, Subscription, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, DatePipe, formatDate } from '@angular/common';
import { ClientAssignService } from '../../../../core/services/client-assign.service';
import { DialogModule } from 'primeng/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { MiscellaneousService } from '../../../../core/services/miscellaneous.service';
import { MiscellaneousOption } from '../../../../core/interface/miscellaneous.models';

@Component({
  selector: 'app-production-list',
  standalone: true,
  imports: [GlobalTable, FormsModule, ButtonModule, ToastModule, ConfirmDialogModule,
    TooltipModule, SelectModule, InputTextModule, DatePickerModule, InputNumberModule,
    TextareaModule, DatePipe, DialogModule, SelectModule, FormsModule, CommonModule],
  providers: [MessageService, ConfirmationService],
  templateUrl: './production-list.html',
  styleUrl: './production-list.scss',
})

export class ProductionList implements OnInit {
  private readonly productionService = inject(ProductionService);
  private readonly capaService = inject(CapaApiService);
  private readonly clientAssignService = inject(ClientAssignService);
  private readonly miscellaneousService = inject(MiscellaneousService);

  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);

  readonly isProcessLoading = signal(false);
  readonly isSubProcessLoading = signal(false);
  readonly isActivityLoading = signal(false);
  readonly isProcessLocked = signal(false);

  readonly isTimerStarted = signal(false);
  readonly isPaused = signal(false);
  readonly isSaving = signal(false);
  readonly elapsedSeconds = signal(0);

  readonly processTime = computed(() => {
    const total = this.elapsedSeconds();

    return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
      .map((value) => String(value).padStart(2, '0'))
      .join(':');
  });

  private timerId: ReturnType<typeof setInterval> | null = null;
  private accumulatedMilliseconds = 0;
  private runningSince: number | null = null;
  private subProcessRequest?: Subscription;
  private activityRequest?: Subscription;

  readonly isAuditVisible = signal(false);
  readonly isAuditExpanded = signal(true);
  readonly isAuditSaving = signal(false);
  readonly isAuditPaused = signal(false);
  readonly isAuditTimerStarted = signal(false);
  readonly productionStatusOptions = signal<MiscellaneousOption[]>([]);
  readonly pauseCommentOptions = signal<MiscellaneousOption[]>([]);
  readonly isStatusLoading = signal(false);
  readonly isPauseCommentsLoading = signal(false);

  readonly pauseDialogVisible = signal(false);
  readonly pauseTarget = signal<'production' | 'audit'>('production');
  readonly selectedPauseComment = signal<string | null>(null);
  readonly pauseSubmitted = signal(false);
  readonly productionPauseComments = signal<string | null>(null);
  readonly auditPauseComments = signal<string | null>(null);
  readonly selectedAuditProductionId = signal<number | null>(null);

  @ViewChild('auditSection')
  private auditSection?: ElementRef<HTMLElement>;
  bdmOptions: DropdownOption[] = [];
  errorOptions: DropdownOption[] = [];
  readonly auditErrorOptions = signal<MiscellaneousOption[]>([]);
  readonly auditStatusOptions = signal<MiscellaneousOption[]>([]);
  readonly isAuditDropdownLoading = signal(false);
  readonly isEditMode = signal(false);
  readonly isEditLoading = signal(false);
  readonly selectedProductionId = signal<number | null>(null);
  readonly editProductionDetails =
    signal<ProductionDetailsResponse | null>(null);
  auditForm = this.getInitialAuditForm();

  @ViewChild(GlobalTable) grid?: GlobalTable<ProductionGridItem>;

  ngOnInit(): void {
    this.loadProcesses();

    this.destroyRef.onDestroy(() => {
      this.clearTimer();
      this.clearAuditTimer();
    });
    this.loadProductionStatuses();
  }

  private getInitialAuditForm() {
    return {
      error: null as string | number | null,
      errorCount: null as number | null,
      issueDescription: '',
      auditStatus: null as string | number | null,
      startTime: null as Date | null,
      endTime: null as Date | null
    };
  }

  loadProductionStatuses(): void {
    this.isStatusLoading.set(true);

    this.miscellaneousService
      .getDropdownOptions('Production_Status')
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isStatusLoading.set(false))
      )
      .subscribe({
        next: options => {
          this.productionStatusOptions.set(options);
        },
        error: () => {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: 'Unable to load production statuses.',
            life: 1000
          });
        }
      });
  }

  loadProcesses(): void {
    const clientId = this.clientId();

    if (clientId <= 0) return;

    this.isProcessLoading.set(true);

    this.capaService
      .getProcesses(clientId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isProcessLoading.set(false)),
      )
      .subscribe({
        next: (options) => {
          this.processOptions = options;
        },
        error: () => {
          this.showDropdownError('Process');
        },
      });
  }

  onProcessChange(processId: number | null): void {
    if (!processId || this.isProcessLocked()) return;

    const selectedProcess = this.processOptions.find(
      (item) => Number(item.value) === Number(processId),
    );

    if (!selectedProcess?.psid) {
      this.form.process = null;
      this.showDropdownError('Subprocess');
      return;
    }

    this.form.process = processId;
    this.form.subProcess = null;
    this.form.activityId = null;
    this.subProcessOptions = [];
    this.activityOptions = [];
    this.isProcessLocked.set(true);
    this.startTimer();
    this.loadSubProcesses(selectedProcess.psid);
  }

  loadSubProcesses(psid: number): void {
    this.subProcessRequest?.unsubscribe();
    this.activityRequest?.unsubscribe();
    this.subProcessOptions = [];
    this.activityOptions = [];
    this.isSubProcessLoading.set(true);
    this.subProcessRequest = this.capaService
      .getSubprocesses(this.clientId(), psid)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSubProcessLoading.set(false)),
      )
      .subscribe({
        next: (options) => {
          this.subProcessOptions = options;
        },
        error: () => {
          this.showDropdownError('Subprocess');
        },
      });
  }

  readonly showAuditDetails = computed(() =>
    this.isAuditVisible() || this.isEditMode()
  );

  onSubProcessChange(subProcessId: number | null): void {
    this.activityRequest?.unsubscribe();
    this.form.subProcess = subProcessId;
    this.form.activityId = null;
    this.activityOptions = [];
    if (!subProcessId || !this.form.process) return;
    if (this.clientId() === 6) return;
    this.loadActivities(Number(this.form.process), subProcessId);
  }

  loadActivities(processId: number, subProcessId: number): void {
    this.activityRequest?.unsubscribe();
    this.isActivityLoading.set(true);
    this.activityRequest = this.capaService
      .getActivities(this.clientId(), processId, subProcessId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isActivityLoading.set(false)),
      )
      .subscribe({
        next: (options) => {
          this.activityOptions = options;
        },
        error: () => {
          this.showDropdownError('Activity');
        },
      });
  }

  private loadAuditDropdowns(): void {
    if (
      this.isAuditDropdownLoading() || (this.auditErrorOptions().length > 0 &&
        this.auditStatusOptions().length > 0)) {
      return;
    }

    this.isAuditDropdownLoading.set(true);

    forkJoin({
      errors: this.miscellaneousService.getDropdownOptions('Production_Audit_Error'),
      statuses: this.miscellaneousService.getDropdownOptions('Audit_Status')
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isAuditDropdownLoading.set(false))
      )
      .subscribe({
        next: ({ errors, statuses }) => {
          this.auditErrorOptions.set(errors);
          this.auditStatusOptions.set(statuses);
        },
        error: (error: HttpErrorResponse | Error) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: (error instanceof HttpErrorResponse
              ? error.error?.message
              : error.message) || 'Unable to load audit dropdowns.'
          });
        }
      });
  }

  private showDropdownError(field: string): void {
    this.messageService.add({
      severity: 'error',
      summary: 'Loading Failed',
      detail: `Unable to load ${field} options.`,
      life: 1000,
    });
  }

  private startTimer(): void {
    if (this.isTimerStarted()) return;
    this.clearTimer();
    this.form.startTime = new Date();
    this.accumulatedMilliseconds = 0;
    this.runningSince = performance.now();
    this.elapsedSeconds.set(0);
    this.isTimerStarted.set(true);
    this.isPaused.set(false);
    this.runTimer();
  }

  private runTimer(): void {
    this.clearTimer();
    this.timerId = setInterval(() => {
      this.updateTimer();
    }, 1000);
  }

  private updateTimer(): void {
    const runningMilliseconds =
      this.runningSince !== null ? performance.now() - this.runningSince : 0;
    const totalMilliseconds = this.accumulatedMilliseconds + runningMilliseconds;
    this.elapsedSeconds.set(Math.floor(totalMilliseconds / 1000));
  }

  togglePause(): void {
    if (!this.isTimerStarted()) return;

    if (this.isPaused()) {
      this.runningSince = performance.now();
      this.isPaused.set(false);
      this.runTimer();
    } else {
      if (this.runningSince !== null) {
        this.accumulatedMilliseconds += performance.now() - this.runningSince;
      }

      this.runningSince = null;
      this.clearTimer();
      this.updateTimer();
      this.isPaused.set(true);
    }
  }

  private clearTimer(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  toggleAudit(): void {
    this.isAuditExpanded.update((value) => !value);
  }

  onAction(event: GridActionEvent<Record<string, any>>): void {
    const row = event.row as ProductionGridItem;
    switch (event.method) {
      case 'auditProduction':
        this.auditProduction(row);
        break;

      case 'editProduction':
        this.editProduction(event.row);
        break;

      case 'deleteProduction':
        // API integration later
        break;

      case 'assignProduction':
        // API integration later
        break;

      case 'resumeProduction':
        // API integration later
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

  editProduction(row: Record<string, any>): void {
    const productionId = Number(
      row['productionId'] ??
      row['productionid'] ??
      row['referenceId'] ??
      row['referenceid']
    );

    if (!Number.isSafeInteger(productionId) || productionId <= 0) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Invalid Production',
        detail: 'Production ID is unavailable.'
      });
      return;
    }

    if (this.isEditLoading() || this.isSaving() || this.isAuditSaving()) {
      return;
    }

    if ((this.isTimerStarted() && !this.isEditMode()) || this.isAuditTimerStarted()) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Task In Progress',
        detail: 'Please save or cancel the current task before editing.'
      });
      return;
    }

    this.isEditLoading.set(true);
    this.productionService.getById(productionId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isEditLoading.set(false))
      )
      .subscribe({
        next: response => {
          if (!response.success || !response.data) {
            this.messageService.add({
              severity: 'error',
              summary: 'Load Failed',
              detail: response.message ||
                'Unable to load production details.'
            });
            return;
          }

          if (!response.data.canEdit) {
            this.messageService.add({
              severity: 'warn',
              summary: 'Access Restricted',
              detail: 'You do not have permission to edit this record.'
            });
            return;
          }

          this.populateEditDetails(response.data);
        },
        error: (error: HttpErrorResponse) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Load Failed',
            detail: error.error?.message ||
              'Unable to load production details.'
          });
        }
      });
  }

  private populateEditDetails(data: ProductionDetailsResponse): void {
    this.clearTimer();
    this.clearAuditTimer();
    this.isTimerStarted.set(false);
    this.isAuditTimerStarted.set(false);
    this.isPaused.set(false);
    this.isAuditPaused.set(false);
    this.form = this.getInitialForm();
    this.auditForm = this.getInitialAuditForm();
    this.selectedProductionId.set(data.productionId);
    this.editProductionDetails.set(data);
    this.isEditMode.set(true);
    this.isAuditVisible.set(false);
    this.isFormExpanded.set(true);
    this.isAuditExpanded.set(true);
    this.isProcessLocked.set(true);
    this.form.receivedDate = data.receivedDate
      ? new Date(data.receivedDate)
      : null;
    this.form.clientName = data.clientName ?? '';

    const isSpli = this.clientId() === 6;

    this.form.reference = isSpli
      ? ''
      : data.reference ?? '';

    this.form.bdm = isSpli
      ? data.bdm ?? null
      : null;

    this.form.estimatedPayroll = isSpli
      ? data.estimatedPayroll ?? null
      : null;

    this.form.count = data.count ?? 1;
    this.form.status = data.status ?? null;
    this.form.comments = data.processComments ?? '';

    this.form.startTime = this.parseApiTime(data.startTime, data.processedDate);
    this.form.endTime = this.parseApiTime(data.endTime, data.processedDate);
    this.elapsedSeconds.set(this.parseDurationToSeconds(data.processTime));
    this.productionPauseComments.set(data.pauseComments ?? null);
    this.auditForm.error = data.auditError ?? null;
    this.auditForm.errorCount = data.auditErrorCount ?? null;
    this.auditForm.issueDescription = data.issueDescription ?? '';
    this.auditForm.auditStatus = data.auditStatus ?? null;
    this.auditForm.startTime = this.parseApiTime(data.qcStart, data.auditDate);
    this.auditForm.endTime = this.parseApiTime(data.qcEnd, data.auditDate);
    this.auditElapsedSeconds.set(this.parseDurationToSeconds(data.auditTime));
    this.auditPauseComments.set(data.auditPauseComments ?? null);
    this.loadAuditDropdowns();
    this.loadEditProductionDropdowns(data);
    requestAnimationFrame(() => {
      document.getElementById('production-add-panel')
        ?.scrollIntoView({
          behavior: 'smooth',
          block: 'start'
        });
    });
  }

  private parseApiTime(time: string | null | undefined,
    date: string | null | undefined
  ): Date | null {

    if (!time) return null;

    const match = /^(\d{1,2}):(\d{2}):(\d{2})(?:\s*(AM|PM))?$/i
      .exec(time.trim());

    if (!match) return null;

    let hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    const period = match[4]?.toUpperCase();

    if (minutes > 59 || seconds > 59) {
      return null;
    }

    if (period) {
      if (hours < 1 || hours > 12) {
        return null;
      }
      hours = hours % 12;
      if (period === 'PM') {
        hours += 12;
      }
    } else if (hours > 23) {
      return null;
    }

    const result = date ? new Date(date) : new Date();
    if (Number.isNaN(result.getTime())) {
      return null;
    }
    result.setHours(hours, minutes, seconds, 0);
    return result;
  }

  private parseDurationToSeconds(
    duration: string | null | undefined
  ): number {
    if (!duration) return 0;
    const match = /^(\d+):([0-5]\d):([0-5]\d)$/
      .exec(duration.trim());

    if (!match) return 0;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    return (hours * 3600) + (minutes * 60) + seconds;
  }

  private loadEditProductionDropdowns(
    data: ProductionDetailsResponse
  ): void {
    const clientId = data.clientId;
    this.isProcessLoading.set(true);
    this.isSubProcessLoading.set(true);
    this.isActivityLoading.set(clientId !== 6);

    this.capaService.getProcesses(clientId)
      .pipe(
        switchMap(processes => {
          this.processOptions = processes;
          const selectedProcess = processes.find(
            item => String(item.value) === String(data.process)
          );
          this.form.process = selectedProcess?.value ?? null;

          if (!selectedProcess?.psid) {
            throw new Error('Saved process is unavailable.');
          }

          return this.capaService.getSubprocesses(
            clientId,
            selectedProcess.psid
          );
        }),

        switchMap(subProcesses => {
          this.subProcessOptions = subProcesses;

          const selectedSubProcess = subProcesses.find(
            item => String(item.value) === String(data.subProcess)
          );
          this.form.subProcess = selectedSubProcess?.value ?? null;
          if (!selectedSubProcess) {
            throw new Error('Saved subprocess is unavailable.');
          }

          // SPLI does not have Activity
          if (clientId === 6) {

            this.form.activityId = null;
            this.form.agencyId = data.agencyId;

            return of([]);
          }

          return this.capaService.getActivities(
            clientId,
            Number(this.form.process),
            Number(this.form.subProcess)
          );
        }),

        takeUntilDestroyed(this.destroyRef),

        finalize(() => {
          this.isProcessLoading.set(false);
          this.isSubProcessLoading.set(false);
          this.isActivityLoading.set(false);
        })

      )
      .subscribe({
        next: activities => {

          this.activityOptions = activities;

          if (clientId !== 6) {

            const selectedActivity = activities.find(
              item => String(item.value) === String(data.activityId)
            );

            this.form.activityId = selectedActivity?.value ?? null;

            if (data.activityId && !selectedActivity) {
              this.messageService.add({
                severity: 'warn',
                summary: 'Activity Unavailable',
                detail: 'The saved activity is unavailable in the active dropdown options.'
              });
            }
          }
        },

        error: (error: any) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Dropdown Load Failed',
            detail: error.error?.message ||
              error.message ||
              'Unable to load production dropdowns.'
          });
        }
      });
  }

  cancelEdit(): void {

    if (this.isSaving() || this.isAuditSaving() ||
      this.isEditLoading() || this.isProcessLoading() ||
      this.isSubProcessLoading() || this.isActivityLoading()) {
      return;
    }

    // Reset edit state
    this.isEditMode.set(false);
    this.selectedProductionId.set(null);
    this.editProductionDetails.set(null);

    // Reset Production form and timer
    this.resetForm();
    this.productionPauseComments.set(null);

    // Reset Audit form and timer
    this.resetAuditTimer();
    this.auditForm = this.getInitialAuditForm();
    this.auditPauseComments.set(null);
    this.selectedAuditProductionId.set(null);

    // Reset pause dialog
    this.closePauseDialog();
    this.pauseTarget.set('production');

    // Reset section visibility
    this.isAuditVisible.set(false);
    this.isAuditExpanded.set(true);
    this.isFormExpanded.set(true);
  }

  auditProduction(row: ProductionGridItem): void {
    const productionId = Number(row.productionId);
    this.selectedAuditProductionId.set(row.productionId);

    if (!Number.isSafeInteger(productionId) || productionId <= 0) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Invalid Production',
        detail: 'Production Reference ID is unavailable.',
      });

      return;
    }

    if (row.canAudit === false) return;

    // Prevent interruption of an active Production entry
    if (this.isTimerStarted()) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Production In Progress',
        detail: 'Complete or reset the current production before starting an audit.',
      });

      return;
    }

    // Prevent replacing an active Audit
    if (this.isAuditVisible()) {
      this.messageService.add({
        severity: 'warn',
        summary: 'Audit In Progress',
        detail: 'Complete or cancel the current audit first.',
      });

      return;
    }

    this.resetAuditTimer();

    this.auditForm = this.getInitialAuditForm();

    // Load Audit dropdowns
    this.loadAuditDropdowns();

    // Enable Audit Section
    this.isAuditVisible.set(true);
    this.isAuditExpanded.set(true);
    this.isFormExpanded.set(true);

    // GET Production By ID will be integrated here later.

    // Start Audit Timer
    this.startAuditTimer();

    // Scroll to Audit Section after rendering
    requestAnimationFrame(() => {
      this.auditSection?.nativeElement.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }


  private validateAudit(): boolean {

    const productionId = this.selectedAuditProductionId();

    if (!productionId || productionId <= 0) {
      this.showValidation('Please select a production record.');
      return false;
    }

    if (
      this.auditForm.error === null ||
      this.auditForm.error === undefined ||
      String(this.auditForm.error).trim() === ''
    ) {
      this.showValidation('Please select an error option.');
      return false;
    }

    const errorCount = Number(
      this.auditForm.errorCount ?? 0
    );

    if (!Number.isInteger(errorCount) || errorCount < 0) {
      this.showValidation('Enter a valid error count.');
      return false;
    }

    if (!this.auditForm.auditStatus) {
      this.showValidation('Please select an audit status.');
      return false;
    }

    if (
      !this.auditForm.startTime ||
      !this.isAuditTimerStarted()
    ) {
      this.showValidation('Audit timer has not started.');
      return false;
    }

    return true;
  }

  private buildAuditRequest(): CreateProductionAuditRequest {

    const now = new Date();

    return {
      auditError: String(this.auditForm.error),

      auditErrorCount: Number(
        this.auditForm.errorCount ?? 0
      ),

      issueDescription: this.toNullableString(
        this.auditForm.issueDescription
      ),

      auditStatus: String(
        this.auditForm.auditStatus
      ),

      qcStart: this.toApiTime(
        this.auditForm.startTime!
      ),

      qcEnd: this.toApiTime(now),

      qcTime: this.auditTime(),

      auditPauseComments: this.auditPauseComments(),

      auditedById: null,

      qC_Createddate: this.toApiTime(now)
    };
  }

  // ==================== Audit Timer ====================

  readonly auditElapsedSeconds = signal(0);

  private auditTimerId: ReturnType<typeof setInterval> | null = null;

  private auditAccumulatedMilliseconds = 0;
  private auditRunningSince: number | null = null;

  readonly auditTime = computed(() => {
    const total = this.auditElapsedSeconds();

    return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
      .map((value) => String(value).padStart(2, '0'))
      .join(':');
  });

  private startAuditTimer(): void {
    if (this.isAuditTimerStarted()) return;

    this.clearAuditTimer();

    this.auditForm.startTime = new Date();

    this.auditAccumulatedMilliseconds = 0;
    this.auditRunningSince = performance.now();

    this.auditElapsedSeconds.set(0);
    this.isAuditTimerStarted.set(true);
    this.isAuditPaused.set(false);

    this.runAuditTimer();
  }

  private runAuditTimer(): void {
    this.clearAuditTimer();

    this.auditTimerId = setInterval(() => {
      this.updateAuditTimer();
    }, 1000);
  }

  private updateAuditTimer(): void {
    const runningMilliseconds =
      this.auditRunningSince !== null ? performance.now() - this.auditRunningSince : 0;

    const totalMilliseconds = this.auditAccumulatedMilliseconds + runningMilliseconds;

    this.auditElapsedSeconds.set(Math.floor(totalMilliseconds / 1000));
  }

  toggleAuditPause(): void {
    if (!this.isAuditTimerStarted()) return;

    if (this.isAuditPaused()) {
      // Resume Audit
      this.auditRunningSince = performance.now();

      this.isAuditPaused.set(false);

      this.runAuditTimer();
    } else {
      // Pause Audit
      if (this.auditRunningSince !== null) {
        this.auditAccumulatedMilliseconds += performance.now() - this.auditRunningSince;
      }

      this.auditRunningSince = null;

      this.clearAuditTimer();
      this.updateAuditTimer();

      this.isAuditPaused.set(true);
    }
  }

  private clearAuditTimer(): void {
    if (this.auditTimerId !== null) {
      clearInterval(this.auditTimerId);
      this.auditTimerId = null;
    }
  }

  private resetAuditTimer(): void {
    this.clearAuditTimer();

    this.auditAccumulatedMilliseconds = 0;
    this.auditRunningSince = null;

    this.auditElapsedSeconds.set(0);
    this.isAuditTimerStarted.set(false);
    this.isAuditPaused.set(false);

    this.auditForm.startTime = null;
  }

  // ==================== Audit Actions ====================

  cancelAudit(): void {
    this.confirmationService.confirm({
      header: 'Cancel Audit',
      message: 'Are you sure you want to cancel the current audit?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Yes',
      rejectLabel: 'No',
      accept: () => {
        this.resetAuditTimer();

        this.auditForm = this.getInitialAuditForm();

        this.selectedProductionId.set(null);
        this.isAuditVisible.set(false);
        this.isAuditExpanded.set(true);
      },
    });
  }

  saveAudit(): void {

    if (this.isAuditSaving() || this.isEditMode()) {
      return;
    }

    if (!this.validateAudit()) {
      return;
    }

    const productionId = this.selectedAuditProductionId()!;

    const request = this.buildAuditRequest();

    this.isAuditSaving.set(true);

    this.productionService
      .createAudit(productionId, request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isAuditSaving.set(false))
      )
      .subscribe({
        next: response => {

          if (!response.success) {
            this.messageService.add({
              severity: 'error',
              summary: 'Audit Save Failed',
              detail: response.message ||
                'Unable to save audit.',
              life: 1000
            });

            return;
          }

          this.messageService.add({
            severity: 'success',
            summary: 'Success',
            detail: response.message ||
              'Audit saved successfully.',
            life: 1000
          });

          // Reset audit timer
          this.resetAuditTimer();

          // Reset audit form
          this.auditForm = this.getInitialAuditForm();

          // Clear audit state
          this.auditPauseComments.set(null);
          this.selectedAuditProductionId.set(null);
          this.selectedProductionId.set(null);

          // Close audit section
          this.isAuditVisible.set(false);
          this.isAuditExpanded.set(true);

          // Refresh production grid
          this.refreshProductionGrid();
        },

        error: (error: HttpErrorResponse) => {

          this.messageService.add({
            severity: 'error',
            summary: 'Audit Save Failed',
            detail: error.error?.message ||
              'Unable to save audit.',
            life: 1000
          });
        }
      });
  }

  // Section State
  readonly isFormExpanded = signal(true);
  readonly isListExpanded = signal(true);

  // Client Details - Temporary
  // Client Details
  readonly editId = input.required<number>();
  readonly ClientName = input<string>('');

  readonly clientId = computed(() => this.editId());
  readonly clientName = computed(() => this.ClientName());

  // Grid Configuration
  readonly endpoint = this.productionService.gridUrl;

  get gridParams() {
    return {
      clientId: this.clientId()
    };
  }

  readonly filterDependencies = computed((): Record<string, string[]> => {
    if (this.clientId() === 75) {
      return {};
    }

    return {
      process: ['subProcess'],
    };
  });

  readonly dropdownResolvers: Record<string, DropdownResolver> = {
    getProductionProcesses: () => this.getProductionProcesses(),

    getProductionSubProcesses: (filters) => this.getProductionSubProcesses(filters),

    getProductionStatuses: () => this.getProductionStatuses(),

    getProductionUsers: () => this.getProductionUsers(),

    getProductionQcUsers: () => this.getProductionQcUsers()
  };

  getProductionStatuses(): Observable<DropdownOption[]> {

    return this.miscellaneousService
      .getDropdownOptions('Production_Grid_Status');
  }

  getProductionProcesses(): Observable<DropdownOption[]> {
    const clientId = this.clientId();

    if (clientId <= 0) return of([]);

    return this.clientAssignService.getAssignments('client', clientId).pipe(
      map((assignments) => {
        const processes = new Map<number, DropdownOption>();

        for (const item of assignments) {
          if (item.processId > 0 && !processes.has(item.processId)) {
            processes.set(item.processId, {
              label: item.processName,
              value: String(item.processId),
            });
          }
        }

        return Array.from(processes.values());
      }),
    );
  }

  getProductionSubProcesses(
    filters: Readonly<Record<string, unknown>>,
  ): Observable<DropdownOption[]> {
    const clientId = this.clientId();
    const processId = Number(filters['process']);

    if (clientId <= 0 || !Number.isSafeInteger(processId) || processId <= 0) {
      return of([]);
    }

    return this.capaService.getProcesses(clientId).pipe(
      switchMap((processes) => {
        const selectedProcess = processes.find(
          (process: { value: any }) => Number(process.value) === processId,
        );

        const psid = Number(selectedProcess?.psid);

        if (!Number.isSafeInteger(psid) || psid <= 0) {
          return of([]);
        }

        return this.capaService.getSubprocesses(clientId, psid);
      }),
      map((options: any[]) =>
        options.map((option) => ({
          label: option.label,
          value: String(option.value),
        })),
      ),
    );
  }

  // ==================== Production Users Dropdown ====================

  getProductionUsers(): Observable<DropdownOption[]> {
    const clientId = this.clientId();

    if (clientId <= 0) {
      return of([]);
    }

    return this.productionService.getProcessedByUsers(clientId).pipe(
      map(response => {
        if (!response.success || !response.data) {
          return [];
        }

        return (response.data.items ?? []).map(item => ({
          label: item.item,
          value: String(item.id)
        }));
      })
    );
  }

  getProductionQcUsers(): Observable<DropdownOption[]> {
    const clientId = this.clientId();

    if (clientId <= 0) {
      return of([]);
    }

    return this.productionService.getQcProcessedByUsers(clientId).pipe(
      map(response => {
        if (!response.success || !response.data) {
          return [];
        }

        return (response.data.items ?? []).map(item => ({
          label: item.item,
          value: String(item.id)
        }));
      })
    );
  }

  private loadPauseComments(): void {

    // Avoid repeated API calls once options are loaded
    if (
      this.pauseCommentOptions().length > 0 ||
      this.isPauseCommentsLoading()
    ) {
      return;
    }

    this.isPauseCommentsLoading.set(true);

    this.miscellaneousService
      .getDropdownOptions('Pause_Comments')
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() =>
          this.isPauseCommentsLoading.set(false)
        )
      )
      .subscribe({
        next: options => {
          this.pauseCommentOptions.set(options);
        },
        error: () => {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: 'Unable to load pause comments.',
            life: 1000
          });
        }
      });
  }

  // ==================== Common Pause Dialog ====================
  openPauseDialog(target: 'production' | 'audit'): void {
    this.pauseTarget.set(target);
    this.selectedPauseComment.set(null);
    this.pauseSubmitted.set(false);
    this.pauseDialogVisible.set(true);
    this.loadPauseComments();
  }

  confirmPause(): void {
    this.pauseSubmitted.set(true);

    const pauseComment = this.selectedPauseComment()?.trim();

    if (!pauseComment) {
      return;
    }

    if (this.pauseTarget() === 'production') {

      if (!this.isTimerStarted() || this.isPaused()) {
        this.closePauseDialog();
        return;
      }

      this.productionPauseComments.set(pauseComment);

      // Pause Production timer
      this.togglePause();

    } else {

      if (!this.isAuditTimerStarted() || this.isAuditPaused()) {
        this.closePauseDialog();
        return;
      }

      this.auditPauseComments.set(pauseComment);

      // Pause Audit timer
      this.toggleAuditPause();
    }

    // Close pause popup
    this.closePauseDialog();

    // Refresh production grid
    this.refreshProductionGrid();
  }

  closePauseDialog(): void {
    this.pauseDialogVisible.set(false);
    this.selectedPauseComment.set(null);
    this.pauseSubmitted.set(false);
  }

  // ==================== Production Pause / Resume ====================
  toggleProductionTimer(): void {
    if (!this.isTimerStarted()) {
      return;
    }

    if (this.isPaused()) {
      // Resume directly using existing timer logic
      this.togglePause();
    } else {
      // Open dialog before pausing
      this.openPauseDialog('production');
    }
  }

  // ==================== Audit Pause / Resume ====================
  toggleAuditTimer(): void {
    if (!this.isAuditTimerStarted()) {
      return;
    }

    if (this.isAuditPaused()) {
      // Resume directly using existing timer logic
      this.toggleAuditPause();
    } else {
      // Open dialog before pausing
      this.openPauseDialog('audit');
    }
  }

  // Dropdown Options - API Integration Later
  processOptions: ProductionProcessOption[] = [];

  subProcessOptions: DropdownOption[] = [];
  activityOptions: DropdownOption[] = [];
  agencyOptions: DropdownOption[] = [];
  statusOptions: DropdownOption[] = [];

  // Production Form
  form = this.getInitialForm();

  private getInitialForm() {
    return {
      process: null as number | string | null,
      subProcess: null as number | string | null,
      activityId: null as number | string | null,
      agencyId: null as number | null,
      endTime: null as Date | null,

      receivedDate: new Date() as Date | null,
      clientName: '',
      reference: '',
      bdm: null as string | number | null,
      estimatedPayroll: null as number | null,

      count: 1 as number | null,
      status: null as number | string | null,
      comments: '',

      startTime: null as Date | null,
      processTime: '00:00:00',
    };
  }

  // Toggle Production Form
  toggleForm(): void {
    this.isFormExpanded.update((value: any) => !value);
  }

  // Toggle Production List
  toggleList(): void {
    this.isListExpanded.update((value: any) => !value);
  }

  // Reset Production Form
  resetForm(): void {
    this.subProcessRequest?.unsubscribe();
    this.activityRequest?.unsubscribe();

    this.clearTimer();

    this.accumulatedMilliseconds = 0;
    this.runningSince = null;

    this.elapsedSeconds.set(0);
    this.isTimerStarted.set(false);
    this.isPaused.set(false);
    this.isProcessLocked.set(false);

    this.form = this.getInitialForm();

    this.subProcessOptions = [];
    this.activityOptions = [];
  }

  // Save Production - API Integration Later
  saveProduction(): void {

    if (this.isSaving() || this.isAuditVisible() || this.isEditMode()) {
      return;
    }

    if (!this.validateProduction()) {
      return;
    }

    const request = this.buildProductionRequest();

    this.isSaving.set(true);

    this.productionService.createProduction(request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isSaving.set(false))
      )
      .subscribe({
        next: response => {

          if (!response.success) {
            this.messageService.add({
              severity: 'error',
              summary: 'Save Failed',
              detail: response.message ||
                'Unable to save production.',
              life: 1000
            });

            return;
          }

          this.messageService.add({
            severity: 'success',
            summary: 'Success',
            detail: response.message ||
              'Production saved successfully.',
            life: 1000
          });

          // Reset production form and timer
          this.resetForm();

          // Clear pause comments
          this.productionPauseComments.set(null);

          // Refresh production grid
          this.refreshProductionGrid();
        },

        error: (error: HttpErrorResponse) => {

          this.messageService.add({
            severity: 'error',
            summary: 'Save Failed',
            detail: error.error?.message ||
              'Unable to save production.',
            life: 1000
          });
        }
      });
  }

  // Export Excel
  exportExcel(): void {
    void this.grid?.exportExcel();
  }


  private toApiDateTime(value: Date | string): string {
    return formatDate(
      value,
      "yyyy-MM-dd'T'HH:mm:ss",
      'en-US'
    );
  }

  private toApiTime(value: Date | string): string {
    return formatDate(value, 'HH:mm:ss', 'en-US');
  }

  private toNullableString(
    value: string | number | null | undefined
  ): string | null {
    return value == null
      ? null
      : String(value).trim() || null;
  }

  private showValidation(message: string): void {
    this.messageService.add({
      severity: 'warn',
      summary: 'Validation',
      detail: message,
      life: 1000
    });
  }

  private validateProduction(): boolean {

    if (this.clientId() <= 0) {
      this.showValidation('Please select a client.');
      return false;
    }

    if (!this.form.process) {
      this.showValidation('Please select a process.');
      return false;
    }

    if (!this.form.subProcess) {
      this.showValidation(
        this.clientId() === 6
          ? 'Please select a task type.'
          : 'Please select a subprocess.'
      );
      return false;
    }

    if (this.clientId() !== 6 && !this.form.activityId) {
      this.showValidation('Please select an activity.');
      return false;
    }

    if (!this.form.receivedDate) {
      this.showValidation('Please select a received date.');
      return false;
    }

    if (
      !Number.isInteger(this.form.count) ||
      Number(this.form.count) <= 0
    ) {
      this.showValidation('Enter a valid production count.');
      return false;
    }

    if (!this.form.status) {
      this.showValidation('Please select a production status.');
      return false;
    }

    if (!this.form.startTime || !this.isTimerStarted()) {
      this.showValidation('Production timer has not started.');
      return false;
    }

    if (this.clientId() === 6 &&
      this.form.estimatedPayroll !== null) {

      const payroll = this.form.estimatedPayroll;

      if (!Number.isFinite(payroll) ||
        payroll < 0 ||
        !/^\d+(\.\d{1,2})?$/.test(String(payroll))) {

        this.showValidation(
          'Enter a valid estimated payroll with up to 2 decimal places.'
        );

        return false;
      }
    }

    return true;
  }

  private refreshProductionGrid(): void {
    this.grid?.reload();
  }

  private buildProductionRequest(): CreateProductionRequest {

    const now = new Date();
    const isSpli = this.clientId() === 6;

    // Capture the latest elapsed time before building the payload
    this.updateTimer();

    return {
      clientId: this.clientId(),

      receivedDate: this.toApiDateTime(
        this.form.receivedDate!
      ),

      processedDate: this.toApiDateTime(now),

      process: String(this.form.process),

      subProcess: String(this.form.subProcess),

      activityId: isSpli
        ? null
        : this.toNullableString(this.form.activityId),

      clientName: this.toNullableString(
        this.form.clientName
      ),

      reference: isSpli
        ? null
        : this.toNullableString(this.form.reference),

      count: isSpli ? 1 : Number(this.form.count),

      startTime: this.toApiTime(
        this.form.startTime!
      ),

      endTime: this.toApiTime(now),

      processTime: this.processTime(),

      status: String(this.form.status),

      processComments: this.toNullableString(
        this.form.comments
      ),

      pauseComments: this.productionPauseComments(),

      processedById: null,

      agencyId: isSpli && this.form.agencyId
        ? Number(this.form.agencyId)
        : null,

      bdm: isSpli
        ? this.toNullableString(this.form.bdm)
        : null,

      estimatedPayroll: isSpli
        ? this.form.estimatedPayroll
        : null
    };
  }
}
