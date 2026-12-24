import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../auth/models/api-response.model';
import { RoleTypeApiResponse, RoleTypeGridResponse, RoleTypeRequestDto, RoleTypeResponseDto } from '../interface/masters.models';

@Injectable({
    providedIn: 'root'
})

export class MastersService {

    private readonly http = inject(HttpClient);
    readonly baseUrl = `${environment.apiBaseUrl}/api/roles`;

    getGrid(params: HttpParams): Observable<ApiResponse<RoleTypeGridResponse>> {
        return this.http.get<ApiResponse<RoleTypeGridResponse>>(
        `${this.baseUrl}/grid`, { params }
        );
    }

    getRoleTypeById(roleId: number): Observable<RoleTypeApiResponse<RoleTypeResponseDto>> {
        return this.http.get<RoleTypeApiResponse<RoleTypeResponseDto>>(
            `${this.baseUrl}/${roleId}`
        );
    }

    saveRoleType(payload: RoleTypeRequestDto): Observable<RoleTypeApiResponse<unknown>> {
        return this.http.post<RoleTypeApiResponse<unknown>>(
            this.baseUrl,
            payload
        );
    }

    deleteRoleType(roleId: number): Observable<RoleTypeApiResponse<unknown>> {
        return this.http.delete<RoleTypeApiResponse<unknown>>(
            `${this.baseUrl}/${roleId}`
        );
    }
}