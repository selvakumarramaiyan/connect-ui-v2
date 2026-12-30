import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { CheckboxModule } from 'primeng/checkbox';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import { ToastModule } from 'primeng/toast';
import { finalize, Observable } from 'rxjs';
import { UserRole } from '../../../../core/enums/user-role.enum';
import { TechnicalSettingRow, TechnicalSettingMode, TechnicalProcess, TechnicalModule, TechnicalSubmodule, TechnicalApiResponse, TechnicalCourse } from '../../../../core/interface/technical-skills.models';
import { SessionStateService } from '../../../../core/services/session-state.service';
import { TechnicalSkillsService } from '../../../../core/services/technical-skills.service';
import { GlobalTable, GridActionEvent } from '../../../../shared/components/global-table/global-table';
import { ButtonModule } from 'primeng/button';
import { showMessage } from '../../../../shared/utils/notification.utils';

@Component({
  selector: 'app-technical-setting',
  standalone: true,
  imports: [ReactiveFormsModule, SelectModule, InputTextModule, TextareaModule, CheckboxModule, GlobalTable, ToastModule, ConfirmDialogModule, ButtonModule],
  providers: [MessageService, ConfirmationService],
  templateUrl: './technical-setting.html',
  styleUrl: './technical-setting.scss'
})

export class TechnicalSetting implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly api = inject(TechnicalSkillsService);
  private readonly session = inject(SessionStateService);
  private readonly messages = inject(MessageService);
  private readonly confirmations = inject(ConfirmationService);

  // -------------------- SCREEN STATE --------------------
  @ViewChild('technicalGrid') technicalGrid?: GlobalTable<TechnicalSettingRow>;
  readonly mode = signal<TechnicalSettingMode>('process');
  readonly processes = signal<TechnicalProcess[]>([]);
  readonly modules = signal<TechnicalModule[]>([]);
  readonly submodules = signal<TechnicalSubmodule[]>([]);
  readonly loadingProcesses = signal(false);
  readonly loadingModules = signal(false);
  readonly loadingSubmodules = signal(false);
  readonly loadingRecord = signal(false);
  readonly saving = signal(false);
  readonly deleting = signal(false);
  readonly viewing = signal(false);
  readonly canManage = computed(() => [UserRole.SuperAdmin, UserRole.LMSAdmin].includes(this.session.userRole() as UserRole));
  readonly isBusy = computed(() => this.loadingProcesses() || this.loadingModules() || this.loadingSubmodules() || this.loadingRecord() || this.saving() || this.deleting());
  readonly entityName = computed(() => ({ process: 'Process', module: 'Module', submodule: 'Sub Menu', course: 'Course Menu' })[this.mode()]);
  readonly title = computed(() => `Add and Update ${this.entityName()}`);
  readonly gridEndpoint = computed(() => this.api.getGridEndpoint(this.mode()));
  readonly gridSearchPlaceholder = computed(() => `Search ${this.mode()} records...`);
  readonly gridExportFileName = computed(() => `CONNECT_Technical_Skills_${this.mode()}.xlsx`);
  get isEdit(): boolean { return this.form.controls.vId.value > 0; }
  readonly isReadOnly = computed(() => this.viewing() || !this.canManage());
  readonly processModules = computed(() => this.modules().filter(item => item.processTraining === this.selectedProcessId()));
  readonly selectedProcessId = signal(0);
  readonly selectedModuleId = signal<number | null>(null);
  private moduleRequestVersion = 0;
  private submoduleRequestVersion = 0;

  // -------------------- REACTIVE FORM --------------------
  readonly form = this.fb.group({
    vId: this.fb.nonNullable.control(0),
    processId: this.fb.nonNullable.control(0),
    moduleVId: this.fb.control<number | null>(null),
    submoduleVId: this.fb.control<number | null>(null),
    training: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(100)]),
    isVideo: this.fb.nonNullable.control(false),
    videoId: this.fb.nonNullable.control('', [Validators.maxLength(100)]),
    description: this.fb.nonNullable.control(''),
    isFirstVideo: this.fb.nonNullable.control(false)
  });

  ngOnInit(): void {
    this.form.controls.processId.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(processId => {
      this.selectedProcessId.set(processId || 0);
      this.form.controls.moduleVId.setValue(null, { emitEvent: false });
      this.form.controls.submoduleVId.setValue(null, { emitEvent: false });
      this.selectedModuleId.set(null);
      this.clearSubmoduleOptions();
      this.loadModules(processId || 0);
      this.updateControlStates();
    });
    this.form.controls.isVideo.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(isVideo => {
      if (!isVideo) {
        this.form.controls.videoId.setValue('', { emitEvent: false });
        this.form.controls.description.setValue('', { emitEvent: false });
      }
      this.configureValidation();
      this.updateControlStates();
    });
    this.form.controls.moduleVId.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(moduleId => {
      this.selectedModuleId.set(moduleId);
      this.form.controls.submoduleVId.setValue(null, { emitEvent: false });
      this.loadSubmodules(this.form.controls.processId.value, moduleId || 0);
      this.updateControlStates();
    });
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(data => {
      const mode = data['mode'] as TechnicalSettingMode;
      if (!['process', 'module', 'submodule', 'course'].includes(mode)) return;
      this.mode.set(mode);
      this.resetForm();
      this.configureValidation();
      this.updateControlStates();
      this.loadData();
    });
  }

  // -------------------- FORM RULES --------------------
  private configureValidation(): void {
    const mode = this.mode();
    const controls = this.form.controls;
    const videoRequired = mode === 'course' && controls.isVideo.value;

    controls.processId.setValidators(mode === 'process' ? [] : [Validators.min(1)]);
    controls.moduleVId.setValidators(
      mode === 'submodule' || mode === 'course'
        ? [Validators.required, Validators.min(1)] : []
    );
    controls.submoduleVId.setValidators(mode === 'course'
      ? [Validators.required, Validators.min(1)] : []);
    controls.videoId.setValidators(videoRequired
      ? [Validators.required, Validators.maxLength(100)] : [Validators.maxLength(100)]);
    controls.description.setValidators(videoRequired ? [Validators.required] : []);

    for (const control of [controls.processId, controls.moduleVId, controls.submoduleVId, controls.videoId, controls.description]) {
      control.updateValueAndValidity({ emitEvent: false });
    }
  }

  // -------------------- FORM CONTROL STATE --------------------
  private setControlState(control: AbstractControl, disabled: boolean): void {
    if (disabled && control.enabled) control.disable({ emitEvent: false });
    else if (!disabled && control.disabled) control.enable({ emitEvent: false });
  }

  // -------------------- ENABLE / DISABLE FORM CONTROLS --------------------
  private updateControlStates(): void {
    const mode = this.mode();
    const readOnly = this.isReadOnly();
    const editing = this.isEdit;
    const controls = this.form.controls;

    this.setControlState(controls.processId, readOnly || mode === 'process' || (mode === 'submodule' && editing));
    this.setControlState(controls.moduleVId, readOnly || (mode !== 'submodule' && mode !== 'course') || (mode === 'submodule' && editing) || controls.processId.value <= 0);
    this.setControlState(controls.submoduleVId, readOnly || mode !== 'course' || !controls.moduleVId.value);
    this.setControlState(controls.training, readOnly);
    this.setControlState(controls.isVideo, readOnly || mode !== 'course');
    this.setControlState(controls.videoId, readOnly || mode !== 'course' || !controls.isVideo.value);
    this.setControlState(controls.description, readOnly || mode !== 'course' || !controls.isVideo.value);
    this.setControlState(controls.isFirstVideo, readOnly || mode !== 'course' || editing);
  }

  // -------------------- DROPDOWN LOADING --------------------
  loadData(): void {
    this.loadProcesses();
    this.technicalGrid?.refresh();
  }

  private loadProcesses(): void {
    if (this.mode() === 'process') return;
    this.loadingProcesses.set(true);
    this.api.getProcesses().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loadingProcesses.set(false))).subscribe({
      next: response => {
        if (!response.success) return showMessage(this.messages, 'error', 'Technical Skills', response.message);
        this.processes.set(response.data || []);
      },
      error: error => this.showError(error)
    });
  }

  private loadModules(processId: number): void {
    const version = ++this.moduleRequestVersion;
    this.modules.set([]);
    if (this.mode() === 'process' || this.mode() === 'module' || processId <= 0) {
      this.loadingModules.set(false);
      return;
    }
    this.loadingModules.set(true);
    this.api.getModules(processId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        if (version !== this.moduleRequestVersion) return;
        this.loadingModules.set(false);
        if (!response.success) return showMessage(this.messages, 'error', 'Technical Skills', response.message);
        this.modules.set(response.data || []);
      },
      error: error => {
        if (version !== this.moduleRequestVersion) return;
        this.loadingModules.set(false);
        this.showError(error);
      }
    });
  }

  // -------------------- SUBMODULE LOOKUP --------------------
  private clearSubmoduleOptions(): void {
    ++this.submoduleRequestVersion;
    this.submodules.set([]);
    this.loadingSubmodules.set(false);
  }

  private loadSubmodules(processId: number, moduleVId: number): void {
    this.clearSubmoduleOptions();
    if (this.mode() !== 'course' || processId <= 0 || moduleVId <= 0) return;
    const version = this.submoduleRequestVersion;
    this.loadingSubmodules.set(true);
    this.api.getSubmodulesForDropdown(processId, moduleVId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        if (version !== this.submoduleRequestVersion) return;
        this.loadingSubmodules.set(false);
        if (!response.success) return showMessage(this.messages, 'error', 'Technical Skills', response.message);
        this.submodules.set(response.data?.items || []);
      },
      error: error => {
        if (version !== this.submoduleRequestVersion) return;
        this.loadingSubmodules.set(false);
        this.showError(error);
      }
    });
  }

  // -------------------- GRID ACTIONS --------------------
  onAction(event: GridActionEvent<Record<string, any>>): void {
    const row = event.row as TechnicalSettingRow;
    if (!row || !Number.isSafeInteger(row.vId) || row.vId <= 0) return;
    const action = event.method.toLowerCase();
    if (action.includes('view')) this.openRecord(row.vId, true);
    else if (action.includes('edit') || action.includes('update')) this.openRecord(row.vId, false);
    else if (action.includes('delete')) this.confirmDelete(row);
    else showMessage(this.messages, 'warn', 'Technical Skills', 'Unsupported grid action.');
  }

  private openRecord(vId: number, viewOnly: boolean): void {
    if (this.isBusy()) return;
    if (!viewOnly && (this.mode() === 'course' || !this.canManage())) {
      showMessage(this.messages, 'warn', 'Technical Skills', 'Editing is not available for this record.');
      return;
    }
    const mode = this.mode();
    let request$: Observable<TechnicalApiResponse<TechnicalSettingRow>>;
    switch (mode) {
      case 'process': request$ = this.api.getProcessById(vId); break;
      case 'module': request$ = this.api.getModuleById(vId); break;
      case 'submodule': request$ = this.api.getSubmoduleById(vId); break;
      case 'course': request$ = this.api.getCourseById(vId); break;
    }
    this.loadingRecord.set(true);
    request$.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loadingRecord.set(false))).subscribe({
      next: response => {
        if (mode !== this.mode()) return;
        if (!response.success || !response.data) return showMessage(this.messages, 'error', 'Technical Skills', response.message || 'Unable to load record.');
        const record = response.data;
        if (!viewOnly && record.active === 0) {
          showMessage(this.messages, 'warn', 'Technical Skills', 'Inactive records cannot be edited.');
          return;
        }
        this.populateForm(record, mode);
        this.viewing.set(viewOnly);
        this.updateControlStates();
      },
      error: error => this.showError(error)
    });
  }

  private populateForm(record: TechnicalSettingRow, mode: TechnicalSettingMode): void {
    let processId = 0;
    let moduleVId: number | null = null;
    let submoduleVId: number | null = null;
    let training = '';
    let isVideo = false;
    let videoId = '';
    let description = '';
    if (mode === 'process') {
      training = (record as TechnicalProcess).training;
    } else if (mode === 'module') {
      const item = record as TechnicalModule;
      training = item.training;
      processId = item.processTraining;
    } else if (mode === 'submodule') {
      const item = record as TechnicalSubmodule;
      training = item.submoduleName;
      processId = item.processId;
      moduleVId = item.moduleVId;
    } else {
      const item = record as TechnicalCourse;
      training = item.training;
      processId = item.processId;
      moduleVId = item.moduleVId;
      submoduleVId = item.submoduleVId;
      videoId = item.videoId || '';
      isVideo = item.isVideo ?? !!videoId;
      description = item.description || '';
    }
    this.form.reset({ vId: record.vId, processId, moduleVId, submoduleVId, training, isVideo, videoId, description, isFirstVideo: false }, { emitEvent: false });
    this.selectedProcessId.set(processId);
    this.selectedModuleId.set(moduleVId);
    this.configureValidation();
    this.updateControlStates();
    this.loadModules(processId);
    this.loadSubmodules(processId, moduleVId || 0);
    this.form.markAsPristine();
    this.form.markAsUntouched();
  }

  // -------------------- CLEAR FORM --------------------
  clear(): void {
    if (this.isBusy()) return;
    this.resetForm();
  }

  private resetForm(): void {
    ++this.moduleRequestVersion;
    this.clearSubmoduleOptions();
    this.form.reset({ vId: 0, processId: 0, moduleVId: null, submoduleVId: null, training: '', isVideo: false, videoId: '', description: '', isFirstVideo: false }, { emitEvent: false });
    this.selectedProcessId.set(0);
    this.selectedModuleId.set(null);
    this.modules.set([]);
    this.loadingModules.set(false);
    this.viewing.set(false);
    this.configureValidation();
    this.updateControlStates();
    this.form.markAsPristine();
    this.form.markAsUntouched();
  }

  // -------------------- SAVE RECORD --------------------
  save(): void {
    if (this.isBusy() || this.isReadOnly()) return;
    this.form.markAllAsTouched();
    const value = this.form.getRawValue();
    const mode = this.mode();
    const training = value.training.trim();
    if (this.form.invalid || !training) {
      showMessage(this.messages, 'warn', 'Technical Skills', 'Please complete the required fields.');
      return;
    }
    if (mode !== 'process' && value.processId <= 0) return showMessage(this.messages, 'warn', 'Technical Skills', 'Select a process.');
    if (mode === 'submodule' && (!value.moduleVId || !this.processModules().some(m => m.vId === value.moduleVId))) {
      return showMessage(this.messages, 'warn', 'Technical Skills', 'Select a valid module for this process.');
    }
    if (mode === 'course' && !this.processModules().some(m => m.vId === value.moduleVId)) {
      return showMessage(this.messages, 'warn', 'Technical Skills', 'Select a valid module for this process.');
    }
    if (mode === 'course' && !this.submodules().some(s => s.vId === value.submoduleVId)) {
      return showMessage(this.messages, 'warn', 'Technical Skills', 'Select a valid Sub Menu for this module.');
    }
    if (mode === 'course' && value.isVideo && (!value.videoId.trim() || !value.description.trim())) {
      return showMessage(this.messages, 'warn', 'Technical Skills', 'Video ID and Description are required for video courses.');
    }
    let request$: Observable<TechnicalApiResponse<TechnicalSettingRow>>;
    switch (mode) {
      case 'process': request$ = this.api.saveProcess({ vId: value.vId, training }); break;
      case 'module': request$ = this.api.saveModule({ vId: value.vId, processTraining: value.processId, training }); break;
      case 'submodule': request$ = this.api.saveSubmodule({ vId: value.vId, training, processId: value.processId, moduleVId: value.moduleVId! }); break;
      case 'course':
        if (value.vId > 0) return showMessage(this.messages, 'warn', 'Technical Skills', 'Course update API is not available.');
        request$ = this.api.createCourse({
          training, processId: value.processId,
          moduleVId: value.moduleVId!,
          submoduleVId: value.submoduleVId!,
          isVideo: value.isVideo,
          videoId: value.isVideo ? value.videoId.trim() : '',
          description: value.isVideo ? value.description.trim() : '',
          isFirstVideo: value.isFirstVideo
        });
        break;
    }
    this.saving.set(true);
    request$.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.saving.set(false))).subscribe({
      next: response => {
        if (mode !== this.mode()) return;
        if (!response.success) return showMessage(this.messages, 'error', 'Technical Skills', response.message || 'Save failed.');
        showMessage(this.messages, 'success', 'Success', response.message || 'Saved successfully.');
        this.resetForm();
        this.loadData();
      },
      error: error => this.showError(error)
    });
  }

  // -------------------- DELETE CONFIRMATION MESSAGES --------------------
  private getDeleteConfirmationMessage(mode: TechnicalSettingMode): string {
    switch (mode) {
      case 'process': return 'Are you sure you want to delete this Process? All related Module, Sub Menu and its related Course will also be deleted automatically.';
      case 'module': return 'Are you sure you want to delete this Module? All related Sub Menu and its related Course will also be deleted automatically.';
      case 'submodule': return 'Are you sure you want to delete this Sub Menu? All related Course will also be deleted automatically.';
      case 'course': return 'Are you sure you want to delete this Course?';
    }
  }

  // -------------------- DELETE RECORD --------------------
  private confirmDelete(row: TechnicalSettingRow): void {
    if (this.isBusy() || !this.canManage() || row.active === 0) return;
    const mode = this.mode();
    this.confirmations.confirm({
      header: `Delete ${this.entityName()}`,
      message: this.getDeleteConfirmationMessage(mode),
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'connect-dialog-delete',
      rejectButtonStyleClass: 'connect-dialog-cancel',
      defaultFocus: 'reject',
      accept: () => this.deleteRecord(row.vId, mode)
    });
  }

  private deleteRecord(vId: number, mode: TechnicalSettingMode): void {
    if (this.isBusy() || !this.canManage()) return;
    let request$: Observable<TechnicalApiResponse<boolean>>;
    switch (mode) {
      case 'process': request$ = this.api.deleteProcess(vId); break;
      case 'module': request$ = this.api.deleteModule(vId); break;
      case 'submodule': request$ = this.api.deleteSubmodule(vId); break;
      case 'course': request$ = this.api.deleteCourse(vId); break;
    }
    this.deleting.set(true);
    request$.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.deleting.set(false))).subscribe({
      next: response => {
        if (mode !== this.mode()) return;
        if (!response.success) return showMessage(this.messages, 'error', 'Technical Skills', response.message || 'Delete failed.');
        showMessage(this.messages, 'success', 'Success', response.message || 'Deleted successfully.');
        if (this.form.controls.vId.value === vId) this.resetForm();
        this.loadData();
      },
      error: error => this.showError(error)
    });
  }

  // -------------------- MESSAGES --------------------
  private showError(error: HttpErrorResponse): void {
    const message = error.error?.message;
    showMessage(this.messages, 'error', 'Technical Skills', typeof message === 'string' && message.trim() ? message : 'Unable to communicate with the Technical Skills API.');
  }
}
