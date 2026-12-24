import { http } from '../../shared/api/http';

export interface PageConfigResponse {
  pageId: string;
  configs: Record<string, string>;
}

export interface AllPageConfigsResponse {
  pages: Array<{
    pageId: string;
    pageName: string;
    configs: Record<string, string>;
  }>;
}

export interface SupportedPagesResponse {
  pages: Array<{
    pageId: string;
    pageName: string;
  }>;
}

export interface UpdatePageConfigRequest {
  pageId: string;
  updates: Record<string, string>;
}

export interface UpdatePageConfigResponse {
  message: string;
}

export interface ResetPageConfigResponse {
  message: string;
}

/**
 * 获取页面配置（公开接口）
 */
export async function getPageConfig(pageId: string): Promise<PageConfigResponse> {
  return http.get<PageConfigResponse>(`/page-configs/${pageId}`).then((r) => r.data);
}

/**
 * 更新页面配置（管理员接口）
 */
export async function updatePageConfig(
  pageId: string,
  updates: Record<string, string>
): Promise<UpdatePageConfigResponse> {
  return http.put<UpdatePageConfigResponse>(
    `/admin/page-configs/${pageId}`,
    updates
  ).then((r) => r.data);
}

/**
 * 重置页面配置为默认值（管理员接口）
 */
export async function resetPageConfig(pageId: string): Promise<ResetPageConfigResponse> {
  return http.post<ResetPageConfigResponse>(
    `/admin/page-configs/${pageId}/reset`
  ).then((r) => r.data);
}

/**
 * 获取所有页面配置（管理员接口）
 */
export async function getAllPageConfigs(): Promise<AllPageConfigsResponse> {
  return http.get<AllPageConfigsResponse>('/admin/page-configs/all').then((r) => r.data);
}

/**
 * 获取所有支持的页面列表（公开接口）
 */
export async function getSupportedPages(): Promise<SupportedPagesResponse> {
  return http.get<SupportedPagesResponse>('/page-configs/pages').then((r) => r.data);
}
