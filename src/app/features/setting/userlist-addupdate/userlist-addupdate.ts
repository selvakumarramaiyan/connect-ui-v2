import { Component, DestroyRef, OnInit, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, map, of, finalize } from 'rxjs';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { DatePickerModule } from 'primeng/datepicker';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { environment } from '../../../../environments/environment';
import { Location } from '@angular/common';
import { InputMaskModule } from 'primeng/inputmask';
import { removePhoneFormat } from '../../../shared/validators/phone.validator';
import { ClientAssign } from "../client-assign/client-assign";
import { ButtonModule } from 'primeng/button';
import { MultiSelectModule } from 'primeng/multiselect';
import { formatDateTime, parseDateTime } from '../../../shared/utils/date.utils';
import { DateTimePicker } from '../../../shared/components/date-time-picker/date-time-picker';

interface DropdownOption {
  label: string;
  value: string | number;
}

type ApiItem = Record<string, unknown>;
interface ApiResponse<T> {
  data?: T;
  success?: boolean;
  message?: string;
  errors?: string[];
}

@Component({
  selector: 'app-userlist-addupdate',
  standalone: true,
  imports: [ReactiveFormsModule, InputTextModule, SelectModule, DatePickerModule, ToggleSwitchModule, DateTimePicker, ToastModule, InputMaskModule, ClientAssign, ButtonModule, MultiSelectModule],
  providers: [MessageService],
  templateUrl: './userlist-addupdate.html',
  styleUrl: './userlist-addupdate.scss'
})

export class UserlistAddupdate implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly baseUrl = environment.apiBaseUrl;
  private readonly usersUrl = `${this.baseUrl}/api/users`;
  private readonly location = inject(Location);
  readonly assignmentUserId = signal(0);

  private readonly viewMode = toSignal(
    this.route.queryParamMap.pipe(map(params => params.get('mode') === 'view')),
    { initialValue: this.route.snapshot.queryParamMap.get('mode') === 'view' }
  );

  readonly isViewMode = computed(() => this.viewMode());
  readonly isEditMode = signal(false);
  readonly isSubmitting = signal(false);
  readonly isLoading = signal(false);
  readonly userLoaded = signal(false);
  readonly photoFileName = signal('');
  readonly existingPhotoName = signal('');
  readonly countryCodes = [{ label: 'IND (+91)', value: '+91' }];
  readonly managerOptions = signal<DropdownOption[]>([]);
  readonly practiceOptions = signal<DropdownOption[]>([]);
  readonly shiftOptions = signal<DropdownOption[]>([]);
  readonly roleOptions = signal<DropdownOption[]>([]);
  readonly clientOptions = signal<DropdownOption[]>([]);

  private editingId = 0;
  private photoFile: File | null = null;
  @ViewChild(ClientAssign) private clientAssign?: ClientAssign;

  readonly userForm = this.fb.group({
    userId: this.fb.nonNullable.control('', Validators.required),
    firstName: this.fb.nonNullable.control('', Validators.required),
    lastName: this.fb.nonNullable.control('', Validators.required),
    email: this.fb.nonNullable.control('', [Validators.required, Validators.email]),
    countryCode: this.fb.nonNullable.control('+91'),
    phone: this.fb.nonNullable.control(''),
    designation: this.fb.nonNullable.control('', Validators.required),
    location: this.fb.nonNullable.control(''),
    reportingManager: this.fb.control<string | number | null>(null, Validators.required),
    superManager: this.fb.control<string | number | null>(null),
    practiceArea: this.fb.control<string | number | null>(null),
    dateOfJoining: this.fb.control<Date | null>(null),
    shiftType: this.fb.control<string | number | null>(null),
    clientIds: this.fb.nonNullable.control<number[]>([]),
    mis: this.fb.nonNullable.control(false),
    isMFA: this.fb.nonNullable.control(false, Validators.requiredTrue),
    emailNotify: this.fb.nonNullable.control(false),
    entity: this.fb.nonNullable.control('CogNet'),
    role: this.fb.control<string | number | null>(null, Validators.required),
    active: this.fb.nonNullable.control(true)
  });

  constructor() {
    effect(() => {
      if (this.isViewMode()) {
        this.userForm.disable({ emitEvent: false });
      } else if (!this.isLoading() && (!this.isEditMode() || this.userLoaded())) {
        this.userForm.enable({ emitEvent: false });
        this.syncEmailNotify();
      }
    });
  }

  ngOnInit(): void {
    this.userForm.controls.isMFA.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.syncEmailNotify());

    const params = this.route.snapshot.queryParamMap;
    const mode = params.get('mode');
    const idParam = params.get('id');

    // Validate mode
    if (mode !== 'add' && mode !== 'edit' && mode !== 'view') {
      this.showError('Invalid user operation.');
      this.userForm.disable({ emitEvent: false });
      return;
    }
    this.isEditMode.set(mode === 'edit' || mode === 'view');

    // Add User
    if (mode === 'add') {
      this.loadOptions();
      return;
    }

    // Edit / View User
    const id = Number(idParam);
    if (idParam === null || !Number.isSafeInteger(id) || id <= 0) {
      this.showError('Invalid user ID.');
      this.userForm.disable({ emitEvent: false });
      return;
    }

    this.editingId = id;
    this.assignmentUserId.set(id);
    this.loadOptionsAndUser(id);
  }

  private loadOptions(): void {
    this.loadLookups().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(options => this.setOptions(options));
  }

  private loadOptionsAndUser(userId: number): void {
    this.isLoading.set(true);
    this.userForm.disable({ emitEvent: false });

    forkJoin({
      options: this.loadLookups(),
      userResponse: this.http.get<ApiResponse<ApiItem>>(`${this.usersUrl}/${userId}`)
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.isLoading.set(false))
    ).subscribe({
      next: ({ options, userResponse }) => {
        if (userResponse.success === false || !userResponse.data) {
          this.showError(userResponse.message || 'Unable to load user details.');
          return;
        }

        const user = userResponse.data;

        if (Number(this.pick(user, 'user_ID', 'userId', 'id')) !== userId) {
          this.showError('Invalid user details received.');
          return;
        }

        this.setOptions(options);
        this.patchUser(user);
        this.userLoaded.set(true);

        if (!this.isViewMode()) {
          this.userForm.enable({ emitEvent: false });
          this.syncEmailNotify();
        }
      },
      error: (error: HttpErrorResponse) => {
        this.showError(this.apiErrorMessage(error, 'Unable to load user details.'));
      }
    });
  }

  private loadLookups() {
    return forkJoin({
      managers: this.fetchOptions(`${this.baseUrl}/api/users/managers`, ['userId'], ['fullName']),
      practices: this.fetchOptions(`${this.baseUrl}/api/process?includeInactive=false`, ['id'], ['processName']),
      shifts: this.fetchOptions(`${this.baseUrl}/api/miscellaneous?masterType=User_Shift_Type&includeInactive=false`, ['masterName'], ['masterName']),
      roles: this.fetchOptions(`${this.baseUrl}/api/roles`, ['roleId'], ['roleName']),
      clients: this.fetchOptions(`${this.baseUrl}/api/Clients`, ['clientId', 'id'], ['clientName', 'name'])
    });
  }

  private fetchOptions(url: string, idKeys: string[], labelKeys: string[]) {
    return this.http.get<unknown>(url).pipe(
      map(result => this.toOptions(result, idKeys, labelKeys)),
      catchError(error => {
        console.warn('Lookup API failed:', url, error);
        return of([] as DropdownOption[]);
      })
    );
  }

  private toOptions(response: unknown, idKeys: string[], labelKeys: string[]): DropdownOption[] {
    const root = response as any;
    const data = root?.data ?? root;
    const list: unknown = Array.isArray(data) ? data : (data?.items ?? data?.records ?? data?.results ?? data?.data ?? []);
    if (!Array.isArray(list)) return [];

    return list.flatMap((item: unknown) => {
      if (typeof item === 'string' || typeof item === 'number') {
        return [{ label: String(item), value: item }];
      }
      if (!item || typeof item !== 'object') return [];
      const record = item as ApiItem;
      const id = this.pick(record, ...idKeys);
      let label = this.pick(record, ...labelKeys);
      if (label == null && this.pick(record, 'first_Name', 'firstName')) {
        label = [this.pick(record, 'first_Name', 'firstName'), this.pick(record, 'last_Name', 'lastName')]
          .filter(Boolean).join(' ');
      }
      const value = id ?? label;
      if (value === null || value === undefined || value === '') return [];
      return [{ label: String(label ?? value), value: value as string | number }];
    });
  }

  private setOptions(options: {
    managers: DropdownOption[];
    practices: DropdownOption[];
    shifts: DropdownOption[];
    roles: DropdownOption[];
    clients: DropdownOption[];
  }): void {
    this.managerOptions.set(options.managers);
    this.practiceOptions.set(options.practices);
    this.shiftOptions.set(options.shifts);
    this.roleOptions.set(options.roles);
    this.clientOptions.set(options.clients.map(item => ({
      label: item.label,
      value: Number(item.value)
    })).filter(item => Number.isSafeInteger(item.value) && item.value > 0));
  }

  private pick(data: ApiItem, ...keys: string[]): unknown {
    for (const key of keys) {
      if (data[key] !== null && data[key] !== undefined) return data[key];
      const actual = Object.keys(data).find(k => k.replace(/_/g, '').toLowerCase() === key.replace(/_/g, '').toLowerCase());
      if (actual && data[actual] != null) return data[actual];
    }
    return null;
  }

  private selectValue(
    value: unknown,
    options: DropdownOption[]
  ): string | number | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const option = options.find(o =>
      String(o.value).toLowerCase() === String(value).toLowerCase() ||
      o.label.toLowerCase() === String(value).toLowerCase()
    );

    return option?.value ?? null;
  }

  private bool(value: unknown): boolean {
    return value === true || value === 1 || String(value).toLowerCase() === 'true' || String(value).toLowerCase() === 'yes';
  }

  private patchUser(user: ApiItem): void {
    const joining = this.pick(user, 'dateOfJoining', 'doj');
    const parsedDate = parseDateTime(joining == null ? null : String(joining));
    const roleId = this.pick(user, 'roleId', 'role_Id', 'role');
    const roleName = this.pick(user, 'roleName');

    this.userForm.patchValue({
      userId: String(this.pick(user, 'username', 'userId') ?? ''),
      firstName: String(this.pick(user, 'first_Name', 'firstName') ?? ''),
      lastName: String(this.pick(user, 'last_Name', 'lastName') ?? ''),
      email: String(this.pick(user, 'email') ?? ''),
      countryCode: String(this.pick(user, 'countryCode') ?? '+91'),
      phone: String(this.pick(user, 'phone') ?? ''),
      designation: String(this.pick(user, 'title', 'designation') ?? ''),
      location: String(this.pick(user, 'location') ?? ''),
      reportingManager: this.selectValue(
        this.pick(user, 'reporting_manager', 'reportingManager', 'reportingManagerId'),
        this.managerOptions()
      ),
      superManager: this.selectValue(
        this.pick(user, 'superManager'),
        this.managerOptions()
      ),
      practiceArea: this.selectValue(
        this.pick(user, 'pa', 'practiceAreaId', 'practiceArea'),
        this.practiceOptions()
      ),
      dateOfJoining: parsedDate,
      shiftType: this.selectValue(
        this.pick(user, 'shiftType'),
        this.shiftOptions()
      ),
      clientIds: this.parseClientIds(
        this.pick(user, 'clientIds', 'ClientIds')
      ),
      mis: this.bool(this.pick(user, 'isMIS', 'mis')),
      isMFA: this.bool(this.pick(user, 'isMFA')),
      emailNotify: this.bool(this.pick(user, 'emailNotify', 'notification_Email')),
      entity: String(this.pick(user, 'entity') ?? ''),
      role: this.selectValue(roleId ?? roleName, this.roleOptions()),
      active: this.bool(this.pick(user, 'active'))
    }, { emitEvent: false });
    this.syncEmailNotify();
    this.existingPhotoName.set(String(this.pick(user, 'photo', 'photoName') ?? ''));
    this.userForm.markAsPristine();
  }

  private isManagerRole(role: string | number | null): boolean {
    // API role IDs: Manager = 505, Practice Lead = 511.
    return role !== null && ['505', '511'].includes(String(role));
  }

  private syncEmailNotify(): void {
    // MFA requires Email Notify to be selected, but keep the control enabled.
    // The ToggleSwitch readonly input prevents user changes while MFA is ON.
    if (this.userForm.controls.isMFA.value) {
      this.userForm.controls.emailNotify.setValue(true, { emitEvent: false });
    }
  }

  getFieldError(field: string): boolean {
    const control = this.userForm.get(field);
    return !!control && control.invalid && (control.touched || control.dirty) && !this.isViewMode();
  }

  onPhotoSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (this.isViewMode() || this.isSubmitting()) { input.value = ''; return; }
    const file = input.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      input.value = '';
      this.showMessage('warn', 'Invalid Photo', 'Choose a JPG, PNG or WebP image up to 2 MB.');
      return;
    }
    this.photoFile = file;
    this.photoFileName.set(file.name);
  }

  saveUser(): void {
    if (this.isViewMode() || this.isSubmitting() || this.isLoading() || this.userForm.disabled) return;
    this.userForm.markAllAsTouched();
    if (this.userForm.invalid) {
      this.showMessage('warn', 'Validation Required', 'Please complete the required fields.');
      return;
    }

    const values = this.userForm.getRawValue();
    const body = new FormData();
    const append = (key: string, value: unknown): void => {
      if (value !== null && value !== undefined && value !== '') body.append(key, String(value));
    };
    if (!this.isEditMode()) append('Username', values.userId.trim());
    append('FirstName', values.firstName.trim());
    append('LastName', values.lastName.trim());
    append('Email', values.email.trim());
    append('CountryCode', values.countryCode);
    append('Phone', removePhoneFormat(values.phone));
    append('Designation', values.designation);
    append('Location', values.location);
    append('ReportingManagerId', values.reportingManager);
    append('SuperManagerId', values.superManager);
    append('PracticeAreaId', values.practiceArea);
    append('DateOfJoining', formatDateTime(values.dateOfJoining));
    append('ShiftType', values.shiftType);
    body.append('ClientIds', values.clientIds.join(','));
    append('IsManager', this.isManagerRole(values.role));
    append('IsMis', values.mis);
    append('IsMFA', values.isMFA);
    append('EmailNotify', values.isMFA ? true : values.emailNotify);
    append('Entity', values.mis ? values.entity : '');
    append('RoleId', values.role);
    const selectedRole = this.roleOptions().find(r => String(r.value) === String(values.role));
    append('RoleName', selectedRole?.label ?? '');
    append('Active', this.isEditMode() ? values.active : true);

    if (this.photoFile) {
      body.append('photo', this.photoFile, this.photoFile.name);
    }

    this.isSubmitting.set(true);
    const request$ = this.isEditMode()
      ? this.http.put<ApiResponse<unknown> | null>(`${this.usersUrl}/${this.editingId}`, body)
      : this.http.post<ApiResponse<unknown> | null>(this.usersUrl, body);

    request$.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.isSubmitting.set(false))
    ).subscribe({
      next: response => {
        if (response?.success === false || response?.data === false) {
          this.showError(response?.message || 'Unable to save user.');
          return;
        }

        this.messageService.add({
          severity: 'success',
          summary: 'Success',
          detail: response?.message || (this.isEditMode()
            ? 'User updated successfully.'
            : 'User created successfully.'),
          life: 1000
        });

        if (this.isEditMode()) {
          this.userForm.markAsPristine();
          this.clientAssign?.refreshClients();
          return;
        }

        setTimeout(() => {
          void this.router.navigateByUrl('/app/connect/setting/user-management');
        }, 1000);
      },
      error: (error: HttpErrorResponse) => {
        const message = this.apiErrorMessage(error, 'Unable to save user.');

        if (error.status === 409) {
          this.showMessage('warn', 'Duplicate Record', message);
          return;
        }

        this.showError(message);
      }
    });
  }

  private apiErrorMessage(error: HttpErrorResponse, fallback: string): string {
    const detail = error.error?.message ?? error.error?.title;
    if (typeof detail === 'string' && detail.trim()) return detail;
    return error.status === 0 ? 'Unable to connect to the API.' : fallback;
  }

  private showError(detail: string): void {
    this.showMessage('error', 'Error', detail);
  }

  private showMessage(severity: 'success' | 'warn' | 'error', summary: string, detail: string): void {
    this.messageService.add({ severity, summary, detail, life: 1000 });
  }

  cancel(): void {
    void this.router.navigateByUrl('/app/connect/setting/user-management');
  }

  private parseClientIds(value: unknown): number[] {
    if (value === null || value === undefined || value === '') return [];

    const ids = Array.isArray(value) ? value : String(value).split(',');

    return ids
      .map(id => Number(id))
      .filter(id => Number.isSafeInteger(id) && id > 0);
  }
}
