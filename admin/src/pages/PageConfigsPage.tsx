import { Alert, App, Badge, Button, Card, Empty, Input, Popconfirm, Select, Space, Tag, Typography } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../api/client';
import type { PageConfigEntry, PageConfigPage } from '../api/types';
import './PageConfigsPage.css';

type PageConfigResponse = { pages: PageConfigPage[] };
type ConfigRow = { key: string; entry: PageConfigEntry };

const PAGE_PREVIEW: Record<string, string> = {
  resources: '/resources',
  bundles: '/bundles',
  vip: '/vip',
  dashboard: '/dashboard',
  articles: '/articles',
  'article-detail': '/articles',
  qa: '/qa',
  search: '/search',
  login: '/login',
  'order-detail': '/dashboard',
  'resource-detail': '/resources',
  'bundle-detail': '/bundles',
  'star-recharge': '/recharge',
  topics: '/topics',
  'topic-detail': '/topics',
  delivery: '/resources',
};

const GROUP_RULES: Array<{ label: string; pattern: RegExp }> = [
  { label: '页面主视觉', pattern: /^hero/i },
  { label: '交付凭证文案', pattern: /^notice/i },
  { label: '区块标题', pattern: /^section/i },
  { label: '空状态与提示', pattern: /^(empty|noResult|noContent|pending)/i },
  { label: '表单与按钮', pattern: /^(form|content|resource|submit|cta|badge|tab|membership|recharge|star|interaction|tag|label)/i },
  { label: '导航与返回', pattern: /^(back|return|view)/i },
  { label: '状态与错误', pattern: /^(status|type|error|success|payment)/i },
];

function groupFor(key: string) {
  return GROUP_RULES.find((rule) => rule.pattern.test(key))?.label ?? '其他文案';
}

function isMultiline(key: string) {
  return /(description|content|hint|message|interaction)/i.test(key);
}

function placeholdersOf(value?: string) {
  return [...new Set((value ?? '').match(/\{[A-Za-z0-9_]+\}/g) ?? [])];
}

export function PageConfigsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [selectedPageId, setSelectedPageId] = useState<string>();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: ['admin-page-configs'],
    queryFn: () => apiRequest<PageConfigResponse>('/admin/page-configs/all'),
  });

  const pages = query.data?.pages ?? [];
  const selectedPage = pages.find((page) => page.pageId === selectedPageId) ?? pages[0];

  const baseline = useMemo(() => {
    if (!selectedPage) return {};
    return Object.fromEntries(Object.entries(selectedPage.configs).map(([key, entry]) => [key, entry.value ?? entry.defaultValue ?? '']));
  }, [selectedPage]);

  useEffect(() => {
    setDraft(baseline);
    setSearch('');
  }, [baseline]);

  const rows = useMemo<ConfigRow[]>(() => Object.entries(selectedPage?.configs ?? {}).map(([key, entry]) => ({ key, entry })), [selectedPage]);
  const visibleRows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return rows;
    return rows.filter((row) => `${row.key} ${row.entry.description ?? ''} ${draft[row.key] ?? ''}`.toLowerCase().includes(keyword));
  }, [rows, search, draft]);

  const groupedRows = useMemo(() => {
    const groups = new Map<string, ConfigRow[]>();
    visibleRows.forEach((row) => {
      const group = groupFor(row.key);
      groups.set(group, [...(groups.get(group) ?? []), row]);
    });
    return [...groups.entries()];
  }, [visibleRows]);

  const dirtyKeys = useMemo(
    () => Object.keys(draft).filter((key) => (draft[key] ?? '') !== (baseline[key] ?? '')),
    [draft, baseline],
  );

  const invalidKeys = useMemo(() => {
    const invalid = new Set<string>();
    rows.forEach(({ key, entry }) => {
      const value = draft[key] ?? '';
      if (!value.trim() && (entry.defaultValue ?? '').trim()) invalid.add(key);
      placeholdersOf(entry.defaultValue).forEach((placeholder) => {
        if (!value.includes(placeholder)) invalid.add(key);
      });
    });
    return invalid;
  }, [rows, draft]);

  const customizedCount = useMemo(
    () => Object.values(selectedPage?.configs ?? {}).filter((entry) => Boolean(entry.value?.trim())).length,
    [selectedPage],
  );

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-page-configs'] });
  const save = useMutation({
    mutationFn: async () => {
      if (!selectedPage) throw new Error('请选择页面');
      const updates = Object.fromEntries(dirtyKeys.map((key) => [key, draft[key] ?? '']));
      return apiRequest(`/admin/page-configs/${selectedPage.pageId}`, { method: 'PUT', body: JSON.stringify(updates) });
    },
    onSuccess: async () => {
      message.success('页面文案已保存');
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });
  const resetPage = useMutation({
    mutationFn: async () => apiRequest(`/admin/page-configs/${selectedPage?.pageId}/reset`, { method: 'POST' }),
    onSuccess: async () => {
      message.success('当前页面已恢复默认文案');
      await invalidate();
    },
    onError: (error: Error) => message.error(error.message),
  });

  function resetField(key: string) {
    setDraft((current) => ({ ...current, [key]: selectedPage?.configs[key]?.defaultValue ?? '' }));
  }

  function resetDraft() {
    setDraft(baseline);
  }

  function openPreview() {
    if (!selectedPage) return;
    const path = PAGE_PREVIEW[selectedPage.pageId] ?? '/';
    window.open(`${window.location.origin}${path}`, '_blank', 'noopener,noreferrer');
  }

  return (
    <section>
      <div className="admin-page-head">
        <div>
          <h1>页面文案</h1>
          <p>只维护会影响前台的页面文案；保存后刷新公开页面生效。</p>
        </div>
        <Space wrap>
          <Button disabled={!selectedPage} onClick={openPreview}>预览页面</Button>
          <Popconfirm title="确认将当前页面全部文案恢复为系统默认文案？" okText="确认恢复" cancelText="取消" onConfirm={() => resetPage.mutate()} disabled={!selectedPage || resetPage.isPending}>
            <Button disabled={!selectedPage || resetPage.isPending}>恢复默认</Button>
          </Popconfirm>
          <Button disabled={!selectedPage || dirtyKeys.length === 0 || invalidKeys.size > 0} onClick={resetDraft}>撤销修改</Button>
          <Badge count={dirtyKeys.length} size="small">
            <Button type="primary" loading={save.isPending} disabled={!selectedPage || dirtyKeys.length === 0 || invalidKeys.size > 0} onClick={() => save.mutate()}>
              保存文案
            </Button>
          </Badge>
        </Space>
      </div>

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="这里只保留真正会展示给用户的页面文案"
        description="加载提示、错误提示、价格格式等系统文案由平台统一维护，避免误改后造成页面显示异常。带 {xxx} 的字段必须保留占位符。"
      />

      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}

      <Card className="admin-table-card page-config-shell">
        <div className="page-config-toolbar">
          <Space wrap>
            <Select
              style={{ width: 240 }}
              value={selectedPage?.pageId}
              onChange={setSelectedPageId}
              placeholder="选择页面"
              options={pages.map((page) => ({ value: page.pageId, label: page.pageName }))}
            />
            <Input.Search allowClear placeholder="搜索配置项或文案" value={search} onChange={(event) => setSearch(event.target.value)} style={{ width: 260 }} />
          </Space>
          <Space wrap>
            <Tag>{rows.length} 项可配置</Tag>
            <Tag color={customizedCount > 0 ? 'blue' : 'default'}>{customizedCount} 项已自定义</Tag>
            {dirtyKeys.length > 0 ? <Tag color="gold">{dirtyKeys.length} 项待保存</Tag> : null}
          </Space>
        </div>

        {!query.isLoading && pages.length === 0 ? <Empty description="暂无可配置页面" /> : null}
        {selectedPage && groupedRows.length === 0 ? <Empty description="没有匹配的配置项" /> : null}

        <div className="page-config-groups">
          {groupedRows.map(([group, groupRows]) => (
            <Card key={group} size="small" title={group} className="page-config-group">
              {groupRows.map(({ key, entry }) => {
                const defaultValue = entry.defaultValue ?? '';
                const value = draft[key] ?? '';
                const invalid = invalidKeys.has(key);
                const placeholders = placeholdersOf(defaultValue);
                return (
                  <div className="page-config-row" key={key}>
                    <div className="page-config-row__meta">
                      <div className="page-config-row__title">
                        <Typography.Text strong>{entry.description || key}</Typography.Text>
                        {entry.value?.trim() ? <Tag color="blue">已自定义</Tag> : null}
                      </div>
                      <Typography.Text code className="page-config-row__key">{key}</Typography.Text>
                      <Typography.Text type="secondary" className="page-config-row__default">
                        默认：{defaultValue || '空'}
                      </Typography.Text>
                      {entry.updatedAt ? <Typography.Text type="secondary" className="page-config-row__updated">更新于 {new Date(entry.updatedAt).toLocaleString('zh-CN', { hour12: false })}</Typography.Text> : null}
                    </div>
                    <div className="page-config-row__editor">
                      {isMultiline(key)
                        ? <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} value={value} status={invalid ? 'error' : undefined} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />
                        : <Input value={value} status={invalid ? 'error' : undefined} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />}
                      {placeholders.length > 0 ? <div className="page-config-row__hint">必须保留占位符：{placeholders.map((item) => <Typography.Text code key={item}>{item}</Typography.Text>)}</div> : null}
                      {invalid ? <Typography.Text type="danger" className="page-config-row__hint">不能为空，且必须保留默认值中的占位符。</Typography.Text> : null}
                      <Button size="small" type="link" disabled={value === defaultValue} onClick={() => resetField(key)}>恢复此项默认</Button>
                    </div>
                  </div>
                );
              })}
            </Card>
          ))}
        </div>
      </Card>
    </section>
  );
}
