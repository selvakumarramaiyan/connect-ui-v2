export interface ClientRecord {
  id?: number;
  clientId?: number;
  clientID?: number;
  clientName?: string | null;
  clientType?: string | null;
  effectiveDate?: string | null;
  createdBy?: string | null;
  createdDate?: string | null;
  active?: boolean | number | null;
  [key: string]: any;
}

export interface ClientProcess {
  id: number;
  processName: string;
  fte: number;
  effectiveDate: string;
  active: boolean;
}
export interface ClientSubprocess {
  id: number;
  processName: string;
  subprocessName: string;
  effectiveDate: string;
  active: boolean;
}
export interface ClientActivity {
  id: number;
  activityName: string;
  activityDate: string;
  status: string;
  remarks: string;
}
export interface ClientDocument {
  id: number;
  fileName: string;
  documentType: string;
  addedDate: string;
  size: number;
}
export interface ClientContact {
  ccid: number;
  clientId: number;
  contactName: string;
  designation: string | null;
  contactNumber: string | null;
  emailId: string | null;
  active?: number;
  createdDate?: string | null;
  createdByName?: string | null;
  code: string | null;
  extension: string | null;
}

// API Models
export interface ClientTypeMaster {
  miscellaneousId: number;
  masterCode: string;
  masterName: string;
  isActive: boolean;
}

export interface ClientTypeOption {
  label: string;
  value: string;
}

export interface ClientDetails {
  clientId: number;
  clientName: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  phoneNo: string | null;
  startDate: string | null;
  endDate: string | null;
  typeOfClient: string | null;
  status: number | boolean;
  active: number | boolean;
}

export interface ClientSaveResult {
  clientId: number;
  isCreated: boolean;
}

export interface ProcessRecord {
  compiledId: number;
  clientId: number;
  psid: number;
  process: string;
  active: number;
  effDate: string | null;
  termDate: string | null;
  fte: number | null;
}

export interface SubprocessRecord {
  compiledId: number;
  clientId: number;
  parentId: number;
  subProcess: string;
  active: number;
  effDate: string | null;
  termDate: string | null;
}

export interface ProcessOption {
  label: string;
  value: number;
}

export interface ProcessMaster {
  id: number;
  processName: string;
}

export interface SpliAgency {
  agencyId: number;
  agencyName: string;
}

export interface SaveSpliAgencyRequest {
  agencyId: number;
  agencyName: string;
}

export interface SpliAgencyGridRecord {
  agencyId?: number;
  agencyID?: number;
  AgencyID?: number;
  agencyName?: string;
  AgencyName?: string;
  [key: string]: unknown;
}

export interface AgencyApiResponse<T> {
  success: boolean;
  message: string;
  data: T | null;
  statusCode: number;
  errors?: string[];
}