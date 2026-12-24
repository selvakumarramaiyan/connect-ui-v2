import { HttpClient, HttpParams } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { environment } from "../../../environments/environment";
import { Observable } from "rxjs";
import { ApiResponse } from "../interface/soft-skills-archives.models";
import { CreateProductionAuditRequest, CreateProductionRequest, ProductionDetailsResponse, ProductionGridResponse, ProductionUsersResponse }
  from "../interface/production.models";

@Injectable({
  providedIn: 'root'
})

export class ProductionService {
  private readonly http = inject(HttpClient);
  readonly baseUrl = `${environment.apiBaseUrl}/api/Production`;
  readonly gridUrl = `${this.baseUrl}/grid`;

  getGrid(params: HttpParams): Observable<ApiResponse<ProductionGridResponse>> {
    return this.http.get<ApiResponse<ProductionGridResponse>>(this.gridUrl, { params });
  }

  createProduction(request: CreateProductionRequest): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(this.baseUrl, request);
  }

  createAudit(productionId: number, request: CreateProductionAuditRequest): Observable<ApiResponse<unknown>> {
    return this.http.post<ApiResponse<unknown>>(`${this.baseUrl}/${productionId}/audit`, request);
  }

  getProcessedByUsers(clientId: number): Observable<ApiResponse<ProductionUsersResponse>> {
    const params = new HttpParams()
      .set('clientId', clientId);

    return this.http.get<ApiResponse<ProductionUsersResponse>>(
      `${this.baseUrl}/processed-by-users`, { params }
    );
  }

  getQcProcessedByUsers(clientId: number): Observable<ApiResponse<ProductionUsersResponse>> {
    const params = new HttpParams()
      .set('clientId', clientId);

    return this.http.get<ApiResponse<ProductionUsersResponse>>(
      `${this.baseUrl}/qc-processed-by-users`, { params }
    );
  }

  getById(productionId: number): Observable<ApiResponse<ProductionDetailsResponse>> {
    return this.http.get<ApiResponse<ProductionDetailsResponse>>(
      `${this.baseUrl}/${productionId}`
    );
  }
}