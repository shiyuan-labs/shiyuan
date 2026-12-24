import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getPageConfig,
  updatePageConfig,
  resetPageConfig,
  getAllPageConfigs,
  getSupportedPages,
  type PageConfigResponse,
  type UpdatePageConfigRequest,
  type UpdatePageConfigResponse,
  type ResetPageConfigResponse,
  type AllPageConfigsResponse,
  type SupportedPagesResponse,
} from './api';

/** 配置变更事件名，管理后台保存后触发，用户侧监听刷新 */
export const PAGE_CONFIG_CHANGED_EVENT = 'page-config-changed';

/**
 * 获取页面配置（30秒缓存 + 事件刷新）
 */
export function usePageConfig(pageId: string) {
  return useQuery<PageConfigResponse>({
    queryKey: ['pageConfig', pageId],
    queryFn: () => getPageConfig(pageId),
    staleTime: 30 * 1000, // 30 秒缓存
    gcTime: 10 * 60 * 1000,
  });
}

/**
 * 获取所有页面配置
 */
export function useAllPageConfigs() {
  return useQuery<AllPageConfigsResponse>({
    queryKey: ['pageConfig', 'all'],
    queryFn: getAllPageConfigs,
    staleTime: 30 * 1000,
    gcTime: 5 * 60 * 1000,
  });
}

/**
 * 获取所有支持的页面列表
 */
export function useSupportedPages() {
  return useQuery<SupportedPagesResponse>({
    queryKey: ['pageConfig', 'pages'],
    queryFn: getSupportedPages,
    staleTime: 30 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

/**
 * 更新页面配置
 */
export function useUpdatePageConfig() {
  const queryClient = useQueryClient();

  return useMutation<UpdatePageConfigResponse, Error, UpdatePageConfigRequest>({
    mutationFn: ({ pageId, updates }) => updatePageConfig(pageId, updates),
    onSuccess: (_, { pageId }) => {
      // 失效相关查询
      queryClient.invalidateQueries({ queryKey: ['pageConfig', pageId] });
      queryClient.invalidateQueries({ queryKey: ['pageConfig', 'all'] });
      // 广播配置变更事件，触发所有页面刷新
      window.dispatchEvent(new CustomEvent(PAGE_CONFIG_CHANGED_EVENT, { detail: { pageId } }));
    },
  });
}

/**
 * 重置页面配置为默认值
 */
export function useResetPageConfig() {
  const queryClient = useQueryClient();

  return useMutation<ResetPageConfigResponse, Error, string>({
    mutationFn: (pageId) => resetPageConfig(pageId),
    onSuccess: (data, pageId) => {
      queryClient.invalidateQueries({ queryKey: ['pageConfig', pageId] });
      queryClient.invalidateQueries({ queryKey: ['pageConfig', 'all'] });
      window.dispatchEvent(new CustomEvent(PAGE_CONFIG_CHANGED_EVENT, { detail: { pageId } }));
    },
  });
}

/**
 * 导出类型供其他模块使用
 */
export type { PageConfigResponse, AllPageConfigsResponse, SupportedPagesResponse, UpdatePageConfigRequest };
