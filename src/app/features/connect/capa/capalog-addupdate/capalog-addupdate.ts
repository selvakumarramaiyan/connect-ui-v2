import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, forkJoin } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { MessageService } from 'primeng/api';
import { SelectModule } from 'primeng/select';
import { InputTextModule } from 'primeng/inputtext';
import { TextareaModule } from 'primeng/textarea';
import { DatePickerModule } from 'primeng/datepicker';
import { CheckboxModule } from 'primeng/checkbox';
import { ButtonModule } from 'primeng/button';
import { ToastModule } from 'primeng/toast';
import { SessionStateService } from '../../../../core/services/session-state.service';
import { CapaDetail, CapaOption, CapaSaveRequest } from '../../../../core/interface/capa.models';
import { CapaApiService } from '../../../../core/services/capa.service';
import { formatDateTime, parseDateTime } from '../../../../shared/utils/date.utils';
import { DateTimePicker } from '../../../../shared/components/date-time-picker/date-time-picker';

@Component({
  selector: 'app-capalog-addupdate',
  standalone: true,
  imports: [ReactiveFormsModule, SelectModule, InputTextModule, TextareaModule, DatePickerModule, CheckboxModule, ButtonModule, ToastModule, DateTimePicker],
  providers: [MessageService],
  templateUrl: './capalog-addupdate.html',
  styleUrl: './capalog-addupdate.scss'
})
export class CapalogAddupdate implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(CapaApiService);
  private readonly messages = inject(MessageService);
  private readonly session = inject(SessionStateService);

  // ==================== Form State ====================
  readonly submitted = signal(false);
  readonly isLoading = signal(false);
  isSaving = false;
  isUpdate = false;
  isViewMode = false;
  capaId: number | null = null;
  private destroyed = false;
  private loadingDetail = false;
  private original: CapaDetail | null = null;
  private clientRequest = 0;
  private processRequest = 0;
  private subprocessRequest = 0;
  private errorRequest = 0;

  // ==================== Dropdown Options ====================
  readonly issueTypeOptions = signal<CapaOption<string>[]>([]);
  readonly errorCategoryOptions = signal<CapaOption<string>[]>([]);
  readonly errorSubCategoryOptions = signal<CapaOption<string>[]>([]);
  readonly clientOptions = signal<CapaOption<number>[]>([]);
  readonly processOptions = signal<CapaOption<number>[]>([]);
  readonly subprocessOptions = signal<CapaOption<number>[]>([]);
  readonly activityOptions = signal<CapaOption<number>[]>([]);
  readonly criticalityOptions = signal<CapaOption<string>[]>([]);
  readonly frequencyOptions = signal<CapaOption<string>[]>([]);
  readonly processorOptions = signal<CapaOption<number>[]>([]);
  readonly statusOptions = signal<CapaOption<string>[]>([]);

  // ==================== Reactive Form ====================
  readonly capaForm = this.fb.group({
    issueType: ['', Validators.required],
    errorCategory: ['', Validators.required],
    errorSubCategory: ['', Validators.required],
    numberOfErrors: this.fb.control<number | null>(null, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]),
    client: this.fb.control<number | null>(null, Validators.required),
    process: this.fb.control<number | null>({ value: null, disabled: true }, Validators.required),
    subprocess: this.fb.control<number | null>({ value: null, disabled: true }, Validators.required),
    activity: this.fb.control<number | null>({ value: null, disabled: true }, Validators.required),
    referenceId: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.pattern(/^\d+$/)
    ]),
    issueDate: this.fb.control<Date | null>(new Date(), Validators.required),
    hasFinancialImpact: [false],
    frequencyOfIssue: [''],
    issueDescription: [''],
    rootCause: [''],
    correctiveAction: [''],
    preventiveAction: [''],
    comments: [''],
    reportedBy: ['', Validators.required],
    processor: this.fb.control<number | null>(null, Validators.required),
    issueCorrectedDate: this.fb.control<Date | null>(null),
    numberOfEmployeesAffected: this.fb.control<number | null>(null, [Validators.min(0), Validators.pattern(/^\d+$/)]),
    status: ['Open', Validators.required]
  });

  get isClosed(): boolean {
    return this.capaForm.controls.status.value === 'Closed';
  }

  // ==================== Initialization ====================
  ngOnInit(): void {
    this.destroyRef.onDestroy(() => { this.destroyed = true; });
    const mode = this.route.snapshot.queryParamMap.get('mode') ?? 'add';
    const idText = this.route.snapshot.queryParamMap.get('id');
    const id = idText ? Number(idText) : 0;
    this.isViewMode = mode === 'view';
    this.isUpdate = mode === 'edit';
    this.capaId = Number.isSafeInteger(id) && id > 0 ? id : null;

    this.capaForm.controls.status.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(status => {
      this.updateClosureValidation(status === 'Closed');
    });
    this.capaForm.controls.client.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(clientId => {
      if (!this.loadingDetail) void this.onClientChange(clientId);
    });
    this.capaForm.controls.process.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(processId => {
      if (!this.loadingDetail) void this.onProcessChange(processId);
    });
    this.capaForm.controls.subprocess.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(subprocessId => {
      if (!this.loadingDetail) void this.onSubprocessChange(subprocessId);
    });
    this.capaForm.controls.errorCategory.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(name => {
      if (!this.loadingDetail) void this.onErrorCategoryChange(name);
    });

    this.updateClosureValidation(this.isClosed);
    if (this.isViewMode) this.capaForm.disable({ emitEvent: false });
    void this.initialize();
  }

  private async initialize(): Promise<void> {
    this.isLoading.set(true);
    try {
      const masters = await firstValueFrom(forkJoin({
        issueTypes: this.api.getMasterOptions('CAPA_IssueType'),
        categories: this.api.getErrorCategories(),
        clients: this.api.getClients(),
        criticalities: this.api.getMasterOptions('CAPA_IssueCriticality'),
        frequencies: this.api.getMasterOptions('CAPA_IssueFrequency'),
        statuses: this.api.getMasterOptions('CAPA_Status'),
        processors: this.api.getProcessors()
      }));
      if (this.destroyed) return;
      this.issueTypeOptions.set(masters.issueTypes);
      this.errorCategoryOptions.set(masters.categories);
      this.clientOptions.set(masters.clients);
      this.criticalityOptions.set(masters.criticalities);
      this.frequencyOptions.set(masters.frequencies);
      this.statusOptions.set(masters.statuses);
      this.processorOptions.set(masters.processors);

      if (this.isUpdate || this.isViewMode) {
        if (!this.capaId) throw new Error('Valid CAPA ID is required for Edit/View.');
        const detail = await firstValueFrom(this.api.getById(this.capaId));
        if (this.destroyed) return;
        await this.patchCapaDetail(detail);
      }
    } catch (error) {
      this.showError('Unable to initialize CAPA', error);
    } finally {
      if (!this.destroyed) this.isLoading.set(false);
    }
  }

  // ==================== Cascading Dropdowns ====================
  private async onClientChange(clientId: number | null): Promise<void> {
    const version = ++this.clientRequest;
    ++this.processRequest;
    ++this.subprocessRequest;

    this.capaForm.patchValue({ process: null, subprocess: null, activity: null }, { emitEvent: false });
    this.processOptions.set([]);
    this.subprocessOptions.set([]);
    this.activityOptions.set([]);
    this.updateDependentControls();

    if (!clientId) return;

    try {
      const options = await firstValueFrom(this.api.getProcesses(clientId));
      if (!this.destroyed && version === this.clientRequest) this.processOptions.set(options);
    } catch (error) {
      if (!this.destroyed && version === this.clientRequest) this.showError('Unable to load processes', error);
    }
  }

  private async onProcessChange(compiledId: number | null): Promise<void> {
    const version = ++this.processRequest;
    ++this.subprocessRequest;

    this.capaForm.patchValue({ subprocess: null, activity: null }, { emitEvent: false });
    this.subprocessOptions.set([]);
    this.activityOptions.set([]);
    this.updateDependentControls();

    const clientId = this.capaForm.controls.client.value;
    const selectedProcess = this.processOptions().find(option => option.value === compiledId);
    const psid = selectedProcess?.psid;
    if (!clientId || !compiledId || !psid) return;

    try {
      const options = await firstValueFrom(this.api.getSubprocesses(clientId, psid));
      if (!this.destroyed && version === this.processRequest) this.subprocessOptions.set(options);
    } catch (error) {
      if (!this.destroyed && version === this.processRequest) this.showError('Unable to load subprocesses', error);
    }
  }

  private async onSubprocessChange(subprocessId: number | null): Promise<void> {
    const version = ++this.subprocessRequest;
    this.capaForm.controls.activity.setValue(null, { emitEvent: false });
    this.activityOptions.set([]);
    this.updateDependentControls();

    const clientId = this.capaForm.controls.client.value;
    const compiledId = this.capaForm.controls.process.value;
    if (!clientId || !compiledId || !subprocessId) return;

    try {
      // Activity's processId mapping is unchanged; verify against the activity API contract.
      const options = await firstValueFrom(this.api.getActivities(clientId, compiledId, subprocessId));
      if (!this.destroyed && version === this.subprocessRequest) this.activityOptions.set(options);
    } catch (error) {
      if (!this.destroyed && version === this.subprocessRequest) this.showError('Unable to load activities', error);
    }
  }

  private async onErrorCategoryChange(category: string | null): Promise<void> {
    const version = ++this.errorRequest;
    this.capaForm.controls.errorSubCategory.setValue('', { emitEvent: false });
    this.errorSubCategoryOptions.set([]);
    const errorId = this.errorCategoryOptions().find(x => x.value === category)?.id;
    if (!errorId) return;
    try {
      const options = await firstValueFrom(this.api.getErrorSubCategories(errorId));
      if (!this.destroyed && version === this.errorRequest) this.errorSubCategoryOptions.set(options);
    } catch (error) {
      if (version === this.errorRequest) this.showError('Unable to load error subcategories', error);
    }
  }

  // ==================== Edit / View ====================
  private async patchCapaDetail(detail: CapaDetail): Promise<void> {
    this.loadingDetail = true;
    this.original = detail;
    try {
      const clientId = detail.clientId ?? null;
      const processId = detail.processId ?? null;
      const subProcessId = detail.subProcessId ?? null;
      const errorId = detail.errorId ?? this.errorCategoryOptions().find(x => x.value === detail.errorCategory)?.id;
      // Load dependent lists BEFORE assigning IDs; preserve all selected values.
      if (clientId) this.processOptions.set(await firstValueFrom(this.api.getProcesses(clientId)));
      const selectedProcess = this.processOptions().find(option => option.value === processId);
      const psid = selectedProcess?.psid;
      if (clientId && psid) this.subprocessOptions.set(await firstValueFrom(this.api.getSubprocesses(clientId, psid)));
      if (clientId && processId && subProcessId) {
        this.activityOptions.set(await firstValueFrom(this.api.getActivities(clientId, processId, subProcessId)));
      }
      if (errorId) this.errorSubCategoryOptions.set(await firstValueFrom(this.api.getErrorSubCategories(errorId)));
      if (this.destroyed) return;
      const critical = String(detail.criticality ?? '').toLowerCase();
      this.capaForm.patchValue({
        issueType: detail.issueType ?? '',
        errorCategory: detail.errorCategory ?? '',
        errorSubCategory: detail.errorSubCategory ?? '',
        numberOfErrors: detail.noOfErrors ?? null,
        client: clientId,
        process: processId,
        subprocess: subProcessId,
        activity: detail.activityId ?? null,
        referenceId: detail.referenceID ?? detail.referenceId ?? null,
        issueDate: parseDateTime(detail.issueDate) ?? new Date(),
        hasFinancialImpact: critical === 'critical' || critical === 'high' || critical === 'yes',
        frequencyOfIssue: detail.frequencyOfIssue ?? '',
        issueDescription: detail.issueDescription ?? '',
        rootCause: detail.rootCause ?? '',
        correctiveAction: detail.correctiveAction ?? '',
        preventiveAction: detail.preventiveAction ?? '',
        comments: detail.comments ?? '',
        reportedBy: detail.reportedBy ?? detail.createdByName ?? '',
        processor: detail.processorId ?? null,
        issueCorrectedDate: parseDateTime(detail.issueCorrectedDate),
        numberOfEmployeesAffected: detail.employeesAffected ?? null,
        status: detail.status ?? 'Open'
      }, { emitEvent: false });
      this.updateClosureValidation(this.isClosed);
      this.updateDependentControls();
      this.submitted.set(false);
      this.capaForm.markAsPristine();
      this.capaForm.markAsUntouched();
      if (this.isViewMode) this.capaForm.disable({ emitEvent: false });
    } finally {
      this.loadingDetail = false;
    }
  }

  // ==================== Validation ====================
  private updateClosureValidation(closed: boolean): void {
    const fields = [
      this.capaForm.controls.frequencyOfIssue,
      this.capaForm.controls.issueDescription,
      this.capaForm.controls.rootCause,
      this.capaForm.controls.correctiveAction,
      this.capaForm.controls.preventiveAction,
      this.capaForm.controls.issueCorrectedDate
    ];
    for (const control of fields) {
      if (closed) control.addValidators(Validators.required);
      else control.removeValidators(Validators.required);
      control.updateValueAndValidity({ emitEvent: false });
    }
  }

  getFieldError(name: string): boolean {
    const control = this.capaForm.get(name);
    return !!control && control.invalid && (control.touched || this.submitted());
  }

  // ==================== Create / Update ====================
  async save(): Promise<void> {
    if (this.isSaving || this.isViewMode || this.isLoading()) return;
    this.submitted.set(true);
    this.capaForm.markAllAsTouched();
    if (this.capaForm.invalid) return;

    const values = this.capaForm.getRawValue();
    const issueDate = formatDateTime(values.issueDate);
    if (!issueDate || values.numberOfErrors == null || values.client == null || values.processor == null) return;
    const criticality = this.criticalityOptions().find(option => {
      const name = option.value.toLowerCase().replace(/\s+/g, '');
      return values.hasFinancialImpact ? (name === 'critical' || name === 'high') : (name === 'noncritical' || name === 'low');
    })?.value;
    if (!criticality) {
      this.messages.add({ severity: 'warn', summary: 'Criticality mapping', detail: 'CAPA_IssueCriticality values must include Critical/Non Critical or High/Low.' });
      return;
    }

    const payload: CapaSaveRequest = {
      capaId: this.isUpdate ? (this.capaId ?? 0) : 0,
      referenceId: values.referenceId,
      issueType: values.issueType ?? '',
      errorCategory: values.errorCategory ?? '',
      errorSubCategory: values.errorSubCategory ?? '',
      noOfErrors: values.numberOfErrors,
      clientId: values.client,
      clientName: this.getLabel(this.clientOptions(), values.client),
      processId: values.process,
      processName: this.getLabel(this.processOptions(), values.process) || null,
      subProcessId: values.subprocess,
      subProcessName: this.getLabel(this.subprocessOptions(), values.subprocess) || null,
      activityId: values.activity,
      activityName: this.getLabel(this.activityOptions(), values.activity) || null,
      taskType: this.original?.taskType ?? null,
      issueDate,
      issueDescription: values.issueDescription?.trim() || null,
      rootCause: values.rootCause?.trim() || null,
      correctiveAction: values.correctiveAction?.trim() || null,
      preventiveAction: values.preventiveAction?.trim() || null,
      comments: values.comments?.trim() || null,
      criticality,
      frequencyOfIssue: values.frequencyOfIssue || null,
      reportedBy: values.reportedBy ?? '',
      processorId: values.processor,
      processorName: this.getLabel(this.processorOptions(), values.processor) || null,
      issueCorrectedDate: formatDateTime(values.issueCorrectedDate),
      employeesAffected: values.numberOfEmployeesAffected,
      status: values.status ?? 'Open'
    };

    this.isSaving = true;
    try {
      const response = await firstValueFrom(this.api.save(payload));
      if (this.destroyed) return;
      if (response && typeof response === 'object' && 'success' in response && response.success === false) {
        throw new Error(String('message' in response ? response.message : 'Unable to save CAPA.'));
      }
      this.messages.add({ severity: 'success', summary: 'Success', detail: this.isUpdate ? 'CAPA updated successfully.' : 'CAPA created successfully.' });
      this.backToCapaLog();
    } catch (error) {
      this.showError('Unable to save CAPA', error);
    } finally {
      if (!this.destroyed) this.isSaving = false;
    }
  }

  private getLabel<T extends string | number>(options: CapaOption<T>[], value: T | null): string {
    return options.find(option => option.value === value)?.label ?? '';
  }

  // ==================== Navigation / Errors ====================
  backToCapaLog(): void {
    void this.router.navigate(['/app/connect/capa-tracker'], { queryParams: { tab: 1 } });
  }

  private showError(summary: string, error: unknown): void {
    const apiMessage = error instanceof HttpErrorResponse
      ? (typeof error.error?.message === 'string' ? error.error.message : error.message)
      : error instanceof Error ? error.message : 'Please try again.';
    this.messages.add({ severity: 'error', summary, detail: apiMessage, life: 5000 });
  }

  private updateDependentControls(): void {
    const controls = this.capaForm.controls;

    if (this.isViewMode) {
      this.capaForm.disable({ emitEvent: false });
      return;
    }

    if (controls.client.value != null) {
      controls.process.enable({ emitEvent: false });
    } else {
      controls.process.disable({ emitEvent: false });
    }

    if (controls.process.value != null) {
      controls.subprocess.enable({ emitEvent: false });
    } else {
      controls.subprocess.disable({ emitEvent: false });
    }

    if (controls.subprocess.value != null) {
      controls.activity.enable({ emitEvent: false });
    } else {
      controls.activity.disable({ emitEvent: false });
    }
  }
}
