import { Alert, App, Button, Card, Divider, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { apiRequest } from '../api/client';
import type { AdminNotice, PagedResult } from '../api/types';
import { ServerPager } from '../components/ServerPager';
import { LinkPicker } from '../components/LinkPicker';

type NoticeForm = {
  title: string; summary: string; content: string; linkUrl: string; badge: string;
  level: 'Info' | 'Warning' | 'Success'; targetScope: string; sortOrder: number;
  isPinned: boolean; isPopup: boolean; isActive: boolean;
  closeMode: string; confirmText: string; reopenPolicy: string; reopenDelaySeconds: number;
};
const emptyForm: NoticeForm = { title: '', summary: '', content: '', linkUrl: '', badge: '', level: 'Info', targetScope: 'All', sortOrder: 0, isPinned: false, isPopup: false, isActive: true, closeMode: 'dismissible', confirmText: '我知道了', reopenPolicy: 'navigation', reopenDelaySeconds: 1800 };

export function NoticesPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminNotice | null>(null);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [form] = Form.useForm<NoticeForm>();
  const isPopup = Form.useWatch('isPopup', form);
  const reopenPolicy = Form.useWatch('reopenPolicy', form);

  const query = useQuery({
    queryKey: ['admin-notices', page, pageSize, search, level],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set('search', search.trim());
      if (level) params.set('level', level);
      return apiRequest<PagedResult<AdminNotice>>(`/admin/notices?${params.toString()}`);
    },
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-notices'] });
  const save = useMutation({
    mutationFn: async (input: NoticeForm & { id?: number }) => apiRequest(input.id ? `/admin/notices/${input.id}` : '/admin/notices', { method: input.id ? 'PUT' : 'POST', body: JSON.stringify(input) }),
    onSuccess: async () => { message.success(editing ? '公告已更新' : '公告已创建'); close(); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => apiRequest(`/admin/notices/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { message.success('公告已删除'); await invalidate(); },
    onError: (error: Error) => message.error(error.message),
  });

  function close() { setEditing(null); setCreating(false); form.resetFields(); }
  function open(item?: AdminNotice) {
    if (item) { setEditing(item); setCreating(false); form.setFieldsValue({ title: item.title, summary: item.summary ?? '', content: item.content ?? '', linkUrl: item.linkUrl ?? '', badge: item.badge ?? '', level: item.level === 'Warning' ? 'Warning' : item.level === 'Success' ? 'Success' : 'Info', targetScope: item.targetScope ?? 'All', sortOrder: item.sortOrder ?? 0, isPinned: Boolean(item.isPinned), isPopup: Boolean(item.isPopup), isActive: item.isActive !== false, closeMode: item.closeMode ?? 'dismissible', confirmText: item.confirmText ?? '我知道了', reopenPolicy: item.reopenPolicy ?? 'navigation', reopenDelaySeconds: item.reopenDelaySeconds ?? 1800 }); }
    else { setEditing(null); setCreating(true); form.setFieldsValue(emptyForm); }
  }

  const columns: ColumnsType<AdminNotice> = [
    { title: 'ID', dataIndex: 'id', width: 70 },
    { title: '标题', dataIndex: 'title', render: (value: string) => <Typography.Text strong>{value}</Typography.Text> },
    { title: '摘要', dataIndex: 'summary', ellipsis: true },
    { title: '级别', dataIndex: 'level', width: 90, render: (value?: string) => <Tag color={value === 'Warning' ? 'orange' : value === 'Success' ? 'green' : 'blue'}>{value ?? 'Info'}</Tag> },
    { title: '范围', dataIndex: 'targetScope', width: 90 },
    { title: '弹窗', dataIndex: 'isPopup', width: 150, render: (value: boolean | undefined, item) => value ? <div><Tag color="purple">弹窗</Tag><div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{item.closeMode === 'confirm' ? '必须确认' : '可关闭'} · {item.reopenPolicy === 'delay' ? `延迟 ${item.reopenDelaySeconds ?? 1800}s` : item.reopenPolicy === 'session' ? '本会话一次' : item.reopenPolicy === 'never' ? '永不' : '切页/刷新后'}</Typography.Text></div></div> : '—' },
    { title: '状态', dataIndex: 'isActive', width: 90, render: (value?: boolean) => value === false ? <Tag color="red">停用</Tag> : <Tag color="green">启用</Tag> },
    { title: '操作', width: 150, render: (_, item) => <Space size={4}><Button size="small" onClick={() => open(item)}>编辑</Button><Popconfirm title="确认删除该公告？" onConfirm={() => remove.mutate(item.id)}><Button size="small" danger loading={remove.isPending}>删除</Button></Popconfirm></Space> },
  ];

  return (
    <section>
      <div className="admin-page-head"><div><h1>公告管理</h1><p>这里只管理运营公告；订单、退款、工单等系统消息由系统自动生成，用户在右上角通知中心查看。</p></div><Button type="primary" onClick={() => open()}>新建公告</Button></div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      <Card className="admin-table-card">
        <div className="admin-table-toolbar"><Space wrap><Input.Search allowClear placeholder="搜索标题或内容" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} style={{ width: 240 }} /><Select allowClear placeholder="全部级别" style={{ width: 130 }} value={level} onChange={(value) => { setLevel(value); setPage(1); }} options={[{ value: 'Info', label: 'Info' }, { value: 'Warning', label: 'Warning' }, { value: 'Success', label: 'Success' }]} /><Typography.Text type="secondary">共 {query.data?.total ?? 0} 条</Typography.Text></Space></div>
        <Table<AdminNotice> rowKey="id" loading={query.isLoading} columns={columns} dataSource={query.data?.items ?? []} pagination={false} scroll={{ x: 950 }} />
        <ServerPager page={page} pageSize={pageSize} total={query.data?.total ?? 0} onChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} />
      </Card>
      <Modal open={Boolean(editing) || creating} title={editing ? `编辑公告 #${editing.id}` : '新建公告'} okText={editing ? '保存' : '创建'} cancelText="取消" confirmLoading={save.isPending} onCancel={() => { if (!save.isPending) close(); }} onOk={() => form.submit()}>
        <Form<NoticeForm> form={form} layout="vertical" onFinish={(values) => save.mutate({ ...values, id: editing?.id })}>
          <Form.Item name="title" label="标题" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="summary" label="摘要"><Input /></Form.Item>
          <Form.Item name="content" label="正文" rules={[{ required: true }]}><Input.TextArea rows={5} /></Form.Item>
          <Space.Compact block><Form.Item name="linkUrl" label="跳转链接" style={{ flex: 2 }}><LinkPicker /></Form.Item><Form.Item name="badge" label="角标" style={{ flex: 1, marginLeft: 12 }}><Input /></Form.Item></Space.Compact>
          <Space.Compact block><Form.Item name="level" label="级别" style={{ flex: 1 }}><Select options={[{ value: 'Info', label: 'Info' }, { value: 'Warning', label: 'Warning' }, { value: 'Success', label: 'Success' }]} /></Form.Item><Form.Item name="targetScope" label="范围" style={{ flex: 1, marginLeft: 12 }} extra="定向单个用户的通知由系统事件生成。"><Select options={[{ value: 'All', label: '全部用户' }, { value: 'Admin', label: '管理员' }, { value: 'Vip', label: '会员' }]} /></Form.Item><Form.Item name="sortOrder" label="排序" style={{ flex: 1, marginLeft: 12 }}><InputNumber style={{ width: '100%' }} /></Form.Item></Space.Compact>
          <Space size={24}><Form.Item name="isPinned" label="置顶" valuePropName="checked"><Switch /></Form.Item><Form.Item name="isPopup" label="立即弹窗" valuePropName="checked" extra="无论用户当前在哪个画面，公告都会弹出；同时仍会出现在通知中心。"><Switch /></Form.Item><Form.Item name="isActive" label="启用" valuePropName="checked"><Switch /></Form.Item></Space>
          {isPopup ? (
            <>
              <Divider titlePlacement="left" plain>弹窗设置</Divider>
              <Form.Item name="closeMode" label="关闭方式" extra="必须确认时没有右上角关闭按钮，点击遮罩也不会关闭。">
                <Select options={[
                  { value: 'dismissible', label: '可点 X、遮罩或确认按钮关闭' },
                  { value: 'confirm', label: '必须点击确认按钮关闭' },
                ]} />
              </Form.Item>
              <Form.Item name="confirmText" label="确认按钮文案" extra="点击确认后会标记为已读，红点消失。">
                <Input maxLength={20} placeholder="我知道了" />
              </Form.Item>
              <Form.Item name="reopenPolicy" label="关闭后再次展示" extra="确认、点击查看详情或关闭后，仍会按此设置再次弹窗；只有“永不”会彻底停止。">
                <Select options={[
                  { value: 'navigation', label: '切换页面或刷新后再次展示' },
                  { value: 'refresh', label: '仅刷新页面后再次展示' },
                  { value: 'session', label: '本会话只展示一次' },
                  { value: 'delay', label: '延迟一段时间后再次展示' },
                  { value: 'never', label: '永不再次展示' },
                ]} />
              </Form.Item>
              {reopenPolicy === 'delay' ? (
                <Form.Item name="reopenDelaySeconds" label="再次展示延迟" extra="例如 1800 秒 = 30 分钟；从用户关闭时开始计时。">
                  <InputNumber min={1} max={2592000} addonAfter="秒" style={{ width: '100%' }} />
                </Form.Item>
              ) : null}
            </>
          ) : null}
        </Form>
      </Modal>
    </section>
  );
}
