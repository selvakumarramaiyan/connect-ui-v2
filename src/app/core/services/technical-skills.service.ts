import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
    CreateTechnicalCourseRequest, SaveTechnicalModuleRequest, SaveTechnicalProcessRequest,
    SaveTechnicalSubmoduleRequest, TechnicalApiResponse, TechnicalCourse, TechnicalModule,
    TechnicalPagedResponse, TechnicalProcess, TechnicalSettingMode, TechnicalSubmodule
} from '../interface/technical-skills.models';

@Injectable({ providedIn: 'root' })
export class TechnicalSkillsService {
    private readonly http = inject(HttpClient);
    private readonly apiUrl = `${environment.apiBaseUrl}/api/TechnicalSkills`;

    // -------------------- GLOBAL GRID ENDPOINT --------------------
    getGridEndpoint(mode: TechnicalSettingMode): string {
        const resource = mode === 'process' ? 'processes' : mode === 'module' ? 'modules' : mode === 'submodule' ? 'submodules' : 'courses';
        return `${this.apiUrl}/${resource}/grid`;
    }

    // -------------------- PROCESS --------------------
    getProcesses(): Observable<TechnicalApiResponse<TechnicalProcess[]>> {
        return this.http.get<TechnicalApiResponse<TechnicalProcess[]>>(`${this.apiUrl}/processes`);
    }

    getProcessById(vId: number): Observable<TechnicalApiResponse<TechnicalProcess>> {
        return this.http.get<TechnicalApiResponse<TechnicalProcess>>(`${this.apiUrl}/processes/${vId}`);
    }

    saveProcess(request: SaveTechnicalProcessRequest): Observable<TechnicalApiResponse<TechnicalProcess>> {
        return this.http.post<TechnicalApiResponse<TechnicalProcess>>(`${this.apiUrl}/processes`, request);
    }

    deleteProcess(vId: number): Observable<TechnicalApiResponse<boolean>> {
        return this.http.delete<TechnicalApiResponse<boolean>>(`${this.apiUrl}/processes/${vId}`);
    }

    // -------------------- MODULE --------------------
    getModules(processId?: number): Observable<TechnicalApiResponse<TechnicalModule[]>> {
        const params = processId && processId > 0 ? new HttpParams().set('processId', processId) : undefined;
        return this.http.get<TechnicalApiResponse<TechnicalModule[]>>(`${this.apiUrl}/modules`, { params });
    }

    getModuleById(vId: number): Observable<TechnicalApiResponse<TechnicalModule>> {
        return this.http.get<TechnicalApiResponse<TechnicalModule>>(`${this.apiUrl}/modules/${vId}`);
    }

    saveModule(request: SaveTechnicalModuleRequest): Observable<TechnicalApiResponse<TechnicalModule>> {
        return this.http.post<TechnicalApiResponse<TechnicalModule>>(`${this.apiUrl}/modules`, request);
    }

    deleteModule(vId: number): Observable<TechnicalApiResponse<boolean>> {
        return this.http.delete<TechnicalApiResponse<boolean>>(`${this.apiUrl}/modules/${vId}`);
    }

    // -------------------- SUBMODULE --------------------
    getSubmodulesForDropdown(processId: number, moduleVId: number): Observable<TechnicalApiResponse<TechnicalPagedResponse<TechnicalSubmodule>>> {
        const params = new HttpParams()
            .set('processId', processId)
            .set('moduleVId', moduleVId)
            .set('active', true)
            .set('page', 1)
            .set('pageSize', 200);
        return this.http.get<TechnicalApiResponse<TechnicalPagedResponse<TechnicalSubmodule>>>(`${this.apiUrl}/submodules/grid`, { params });
    }

    getSubmoduleById(vId: number): Observable<TechnicalApiResponse<TechnicalSubmodule>> {
        return this.http.get<TechnicalApiResponse<TechnicalSubmodule>>(`${this.apiUrl}/submodules/${vId}`);
    }

    saveSubmodule(request: SaveTechnicalSubmoduleRequest): Observable<TechnicalApiResponse<TechnicalSubmodule>> {
        return this.http.post<TechnicalApiResponse<TechnicalSubmodule>>(`${this.apiUrl}/submodules`, request);
    }

    deleteSubmodule(vId: number): Observable<TechnicalApiResponse<boolean>> {
        return this.http.delete<TechnicalApiResponse<boolean>>(`${this.apiUrl}/submodules/${vId}`);
    }

    // -------------------- COURSE --------------------
    getCourseById(vId: number): Observable<TechnicalApiResponse<TechnicalCourse>> {
        return this.http.get<TechnicalApiResponse<TechnicalCourse>>(`${this.apiUrl}/courses/${vId}`);
    }

    createCourse(request: CreateTechnicalCourseRequest): Observable<TechnicalApiResponse<TechnicalCourse>> {
        return this.http.post<TechnicalApiResponse<TechnicalCourse>>(`${this.apiUrl}/courses`, request);
    }

    deleteCourse(vId: number): Observable<TechnicalApiResponse<boolean>> {
        return this.http.delete<TechnicalApiResponse<boolean>>(`${this.apiUrl}/courses/${vId}`);
    }
}
