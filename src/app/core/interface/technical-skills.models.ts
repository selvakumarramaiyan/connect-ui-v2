// -------------------- API RESPONSE --------------------
export interface TechnicalApiResponse<T> {
    data: T;
    success: boolean;
    message: string;
    statusCode: number;
    errors?: string[];
}

// -------------------- ENTITY TYPES --------------------
export type TechnicalSettingMode = 'process' | 'module' | 'submodule' | 'course';

export interface TechnicalProcess {
    vId: number;
    training: string;
    active: number;
}

export interface TechnicalModule {
    vId: number;
    training: string;
    processTraining: number;
    processName: string | null;
    active: number;
}

export interface TechnicalSubmodule {
    vId: number;
    submoduleName: string;
    processId: number;
    processName: string | null;
    moduleVId: number;
    moduleName: string | null;
    moduleId: number;
    active: number;
}

export interface TechnicalCourse {
    vId: number;
    training: string;
    processId: number;
    processName: string | null;
    moduleVId: number | null;
    moduleName: string | null;
    submoduleVId: number | null;
    submoduleName: string | null;
    videoId: string;
    description?: string | null;
    orderId: number;
    active: number;
}

export type TechnicalSettingRow = TechnicalProcess | TechnicalModule | TechnicalSubmodule | TechnicalCourse;

// -------------------- SAVE REQUESTS --------------------
export interface SaveTechnicalProcessRequest {
    vId: number;
    training: string;
}

export interface SaveTechnicalModuleRequest {
    vId: number;
    training: string;
    processTraining: number;
}

export interface SaveTechnicalSubmoduleRequest {
    vId: number;
    training: string;
    processId: number;
    moduleVId: number;
}

export interface CreateTechnicalCourseRequest {
    training: string;
    processId: number;
    moduleVId?: number;
    submoduleVId?: number;
    videoId: string;
    description?: string;
    isFirstVideo: boolean;
}

// -------------------- GRID LOOKUP RESPONSE --------------------
export interface TechnicalPagedResponse<T> {
    items: T[];
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
}
