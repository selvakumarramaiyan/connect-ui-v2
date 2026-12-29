import {
  Component,
  DestroyRef,
  Input,
  OnChanges,
  OnInit,
  Output,
  EventEmitter,
  SimpleChanges,
  inject,
  signal,
  computed,
  input,
} from '@angular/core';
import { CommonModule, formatDate } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Observable,
  Subject,
  catchError,
  debounceTime,
  finalize,
  of,
  startWith,
  switchMap,
  from as rxFrom,
} from 'rxjs';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { SelectModule } from 'primeng/select';
import ExcelJS from 'exceljs';
import { DatePickerModule } from 'primeng/datepicker';
export type SortDirection = 'asc' | 'desc';

export interface GridColumn {
  field: string;
  header: string;
  type?: 'text' | 'number' | 'date' | 'boolean' | 'badge' | string;
  sortable?: boolean;
  sortKey?: string | null;
  width?: string | null;
  dateFormat?: string | null;
  badgeMap?: Record<string, string> | null;
}

export interface GridAction {
  fieldName: string;
  header?: string | null;
  label: string;
  type: 'button' | 'link' | 'badge' | 'format' | string;
  method: string;
  variant?: string | null;
  icon?: string | null;
  hideWhen?: {
    field: string;
    equals: unknown;
  } | null;
  cssClass?: string | null;
  width?: string | null;
  dateFormat?: string | null;
}
export interface GridActionEvent<T> {
  method: string;
  row: T;
}

export interface GridPagedResult<T> {
  columns?: GridColumn[] | null;
  actions?: GridAction[] | null;
  filters?: GridFilter[] | null;
  items: T[];

  // Optional report totals
  totals?: Record<string, unknown> | null;

  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface GridApiResponse<T> {
  data: GridPagedResult<T> | null;
  success: boolean;
  message: string;
  statusCode: number;
  errors: string[];
}

export interface GridFilter {
  field: string;
  label: string;
  inputType: 'text' | 'number' | 'date' | 'dropdown' | 'checkbox' | 'hidden' | string;
  format?: string | null; // 'MM' | 'YYYY'
  dropdownFunction?: string | null; // key into dropdownResolvers
  isRequired: boolean;
  defaultValue?: string | null;
}

export interface DropdownOption {
  label: string;
  value: string | number | boolean | null;
}

export type DropdownResolver = (
  filters: Readonly<Record<string, unknown>>,
) => Observable<DropdownOption[]> | Promise<DropdownOption[]> | DropdownOption[];

@Component({
  selector: 'app-global-table',
  standalone: true,
  imports: [CommonModule, FormsModule, TableModule, TagModule, SelectModule, DatePickerModule],
  templateUrl: './global-table.html',
  styleUrl: './global-table.scss',
})
export class GlobalTable<T extends Record<string, any> = Record<string, any>>
  implements OnInit, OnChanges {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  @Input() endpoint = '';
  //@Input() pageSize = 10;
  //@Input() pageSizeOptions: number[] = [10, 25, 50, 100];
  @Input() pageSize = 50;
  @Input() pageSizeOptions: number[] = [50, 100, 150, 200];
  @Input() defaultSortBy = '';
  @Input() defaultSortDirection: SortDirection = 'asc';
  @Input() searchPlaceholder = 'Search...';
  @Input() exportFileName = 'Export.xlsx';
  @Input() extraParams: Record<string, string | number | boolean | null | undefined> = {};
  // Parent supplies functions keyed by the SP's DropdownFunction name
  @Input() dropdownResolvers: Record<string, DropdownResolver> = {};
  @Input() filterDependencies: Record<string, string[]> = {};
  @Input() gridFilters: readonly GridFilter[] | null = null;
  @Input() sendIsSearch = false;
  private readonly searchApplied = signal(false);
  readonly filters = signal<GridFilter[]>([]);
  readonly filterValues = signal<Record<string, unknown>>({});
  readonly dropdownOptions = signal<Record<string, DropdownOption[]>>({});
  readonly additionalParams = input<Record<string, string | number | boolean>>({});
  readonly allowedActionMethods = input<readonly string[] | null>(null);
  readonly gridActions = input<readonly GridAction[] | null>(null);
  readonly visibleFilters = computed(() =>
    this.filters().filter((f) => f.inputType?.toLowerCase() !== 'hidden'),
  );

  private readonly filterDefaults: Record<string, unknown> = {};
  private readonly loadedDropdowns = new Set<string>();
  private readonly dropdownRequestVersions = new Map<string, number>();
  //END

  @Output() actionClick = new EventEmitter<GridActionEvent<T>>();
  @Output() rowClick = new EventEmitter<T>();

  readonly gridColumns = input<readonly GridColumn[] | null>(null);
  private readonly apiColumns = signal<GridColumn[]>([]);
  readonly columns = computed(() => this.gridColumns() ?? this.apiColumns());
  private readonly apiActions = signal<GridAction[]>([]);
  readonly actions = computed<readonly GridAction[]>(() =>
    this.gridActions() ?? this.apiActions()
  );
  readonly rows = signal<T[]>([]);

  readonly permittedActions = computed(() => {
    const allowedMethods = this.allowedActionMethods();

    return this.actions().filter(action =>
      this.isClickableAction(action) &&
      (
        allowedMethods === null ||
        allowedMethods.includes(action.method)
      )
    );
  });

  // NEW: Optional report totals
  readonly totals = signal<Record<string, unknown> | null>(null);

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly page = signal(1);
  readonly totalCount = signal(0);
  readonly totalPages = signal(0);
  readonly search = signal('');
  readonly sortBy = signal('');
  readonly sortDirection = signal<SortDirection>('asc');

  readonly from = computed(() =>
    this.totalCount() === 0 ? 0 : (this.page() - 1) * this.pageSize + 1,
  );

  readonly to = computed(() => Math.min(this.page() * this.pageSize, this.totalCount()));

  readonly pages = computed(() => {
    const total = this.totalPages();
    const current = this.page();
    const start = Math.max(1, Math.min(current - 2, total - 4));
    const end = Math.min(total, start + 4);

    return Array.from({ length: Math.max(0, end - start + 1) }, (_, i) => start + i);
  });

  private readonly reload$ = new Subject<void>();
  private readonly search$ = new Subject<string>();
  private initialized = false;

  readonly appliedFilterValues = signal<Record<string, unknown>>({});
  readonly appliedSearch = signal('');
  readonly filterErrors = signal<Record<string, string>>({});
  readonly isManualSearch = computed(() => this.mainFilters().length > 0);

  // Active checkbox - Bottom toolbar near Reset
  readonly activeCheckboxFilters = computed(() =>
    this.checkboxFilters().filter(
      filter => filter.field.toLowerCase() === 'active'
    )
  );

  // Other checkboxes - Top filter section
  readonly topCheckboxFilters = computed(() =>
    this.checkboxFilters().filter(
      filter => filter.field.toLowerCase() !== 'active'
    )
  );

  // Control top filter section visibility
  readonly hasTopFilters = computed(() =>
    this.mainFilters().length > 0 ||
    this.topCheckboxFilters().length > 0 ||
    this.isManualSearch()
  );

  ngOnInit(): void {
    this.sortBy.set(this.defaultSortBy);
    this.sortDirection.set(this.defaultSortDirection);

    this.initializeLocalFilters();

    this.search$
      .pipe(debounceTime(400), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.isManualSearch() || this.appliedSearch() === this.search().trim()) return;
        this.appliedSearch.set(this.search().trim());
        this.page.set(1);
        this.reload();
      });

    this.reload$
      .pipe(
        startWith(undefined),
        switchMap(() => {
          if (!this.endpoint.trim()) {
            this.error.set('API endpoint is not configured.');
            this.loading.set(false);
            return of(null);
          }

          this.loading.set(true);
          this.error.set(null);

          return this.http
            .get<GridApiResponse<T>>(this.endpoint, { params: this.buildParams() })
            .pipe(
              catchError((error: HttpErrorResponse) => {
                this.error.set(error.error?.message || 'Unable to load records. Please try again.');
                return of(null);
              }),
              finalize(() => this.loading.set(false)),
            );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => {
        if (!response) {
          this.rows.set([]);
          this.totals.set(null);
          this.totalCount.set(0);
          this.totalPages.set(0);
          return;
        }

        if (!response.success || !response.data) {
          this.error.set(response.message || 'Unable to retrieve records.');
          this.rows.set([]);
          this.totals.set(null);
          this.totalCount.set(0);
          this.totalPages.set(0);
          return;
        }

        const data = response.data;

        this.apiColumns.set(data.columns ?? []);
        this.apiActions.set(data.actions ?? []);
        //karthi
        if (this.gridFilters === null) {
          this.filters.set(data.filters ?? []);
          this.initFilters(data.filters ?? []);
        }
        //End
        this.rows.set(data.items ?? []);

        // Optional report totals
        this.totals.set(data.totals && Object.keys(data.totals).length > 0 ? data.totals : null);

        this.page.set(data.page);
        this.pageSize = data.pageSize;
        this.totalCount.set(data.totalCount);
        this.totalPages.set(data.totalPages);
      });

    this.initialized = true;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.initialized) return;

    if (changes['endpoint'] || changes['gridFilters'] ||
      (changes['extraParams'] && this.gridFilters !== null)) {
      this.resetFilterState();
      this.initializeLocalFilters();
    }
    if (changes['endpoint'] || changes['extraParams'] || changes['gridFilters']) {
      this.page.set(1);
      this.reload();
    }
  }

  reload(): void {
    this.reload$.next();
  }

  onSearchChange(value: string): void {
    this.search.set(value);
    if (!this.isManualSearch()) {
      this.search$.next(value.trim());
    }
  }

  onSort(column: GridColumn): void {
    if (!column.sortable) return;

    const key = column.sortKey || column.field;

    if (this.sortBy() !== key) {
      this.sortBy.set(key);
      this.sortDirection.set('asc');
    } else if (this.sortDirection() === 'asc') {
      this.sortDirection.set('desc');
    } else {
      // Third click: remove sorting
      this.sortBy.set('');
      this.sortDirection.set('asc');
    }

    this.page.set(1);
    this.reload();
  }

  isSorted(column: GridColumn): boolean {
    return this.sortBy() === (column.sortKey || column.field);
  }

  goTo(page: number): void {
    if (page < 1 || page > this.totalPages() || page === this.page()) return;

    this.page.set(page);
    this.reload();
  }

  onPageSizeChange(size: number | string): void {
    this.pageSize = Number(size);
    this.page.set(1);
    this.reload();
  }

  onAction(action: GridAction, row: T, event: Event): void {
    event.preventDefault();
    event.stopPropagation();

    if (!this.actionsForField(action.fieldName, row).includes(action)) {
      return;
    }

    this.actionClick.emit({
      method: action.method,
      row,
    });
  }

  visibleActions(row: T): GridAction[] {
    return this.actionColumns().flatMap(column =>
      this.actionsForField(column.fieldName, row)
    );
  }

  // Resolve API metadata fields against actual JSON item properties.
  // Example: userId -> user_ID and firstName -> first_Name
  getValue(row: Record<string, unknown>, field: string): any {
    return field.split('.').reduce((value: any, segment) => {
      if (value == null || typeof value !== 'object') return undefined;

      if (Object.prototype.hasOwnProperty.call(value, segment)) {
        return value[segment];
      }

      const normalize = (text: string) => text.replace(/_/g, '').toLowerCase();

      const matchedKey = Object.keys(value).find((key) => normalize(key) === normalize(segment));

      return matchedKey ? value[matchedKey] : undefined;
    }, row);
  }

  isEmpty(value: unknown): boolean {
    return value === null || value === undefined || value === '';
  }

  displayValue(row: Record<string, unknown>, column: GridColumn): string {
    const value = this.getValue(row, column.field);

    if (this.isEmpty(value)) return '-';

    switch (column.type) {
      case 'date': {
        const date = new Date(value);

        return Number.isNaN(date.getTime())
          ? String(value)
          : formatDate(date, column.dateFormat || 'MM-dd-yyyy hh:mm a', 'en-US');
      }

      case 'boolean':
        return value === true || value === 1 || value === '1'
          ? 'Yes'
          : value === false || value === 0 || value === '0'
            ? 'No'
            : String(value);

      case 'number': {
        if (column.field.replace(/_/g, '').toLowerCase() === 'userid') {
          return String(value);
        }

        if (column.field.toLowerCase() === 'active') {
          if (value === 1 || value === '1') return 'Yes';
          if (value === 0 || value === '0') return 'No';
          if (value !== 1 || value !== '1') return 'No';
        }

        return typeof value === 'number' ? value.toLocaleString('en-IN') : String(value);
      }

      default:
        if (column.field.toLowerCase() === 'active') {
          if (value === 1 || value === '1') return 'Yes';
          if (value === 0 || value === '0') return 'No';
          if (value !== 1 || value !== '1') return 'No';
        }
        return String(value);
    }
  }

  // Display optional report totals using existing column formatting.
  displayTotalValue(row: Record<string, unknown>, column: GridColumn): string {
    const value = this.getValue(row, column.field);

    if (this.isEmpty(value)) {
      return '';
    }

    return this.displayValue(row, column);
  }

  readonly mainFilters = computed(() =>
    this.visibleFilters().filter((f) => f.inputType.toLowerCase() !== 'checkbox'),
  );

  readonly checkboxFilters = computed(() =>
    this.visibleFilters().filter((f) => f.inputType.toLowerCase() === 'checkbox'),
  );

  getBadgeSeverity(
    row: T,
    column: GridColumn,
  ): 'success' | 'danger' | 'info' | 'warn' | 'secondary' {
    const value = this.getValue(row, column.field);

    if (typeof value === 'boolean') {
      return value ? 'success' : 'secondary';
    }

    const mapped = column.badgeMap?.[String(value)]?.toLowerCase();

    if (mapped?.includes('success') || mapped?.includes('green')) return 'success';
    if (mapped?.includes('danger') || mapped?.includes('red')) return 'danger';
    if (mapped?.includes('warn') || mapped?.includes('yellow')) return 'warn';
    if (mapped?.includes('info') || mapped?.includes('blue')) return 'info';

    return 'secondary';
  }

  trackRow(row: T, index: number): string | number {
    return row['user_ID'] ?? row['id'] ?? index;
  }

  private buildParams(): HttpParams {
    let params = new HttpParams();

    // Additional and existing extra parameters
    const baseParams = {
      ...this.additionalParams(),
      ...this.extraParams,
    };

    for (const [key, value] of Object.entries(baseParams)) {
      if (value !== null && value !== undefined && value !== '') {
        params = params.set(key, String(value));
      }
    }

    // Pagination
    params = params.set('page', this.page()).set('pageSize', this.pageSize);

    // Global Search
    if (this.appliedSearch()) {
      params = params.set('search', this.appliedSearch());
    }
    if (this.sendIsSearch) {
      params = params.set('isSearch', this.searchApplied());
    }

    // Sorting
    if (this.sortBy()) {
      params = params.set('sortBy', this.sortBy()).set('sortDirection', this.sortDirection());
    }

    // Dynamic Filters
    const values = this.appliedFilterValues();

    for (const f of this.filters()) {
      if (f.inputType?.toLowerCase() === 'hidden') {
        continue;
      }

      if (!(f.field in values)) {
        continue;
      }

      const serialized = this.serializeFilter(f, values[f.field]);

      params = serialized !== null ? params.set(f.field, serialized) : params.delete(f.field);
    }

    return params;
  }

  // Export only the current page returned by the API
  async exportExcel(): Promise<void> {
    if (!this.rows().length || !this.columns().length) return;

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Data');
    const columns = this.columns();

    // Excel columns
    worksheet.columns = columns.map((column) => ({
      header: column.header,
      key: column.field,
      width: 22,
    }));

    // CONNECT dark purple header
    const headerRow = worksheet.getRow(1);
    headerRow.height = 20;

    headerRow.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF54258B' },
      };

      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: true,
        color: { argb: 'FFFFFFFF' },
      };

      cell.alignment = {
        vertical: 'middle',
        horizontal: 'center',
      };
    });

    // Export rows with correct Excel data types
    for (const row of this.rows()) {
      const excelRow = worksheet.addRow([]);

      columns.forEach((column, index) => {
        const cell = excelRow.getCell(index + 1);
        const value = this.getValue(row, column.field);
        const fieldName = column.field.toLowerCase();

        // Phone - remove formatting and preserve leading zeros
        if (fieldName === 'phone' || fieldName === 'phonenumber') {
          cell.value = value == null || value === '' ? null : String(value).replace(/\D/g, '');

          cell.numFmt = '@';
        }

        // Empty values
        else if (value === null || value === undefined || value === '') {
          cell.value = null;
        }

        // Number columns
        else if (column.type === 'number') {
          const numberValue =
            typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());

          if (Number.isFinite(numberValue)) {
            cell.value = numberValue;

            // Integer: 201, Decimal: 1250.50
            cell.numFmt = Number.isInteger(numberValue) ? '0' : '#,##0.00';
          } else {
            cell.value = String(value);
          }
        }

        // Date columns
        else if (column.type === 'date') {
          const dateValue = this.toExcelDate(value);

          if (dateValue) {
            cell.value = dateValue;
            cell.numFmt = 'dd/mm/yyyy';
          } else {
            cell.value = String(value);
          }
        }

        // Other columns
        else {
          cell.value =
            value instanceof Date
              ? value.toISOString()
              : typeof value === 'object'
                ? JSON.stringify(value)
                : (value as string | number | boolean);
        }

        cell.alignment = {
          vertical: 'middle',
          horizontal: column.type === 'number' ? 'right' : 'left',
        };
      });
    }

    // Freeze the header row (no filters)
    worksheet.views = [{ state: 'frozen', ySplit: 1 }];

    // Generate Excel file
    const buffer = await workbook.xlsx.writeBuffer();

    const blob = new Blob([new Uint8Array(buffer)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = this.exportFileName;
    anchor.click();

    URL.revokeObjectURL(url);
  }

  // Convert API dates into Excel date values
  private toExcelDate(value: unknown): Date | null {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : value;
    }

    if (typeof value !== 'string') return null;

    const text = value.trim();

    // ISO date: yyyy-MM-dd or yyyy-MM-ddTHH:mm:ss
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/.exec(text);

    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);

      const date = new Date(year, month - 1, day);

      if (date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day) {
        return date;
      }

      return null;
    }

    const timestamp = Date.parse(text);

    return Number.isNaN(timestamp) ? null : new Date(timestamp);
  }

  // ---------- Filters ----------

  private initializeLocalFilters(): void {
    if (this.gridFilters === null) return;
    const filters = [...this.gridFilters];
    this.filters.set(filters);
    this.initFilters(filters, false);
  }

  private resetFilterState(): void {
    this.searchApplied.set(false);
    for (const [name, version] of this.dropdownRequestVersions) {
      this.dropdownRequestVersions.set(name, version + 1);
    }
    this.filters.set([]);
    this.filterValues.set({});
    this.dropdownOptions.set({});
    this.appliedFilterValues.set({});
    this.filterErrors.set({});
    this.search.set('');
    this.appliedSearch.set('');
    this.loadedDropdowns.clear();
    Object.keys(this.filterDefaults).forEach((k) => delete this.filterDefaults[k]);
  }

  readonly showGlobalSearch = computed(
    () => !this.visibleFilters().some((f) => f.field.toLowerCase() === 'search'),
  );

  private validateFilters(): boolean {
    const values = {
      ...this.additionalParams(),
      ...this.extraParams,
      ...this.filterValues(),
    };

    const errors: Record<string, string> = {};

    for (const filter of this.filters()) {
      const value = values[filter.field];

      const isEmpty =
        value === null || value === undefined || (typeof value === 'string' && !value.trim());

      // Required field validation
      if (filter.isRequired && isEmpty) {
        errors[filter.field] = `${filter.label} is required.`;

        continue;
      }

      // Optional empty fields are valid
      if (isEmpty) continue;

      // Number validation
      if (filter.inputType.toLowerCase() === 'number' && !Number.isFinite(Number(value))) {
        errors[filter.field] = `${filter.label} must be a valid number.`;
      }

      // Date validation
      if (
        filter.inputType.toLowerCase() === 'date' &&
        (!(value instanceof Date) || Number.isNaN(value.getTime()))
      ) {
        errors[filter.field] = `${filter.label} must be a valid date.`;
      }
    }
    this.filterErrors.set(errors);
    return Object.keys(errors).length === 0;
  }

  isFilterDisabled(filter: GridFilter): boolean {
    const parentFields = Object.entries(this.filterDependencies)
      .filter(([, fields]) => fields.includes(filter.field))
      .map(([parent]) => parent);

    const values = this.filterValues();

    return parentFields.some((parent) => this.isEmpty(values[parent]));
  }

  // Runs on every response, but only seeds values the first time a field is seen.
  // Later responses echo the applied values, so they must not overwrite user input.
  // Seeds each filter once from DefaultValue. If a seeded value would change
  // the request that was already sent, reload once so the data matches the UI.
  private initFilters(filters: GridFilter[], reloadIfNeeded = true): void {
    const appliedValues = {
      ...this.appliedFilterValues(),
    };

    const values = { ...this.filterValues() };

    const initialParams = {
      ...this.additionalParams(),
      ...this.extraParams,
    };

    let seeded = false;
    let needsReload = false;

    for (const f of filters) {
      if (!(f.field in values)) {
        const initialValue = Object.prototype.hasOwnProperty.call(initialParams, f.field)
          ? initialParams[f.field]
          : f.defaultValue;

        const parsed = this.parseDefault(f, initialValue);

        values[f.field] = parsed;
        this.filterDefaults[f.field] = parsed;
        appliedValues[f.field] = parsed;

        seeded = true;

        if (f.inputType?.toLowerCase() !== 'hidden') {
          const wouldSend = this.serializeFilter(f, parsed);

          const alreadySent = initialParams[f.field];

          const sent =
            alreadySent === null || alreadySent === undefined || alreadySent === ''
              ? null
              : String(alreadySent);

          if (wouldSend !== sent) {
            needsReload = true;
          }
        }
      }
    }

    if (seeded) {
      this.filterValues.set(values);
      this.appliedFilterValues.set(appliedValues);
    }

    for (const f of filters) {
      this.loadDropdown(f);
    }

    if (needsReload && reloadIfNeeded) {
      queueMicrotask(() => this.reload());
    }
  }

  private loadDropdown(f: GridFilter, forceReload = false): void {
    const name = f.dropdownFunction;

    if (f.inputType?.toLowerCase() !== 'dropdown' || !name) {
      return;
    }

    if (!forceReload && this.loadedDropdowns.has(name)) {
      return;
    }

    const resolver = this.dropdownResolvers[name];

    if (!resolver) {
      console.warn(`No dropdown resolver provided for "${name}".`);
      return;
    }

    this.loadedDropdowns.add(name);

    const version = (this.dropdownRequestVersions.get(name) ?? 0) + 1;

    this.dropdownRequestVersions.set(name, version);

    const context = {
      ...this.additionalParams(),
      ...this.extraParams,
      ...this.filterValues(),
    };

    const result = resolver(context);

    const source$: Observable<DropdownOption[]> = Array.isArray(result)
      ? of(result)
      : rxFrom(result);

    source$
      .pipe(
        catchError(() => {
          if (this.dropdownRequestVersions.get(name) === version) {
            this.loadedDropdowns.delete(name);
          }

          return of([] as DropdownOption[]);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((options) => {
        if (this.dropdownRequestVersions.get(name) !== version) {
          return;
        }

        this.dropdownOptions.update((current) => ({
          ...current,
          [name]: options ?? [],
        }));
      });
  }

  onFilterChange(filter: GridFilter, value: unknown): void {
    const currentValue = this.filterValues()[filter.field];

    if (currentValue === value) {
      return;
    }

    const dependentFields = this.filterDependencies[filter.field] ?? [];

    this.filterValues.update((values) => {
      const updated = {
        ...values,
        [filter.field]: value,
      };

      for (const field of dependentFields) {
        updated[field] = null;
      }

      return updated;
    });

    // Reload dependent dropdowns
    for (const field of dependentFields) {
      const dependentFilter = this.filters().find((f) => f.field === field);

      if (dependentFilter?.dropdownFunction) {
        const name = dependentFilter.dropdownFunction;

        this.dropdownOptions.update((options) => ({
          ...options,
          [name]: [],
        }));

        this.loadDropdown(dependentFilter, true);
      }
    }
    // Apply checkbox-only filters immediately, including during an in-flight request.
    if (filter.inputType.toLowerCase() === 'checkbox' && !this.isManualSearch()) {
      this.applyFilters(true);
    }
  }

  applyFilters(allowWhileLoading = false): void {
    if (this.loading() && !allowWhileLoading) return;

    if (!this.validateFilters()) {
      return;
    }

    this.searchApplied.set(this.isManualSearch());
    this.appliedFilterValues.set({
      ...this.filterValues(),
    });

    this.appliedSearch.set(this.search().trim());
    this.page.set(1);
    this.reload();
  }

  resetFilters(): void {
    if (this.loading()) return;

    const defaults = {
      ...this.filterDefaults,
    };

    this.filterValues.set(defaults);
    this.search.set('');
    this.filterErrors.set({});

    const dependentFields = new Set(Object.values(this.filterDependencies).flat());

    for (const field of dependentFields) {
      const filter = this.filters().find((f) => f.field === field);

      if (filter?.dropdownFunction) {
        this.dropdownOptions.update((options) => ({
          ...options,
          [filter.dropdownFunction!]: [],
        }));

        this.loadDropdown(filter, true);
      }
    }

    this.appliedFilterValues.set({ ...defaults });
    this.appliedSearch.set('');
    this.searchApplied.set(false);
    this.page.set(1);
    this.reload();
  }

  datePickerView(f: GridFilter): 'date' | 'month' | 'year' {
    switch (f.format) {
      case 'MM':
        return 'month';

      case 'YYYY':
      case 'yyyy':
        return 'year';

      default:
        return 'date';
    }
  }

  datePickerFormat(f: GridFilter): string {
    switch (f.format) {
      case 'MM':
        return 'mm';

      case 'YYYY':
      case 'yyyy':
        return 'yy';

      default:
        return 'mm-dd-yy';
    }
  }

  private parseDefault(f: GridFilter, value: unknown = f.defaultValue): unknown {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    switch (f.inputType?.toLowerCase()) {
      case 'checkbox':
        return (
          value === true ||
          value === 1 ||
          String(value).toLowerCase() === 'true' ||
          String(value) === '1'
        );

      case 'number': {
        const numberValue = Number(value);
        return Number.isFinite(numberValue) ? numberValue : null;
      }

      case 'date': {
        if (value instanceof Date) {
          return Number.isNaN(value.getTime()) ? null : value;
        }

        const text = String(value);

        if (f.format === 'MM') {
          const month = Number(text);

          return Number.isInteger(month) && month >= 1 && month <= 12
            ? new Date(2000, month - 1, 1)
            : null;
        }

        if (f.format?.toUpperCase() === 'YYYY') {
          const year = Number(text);

          return Number.isInteger(year) && year >= 1000 && year <= 9999
            ? new Date(year, 0, 1)
            : null;
        }

        // Full date: yyyy-MM-dd
        return this.toExcelDate(text);
      }

      default:
        return value;
    }
  }

  private serializeFilter(f: GridFilter, value: unknown): string | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    switch (f.inputType?.toLowerCase()) {
      case 'checkbox':
        return value === true ? 'true' : null;

      case 'date': {
        if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
          return null;
        }

        if (f.format === 'MM') {
          return String(value.getMonth() + 1);
        }

        if (f.format?.toUpperCase() === 'YYYY') {
          return String(value.getFullYear());
        }

        return formatDate(value, 'yyyy-MM-dd', 'en-US');
      }

      default:
        return String(value).trim() || null;
    }
  }

  isActive(value: unknown): boolean {
    return (
      value === true ||
      value === 1 ||
      value === '1' ||
      (typeof value === 'string' && value.toLowerCase() === 'true')
    );
  }

  //END
  public refresh(): void {
    this.reload();
  }

  // Group clickable actions by fieldName, preserving API order.
  readonly actionColumns = computed(() => {
    const seen = new Set<string>();

    return this.permittedActions().filter((action) => {
      const fieldName = action.fieldName;
      if (!fieldName?.trim() || seen.has(fieldName)) return false;

      // Legacy role restrictions determine column visibility, not row flags.
      const hasAllowedAction = this.groupActionsForField(fieldName).some((group) =>
        group.every((item) => this.isLegacyRoleAllowed(item)),
      );
      if (!hasAllowedAction) return false;

      seen.add(fieldName);
      return true;
    });
  });

  private groupActionsForField(fieldName: string): GridAction[][] {

    const groups = new Map<string, GridAction[]>();
    const useAngularPermissions = this.allowedActionMethods() !== null;
    for (const action of this.permittedActions()) {
      if (action.fieldName !== fieldName) continue;

      const key = useAngularPermissions
        ? `${action.fieldName}_${action.method}`
        : `${action.fieldName}_${action.label}`;

      const group = groups.get(key) ?? [];
      group.push(action);
      groups.set(key, group);
    }

    return Array.from(groups.values());
  }

  actionsForField(fieldName: string, row: T): GridAction[] {
    return this.groupActionsForField(fieldName)
      .filter((group) => group.every((action) => this.isActionVisible(action, row)))
      .map((group) => group[0]);
  }

  // Retain existing AllowedRole metadata for legacy grid consumers.
  private isLegacyRoleAllowed(action: GridAction): boolean {
    if (action.hideWhen?.field !== 'AllowedRole') return true;

    const userRole = localStorage.getItem('connect_user_role');
    return userRole !== null && String(action.hideWhen.equals)
      .split(',')
      .map((role) => role.trim())
      .includes(userRole);
  }

  private isActionVisible(action: GridAction, row: T): boolean {
    if (!action.hideWhen) return true;

    const { field, equals } = action.hideWhen;
    if (field === 'AllowedRole') return this.isLegacyRoleAllowed(action);

    const fieldValue = this.getValue(row, field);

    // Opt-in grids use explicit boolean permissions; missing flags fail closed.
    if (this.allowedActionMethods() !== null && typeof equals === 'boolean') {
      return typeof fieldValue === 'boolean' && fieldValue !== equals;
    }

    // Preserve existing comparisons for legacy grids.
    return String(fieldValue) !== String(equals);
  }

  // Distinguish clickable actions from presentation metadata.
  isClickableAction(action: GridAction): boolean {
    return ['button', 'link'].includes(action.type?.toLowerCase());
  }

  isPresentationAction(action: GridAction): boolean {
    return ['badge', 'format'].includes(action.type?.toLowerCase());
  }

  // Get presentation metadata for a particular field.
  presentationAction(fieldName: string, type?: string): GridAction | undefined {
    return this.actions().find(
      (action) =>
        action.fieldName?.toLowerCase() === fieldName.toLowerCase() &&
        (!type || action.type?.toLowerCase() === type.toLowerCase()),
    );
  }

  // Format date using API-provided dateFormat.
  formatActionDate(row: T, fieldName: string): string {
    const action = this.presentationAction(fieldName, 'format');
    const value = this.getValue(row, fieldName);

    if (this.isEmpty(value)) return '-';

    const date = value instanceof Date ? value : new Date(value);

    if (Number.isNaN(date.getTime())) return String(value);

    return formatDate(date, action?.dateFormat || 'medium', 'en-US');
  }

  // Resolves the configured action column header independently
  // of the user's permitted action buttons.
  actionColumnHeader(fieldName: string): string {
    const actions = this.actions().filter(
      action =>
        action.fieldName === fieldName &&
        this.isClickableAction(action)
    );

    const configuredHeader = actions.find(
      action => !!action.header?.trim()
    )?.header?.trim();

    if (configuredHeader) {
      return configuredHeader;
    }

    // Default heading for common action columns.
    if (fieldName.toLowerCase() === 'actions') {
      return 'Actions';
    }

    // Preserve existing API-driven column headings.
    return actions[0]?.label || fieldName;
  }

  // Get dynamic column width.
  actionColumnWidth(fieldName: string): string | null {
    return this.permittedActions().find(
      action =>
        action.fieldName === fieldName &&
        !!action.width
    )?.width ?? null;
  }

  // Check whether a field has presentation metadata.
  hasPresentationAction(fieldName: string, type: string): boolean {
    return !!this.presentationAction(fieldName, type);
  }

  // Get CSS style supplied by API and resolve conditional expressions.
  actionCssStyle(fieldName: string, type: string, row?: T): string {
    const actions = this.actions().filter(
      (action) =>
        action.fieldName === fieldName && action.type?.toLowerCase() === type.toLowerCase(),
    );

    if (!actions.length) return '';

    // Find the action matching the current row.
    const matchingAction = actions.find((action) => {
      if (!action.hideWhen?.field || !row) {
        return true;
      }

      const rowValue = this.getValue(row, action.hideWhen.field);

      return String(rowValue) !== String(action.hideWhen.equals);
    });

    if (!matchingAction?.cssClass) return '';

    const cssClass = matchingAction.cssClass;

    // Support existing backend conditional CSS expressions.
    const match = cssClass.match(/^value\s*==\s*(\d+)\s*\?\s*"([^"]*)"\s*:\s*"([^"]*)"$/);

    if (match && row) {
      const [, expectedValue, trueStyle, falseStyle] = match;

      const value = this.getValue(row, fieldName);

      return String(value) === expectedValue ? trueStyle : falseStyle;
    }

    return cssClass;
  }
}
