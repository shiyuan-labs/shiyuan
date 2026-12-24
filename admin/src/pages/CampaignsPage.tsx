import { Alert, App, Button, Card, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminCampaign, AdminResourceOption, AdminTopic, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';
import { LinkPicker } from '../components/LinkPicker';
import { MediaAssetPicker } from '../components/MediaAssetPicker';

type CampaignForm = {
  title: string; slug: string; summary: string; coverImage: string; badge: string;
  placement: string; landingPath: string; topicSlug: string; startsAt: string; endsAt: string;
  activityType: 'Standard' | 'GroupBuy'; targetResourceIds: number[]; groupSize: number; groupPrice: number; groupExpireHours: number; activityNote: string;
  sortOrder: number; isActive: boolean;
};
const emptyForm: CampaignForm = { title: '', slug: '', summary: '', coverImage: '', badge: '', placement: 'HomeHero', landingPath: '/', topicSlug: '', startsAt: new Date().toISOString().slice(0, 16), endsAt: '', activityType: 'Standard', targetResourceIds: [], groupSize: 3, groupPrice: 0, groupExpireHours: 24, activityNote: '', sortOrder: 0, isActive: true };

export function CampaignsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminCampaign | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<CampaignForm>();
  const activityType = Form.useWatch('activityType', form);

  const resourcesQuery = useQuery({ queryKey: ['admin-resources', 'campaign-options'], queryFn: () => apiRequest<AdminResourceOption[]>('/admin/resources/options') });
  const topicsQuery = useQuery({ queryKey: ['admin-topics', 'campaign-options'], queryFn: () => apiRequest<PagedResult<AdminTopic>>('/admin/topics?page=1&pageSize=100') });
  const query = useQuery({
    queryKey: ['admin-campaigns', page, pageSize, search],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      return apiRequest<PagedResult<AdminCampaign>>(`/admin/campaigns?${params.toString()}`);
    },
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-campaigns'] });
  const save = useMutation({
    mutationFn: async (input: CampaignForm & { id?: number }) => {
      const body = {
        ...input,
        startsAt: new Date(input.startsAt).toISOString(),
        endsAt: input.endsAt ? new Date(input.endsAt).toISOString() : null,
        topicSlug: input.topicSlug || null,
        targetResourceIds: input.activityType === 'GroupBuy' ? input.targetResourceIds : [],
        targetResourceId: input.activityType === 'GroupBuy' ? (input.targetResourceIds[0] ?? null) : null,
        groupSize: input.activityType === 'GroupBuy' ? input.groupSize : null,
        groupPrice: input.activityType === 'GroupBuy' ? input.groupPrice : null,
        groupExpireHours: input.activityType === 'GroupBuy' ? input.groupExpireHours : null,
        activityNote: input.activityNote || '',
      };
      return apiRequest(input.id ? `/admin/campaigns/${input.id}` : '/admin/campaigns', { method: input.id ? 'PUT' : 'POST', body: JSON.stringify(body) });
    },
    onSuccess: async () => { message.success(editing ? '活动已更新' : '活动已创建'); close(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/campaigns/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('活动已删除'); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });

  function close() { setEditing(null); setCreating(false); form.resetFields(); }
  function open(item?: AdminCampaign) {
    if (item) { setEditing(item); setCreating(false); form.setFieldsValue({ title: item.title, slug: item.slug, summary: item.summary ?? '', coverImage: item.coverImage ?? '', badge: item.badge ?? '', placement: item.placement, landingPath: item.landingPath ?? '/', topicSlug: item.topicSlug ?? '', startsAt: item.startsAt.slice(0, 16), endsAt: item.endsAt ? item.endsAt.slice(0, 16) : '', activityType: item.activityType === 'GroupBuy' ? 'GroupBuy' : 'Standard', targetResourceIds: item.targetResourceIds ?? (item.targetResourceId ? [item.targetResourceId] : []), groupSize: item.groupSize ?? 3, groupPrice: item.groupPrice ?? 0, groupExpireHours: item.groupExpireHours ?? 24, activityNote: item.activityNote ?? '', sortOrder: item.sortOrder, isActive: item.isActive !== false }); }
    else { setEditing(null); setCreating(true); form.setFieldsValue(emptyForm); }
  }

  const columns: ColumnsType<AdminCampaign> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '标题', dataIndex: 'title', render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: 'URL 标识', dataIndex: 'slug', width: 180, render: (value: string) => <Typography.Text code>{value}</Typography.Text> },
    { title: '类型', width: 160, render: (_, item) => item.activityType === 'GroupBuy' ? <Tag color="red">拼团 · {item.groupSize} 人 · {item.groupPrice ?? 0} 星币</Tag> : <Tag>标准活动</Tag> },
    { title: '目标资源', width: 220, render: (_, item) => {
      const ids = item.targetResourceIds ?? (item.targetResourceId ? [item.targetResourceId] : []);
      if (ids.length === 0) return '—';
      const names = ids.map((id) => (resourcesQuery.data ?? []).find((resource) => resource.id === id)?.title ?? `#${id}`);
      return names.length > 2 ? `${names.slice(0, 2).join('、')} 等 ${names.length} 个` : names.join('、');
    } },
    { title: '位置', dataIndex: 'placement', width: 120 },
    { title: '开始时间', dataIndex: 'startsAt', width: 170, render: (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false }) },
    { title: '结束时间', dataIndex: 'endsAt', width: 170, render: (value?: string | null) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '不限' },
    { title: '状态', dataIndex: 'isActive', width: 90, render: (value?: boolean) => value === false ? <Tag color="red">停用</Tag> : <Tag color="green">启用</Tag> },
    { title: '操作', width: 150, render: (_, item) => <Space size={4}><Button size="small" onClick={() => open(item)}>编辑</Button><Popconfirm title="确认删除该活动？" onConfirm={() => remove.mutate(item.id)}><Button size="small" danger loading={remove.isPending}>删除</Button></Popconfirm></Space> },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>活动管理</h1><p>维护活动落地页、排期与投放位置；拼团活动可多选资源，关联专题请直接选择已有专题。</p></div><Button type="primary" onClick={() => open()}>新建活动</Button></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索标题、URL 标识或位置" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 260 }} /><Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text></Space></div>
        <Table<AdminCampaign> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 1100 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal open={Boolean(editing) || creating} title={editing ? `编辑活动 #${editing.id}` : '新建活动'} width={680} okText={editing ? '保存' : '创建'} cancelText="取消" confirmLoading={save.isPending} onCancel={() => { if (!save.isPending) close(); }} onOk={() => form.submit()}>
        <Form<CampaignForm> form={form} layout="vertical" onFinish={(values) => save.mutate({ ...values, id: editing?.id })}>
          <Space.Compact block><Form.Item name="title" label="标题" rules={[{ required: true }]} style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="slug" label="URL 标识" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item></Space.Compact>
          <Form.Item name="summary" label="摘要"><Input /></Form.Item>
          <Form.Item name="coverImage" label="封面图"><MediaAssetPicker purpose="banner" placeholder="从素材库选择活动封面" /></Form.Item>
          <Space.Compact block>
            <Form.Item name="placement" label="投放位置" rules={[{ required: true }]} style={{ flex: 1 }}>
              <Select options={[
                { value: 'HomeHero', label: '首页 · 活动区' },
                { value: 'ResourceList', label: '资源列表页 · 顶部横幅' },
                { value: 'ArticleDetail', label: '文章详情页 · 底部推荐' },
              ]} />
            </Form.Item>
            <Form.Item name="landingPath" label="落地页" style={{ flex: 1, marginLeft: 12 }}><LinkPicker allowExternal={false} /></Form.Item>
            <Form.Item name="topicSlug" label="关联专题" style={{ flex: 1, marginLeft: 12 }}>
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                placeholder="选择已有专题"
                options={(topicsQuery.data?.items ?? []).map((topic) => ({ value: topic.slug, label: `${topic.title} (${topic.slug})` }))}
              />
            </Form.Item>
          </Space.Compact>
          <Space.Compact block><Form.Item name="startsAt" label="开始时间" rules={[{ required: true }]} style={{ flex: 1 }}><Input type="datetime-local" /></Form.Item><Form.Item name="endsAt" label="结束时间" style={{ flex: 1, marginLeft: 12 }}><Input type="datetime-local" /></Form.Item></Space.Compact>
          <Space.Compact block><Form.Item name="badge" label="角标" style={{ flex: 1 }}><Input /></Form.Item><Form.Item name="activityType" label="活动类型" style={{ flex: 1, marginLeft: 12 }}><Select options={[{ value: 'Standard', label: '标准活动' }, { value: 'GroupBuy', label: '拼团活动' }]} /></Form.Item><Form.Item name="sortOrder" label="排序" style={{ flex: 1, marginLeft: 12 }}><InputNumber style={{ width: '100%' }} /></Form.Item><Form.Item name="isActive" label="启用" valuePropName="checked" style={{ marginLeft: 12 }}><Switch /></Form.Item></Space.Compact>
          {activityType === 'GroupBuy' ? (
            <>
              <Form.Item name="targetResourceIds" label="拼团目标资源（可多选）" rules={[{ required: true, message: '请至少选择一个拼团资源' }]}>
                <Select
                  mode="multiple"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="选择可参与拼团的资源"
                  options={(resourcesQuery.data ?? []).map((resource) => ({ value: resource.id, label: `${resource.title} (#${resource.id})` }))}
                />
              </Form.Item>
              <Space.Compact block>
                <Form.Item name="groupSize" label="成团人数" rules={[{ required: true }]} style={{ flex: 1 }}><InputNumber min={2} max={100} style={{ width: '100%' }} /></Form.Item>
                <Form.Item name="groupPrice" label="拼团价（星币/人）" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}><InputNumber min={0.01} precision={2} style={{ width: '100%' }} /></Form.Item>
                <Form.Item name="groupExpireHours" label="拼团有效期（小时）" rules={[{ required: true }]} style={{ flex: 1, marginLeft: 12 }}><InputNumber min={1} max={720} style={{ width: '100%' }} /></Form.Item>
              </Space.Compact>
            </>
          ) : null}
          <Form.Item name="activityNote" label="活动说明"><Input.TextArea rows={2} placeholder="例如：3 人成团，拼团价 99 星币；人数不足自动退款" /></Form.Item>
        </Form>
      </Modal>
    </section>
  );
}
