import { Component, DestroyRef, Input, OnChanges, OnInit, SimpleChanges, inject, output, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, firstValueFrom, forkJoin } from 'rxjs';
import { InputTextModule } from 'primeng/inputtext';
import { InputMaskModule } from 'primeng/inputmask';
import { SelectModule } from 'primeng/select';
import { DatePickerModule } from 'primeng/datepicker';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { MessageService } from 'primeng/api';
import { environment } from '../../../../../environments/environment';
import { formatDate, formatDateTime, parseDate, parseDateTime } from '../../../../shared/utils/date.utils';
import { showMessage } from '../../../../shared/utils/notification.utils';
import { ApiResponse } from '../../../../core/auth/models/api-response.model';
import { ClientTypeOption, ClientTypeMaster, ClientDetails, ClientSaveResult } from '../../../../core/interface/client/client.models';
import { DateTimePicker } from '../../../../shared/components/date-time-picker/date-time-picker';

@Component({
  selector: 'app-client-demographics',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    InputTextModule,
    InputMaskModule,
    SelectModule,
    DatePickerModule,
    ToggleSwitchModule,
    DateTimePicker
  ],
  templateUrl: './client-demographics.html'
})

export class ClientDemographics implements OnInit, OnChanges {
  // Dependencies
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messages = inject(MessageService);

  // Outputs
  readonly clientNameChange = output<string>();
  readonly clientCreated = output<number>();

  // Inputs
  @Input() clientId = 0;
  @Input() readOnly = false;

  // State Signals
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly clientTypeOptions = signal<ClientTypeOption[]>([]);

  // API Endpoints
  private readonly baseUrl = environment.apiBaseUrl;
  private readonly clientsEndpoint = `${this.baseUrl}/api/Clients`;
  private readonly miscellaneousEndpoint = `${this.baseUrl}/api/miscellaneous`;

  // Form
  readonly demographicsForm = this.fb.nonNullable.group({
    clientName: ['', [Validators.required, Validators.pattern(/\S/)]],
    address: ['', [Validators.required, Validators.pattern(/\S/)]],
    city: ['', [Validators.required, Validators.pattern(/\S/)]],
    state: ['', [Validators.required, Validators.pattern(/\S/)]],
    zip: ['', [Validators.required, Validators.pattern(/^\d{5}(-\d{4})?$/)]],
    phone: ['', [Validators.pattern(/^\d{10}$/)]],
    clientType: ['', Validators.required],
    otherClientType: [''],
    effectiveDate: this.fb.control<Date | null>(null, Validators.required),
    active: [true],
    terminationDate: this.fb.control<Date | null>(null)
  });

  // Lifecycle
  ngOnInit(): void {
    this.demographicsForm.controls.active.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(active => this.updateTerminationValidation(active));
    this.demographicsForm.controls.clientType.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(value => this.updateOtherClientTypeValidation(value));
    this.updateTerminationValidation(this.demographicsForm.controls.active.value);
    this.updateOtherClientTypeValidation(this.demographicsForm.controls.clientType.value);
    this.applyReadOnly();
    if (this.clientId > 0) {
      this.loadClient();
    } else {
      this.loadClientTypes();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['readOnly']) {
      this.applyReadOnly();
    }
  }

  // Form Helpers
  private applyReadOnly(): void {
    if (this.readOnly) {
      this.demographicsForm.disable({ emitEvent: false });
    } else {
      this.demographicsForm.enable({ emitEvent: false });
    }
  }

  private updateTerminationValidation(active: boolean): void {
    const control = this.demographicsForm.controls.terminationDate;
    if (active) {
      control.clearValidators();
      control.setValue(null, { emitEvent: false });
      control.markAsUntouched();
    } else {
      control.setValidators(Validators.required);
    }
    control.updateValueAndValidity({ emitEvent: false });
  }

  // Other Client Type Helpers
  isOtherClientType(): boolean {
    const other = this.otherClientTypeOption();
    return !!other && this.demographicsForm.controls.clientType.value === other;
  }

  private otherClientTypeOption(): string | null {
    return this.clientTypeOptions().find(option => option.label.toLowerCase() === 'others')?.value ?? null;
  }

  private updateOtherClientTypeValidation(clientType: string): void {
    const control = this.demographicsForm.controls.otherClientType;

    if (clientType === 'Others') {
      control.setValidators([
        Validators.required,
        Validators.pattern(/\S/)
      ]);
    } else {
      control.clearValidators();
    }

    control.updateValueAndValidity({ emitEvent: false });
  }

  private resolveClientType(value: string | null): { clientType: string; otherClientType: string } {
    const saved = (value ?? '').trim();
    const options = this.clientTypeOptions();
    const masterType = options.find(option => option.value.toLowerCase() === saved.toLowerCase());
    if (masterType) return { clientType: masterType.value, otherClientType: '' };
    const otherOption = this.otherClientTypeOption();
    if (saved && otherOption) return { clientType: otherOption, otherClientType: saved };
    return { clientType: saved, otherClientType: '' };
  }

  // Client Type API
  private getClientTypeParams(): HttpParams {
    return new HttpParams()
      .set('masterType', 'Type_of_Client')
      .set('includeInactive', 'false');
  }

  private loadClientTypes(): void {
    this.isLoading.set(true);
    this.http.get<ApiResponse<ClientTypeMaster[]>>(
      this.miscellaneousEndpoint,
      { params: this.getClientTypeParams() }
    )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoading.set(false))
      )
      .subscribe({
        next: response => {
          if (response.success && Array.isArray(response.data)) {
            this.setClientTypes(response.data);
          } else {
            showMessage(
              this.messages,
              'error',
              'Load Failed',
              response.message || 'Unable to load client types.'
            );
          }
        },
        error: (error: HttpErrorResponse) => {
          showMessage(
            this.messages,
            'error',
            'Load Failed',
            error.error?.message || 'Unable to load client types.'
          );
        }
      });
  }

  private setClientTypes(data: ClientTypeMaster[]): void {
    const options = data
      .filter(item => item.isActive && !!item.masterName?.trim())
      .map(item => ({
        label: item.masterName.trim(),
        value: item.masterName.trim()
      }));
    this.clientTypeOptions.set(options);
    this.updateOtherClientTypeValidation(this.demographicsForm.controls.clientType.value);
    this.ensureSelectedClientType();
  }

  private ensureSelectedClientType(): void {
    const selected = this.demographicsForm.controls.clientType.value;
    if (!selected || this.clientTypeOptions().some(option => option.value === selected)) return;
    this.clientTypeOptions.update(options => [
      ...options,
      { label: selected, value: selected }
    ]);
  }

  // Client Details API
  loadClient(): void {
    if (this.clientId <= 0) return;
    this.isLoading.set(true);
    forkJoin({
      client: this.http.get<ApiResponse<ClientDetails>>(
        `${this.clientsEndpoint}/${this.clientId}`
      ),
      types: this.http.get<ApiResponse<ClientTypeMaster[]>>(
        this.miscellaneousEndpoint,
        { params: this.getClientTypeParams() }
      )
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoading.set(false))
      )
      .subscribe({
        next: ({ client, types }) => {
          if (types.success && Array.isArray(types.data)) {
            this.setClientTypes(types.data);
          } else {
            showMessage(
              this.messages,
              'error',
              'Load Failed',
              types.message || 'Unable to load client types.'
            );
          }
          if (!client.success || !client.data) {
            showMessage(
              this.messages,
              'error',
              'Load Failed',
              'Unable to load client details.'
            );
            return;
          }
          const data = client.data;
          const active = Number(data.status) === 1;
          const clientType = this.resolveClientType(data.typeOfClient);
          this.demographicsForm.patchValue({
            clientName: data.clientName ?? '',
            address: data.address ?? '',
            city: data.city ?? '',
            state: data.state ?? '',
            zip: data.zip ?? '',
            phone: (data.phoneNo ?? '').replace(/\D/g, ''),
            clientType: clientType.clientType,
            otherClientType: clientType.otherClientType,
            effectiveDate: parseDateTime(data.startDate),
            active,
            terminationDate: active ? null : parseDateTime(data.endDate)
          }, { emitEvent: false });
          this.clientNameChange.emit(data.clientName ?? '');
          this.updateTerminationValidation(active);
          this.updateOtherClientTypeValidation(clientType.clientType);
          this.ensureSelectedClientType();
          this.demographicsForm.markAsPristine();
          this.applyReadOnly();
        },
        error: (error: HttpErrorResponse) => {
          showMessage(
            this.messages,
            'error',
            'Load Failed',
            error.error?.message || 'Unable to load client details.'
          );
        }
      });
  }

  // Save / Update Client
  async saveClient(): Promise<boolean> {
    if (this.readOnly || this.isSaving() || this.isLoading()) return false;
    this.demographicsForm.markAllAsTouched();
    if (this.demographicsForm.invalid) {
      showMessage(
        this.messages,
        'warn',
        'Validation Required',
        'Please complete all required client demographics fields.'
      );
      return false;
    }
    const values = this.demographicsForm.getRawValue();
    const isUpdate = this.clientId > 0;
    const payload = {
      clientId: isUpdate ? this.clientId : 0,
      clientName: values.clientName.trim(),
      industry: null,
      address: values.address.trim(),
      city: values.city.trim(),
      state: values.state.trim(),
      zip: values.zip.trim(),
      phoneNo: values.phone.trim() || null,
      logos: null,
      startDate: formatDateTime(values.effectiveDate),
      endDate: values.active ? null : formatDateTime(values.terminationDate),
      status: values.active ? 1 : 0,
      typeOfClient: this.isOtherClientType() ? values.otherClientType.trim() : values.clientType
    };
    this.isSaving.set(true);
    try {
      const response = await firstValueFrom(
        this.http.post<ApiResponse<ClientSaveResult | null>>(
          this.clientsEndpoint,
          payload
        ).pipe(takeUntilDestroyed(this.destroyRef))
      );
      if (!response.success) {
        showMessage(
          this.messages,
          'error',
          isUpdate ? 'Update Failed' : 'Save Failed',
          response.message || 'Unable to save client details.'
        );
        return false;
      }
      if (!isUpdate) {
        const newClientId = response.data?.clientId;
        if (!Number.isSafeInteger(newClientId) || !newClientId || newClientId <= 0) {
          showMessage(
            this.messages,
            'error',
            'Invalid Response',
            'Client was saved, but the API did not return a valid Client ID.'
          );
          return false;
        }
        this.clientCreated.emit(newClientId);
      }
      this.demographicsForm.markAsPristine();
      this.clientNameChange.emit(values.clientName.trim());
      showMessage(
        this.messages,
        'success',
        isUpdate ? 'Client Updated' : 'Client Created',
        response.message || (isUpdate
          ? 'Client updated successfully.'
          : 'Client created successfully.')
      );
      return true;
    } catch (error) {
      const httpError = error as HttpErrorResponse;
      showMessage(
        this.messages,
        'error',
        isUpdate ? 'Update Failed' : 'Save Failed',
        httpError.error?.message || 'Unable to save client details.'
      );
      return false;
    } finally {
      this.isSaving.set(false);
    }
  }

  // Validation Helper
  getFieldError(field: string): boolean {
    const control = this.demographicsForm.get(field);
    return !!control && control.invalid && (control.touched || control.dirty);
  }
}
