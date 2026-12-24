import { Alert, App, Button, Card, Col, Form, Input, Row, Select, Space, Typography } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { apiRequest } from '../api/client';
import type { AdminSiteSettings } from '../api/types';

type SiteSettingsForm = Omit<AdminSiteSettings, 'id' | 'updatedAt' | 'featuredSectionOrder' | 'hiddenHomeSections'> & {
  featuredSectionOrder: string[];
  hiddenHomeSections: string[];
};

const sectionOptions = [
  { value: 'search', label: '搜索框' },
  { value: 'categories', label: '分类导航 / 热门标签' },
  { value: 'featuredResources', label: '编辑精选轮播' },
  { value: 'campaigns', label: '活动' },
  { value: 'feed', label: '全部货源列表' },
];
const sectionValues = new Set(sectionOptions.map((item) => item.value));
const orderSectionOptions = sectionOptions.filter((item) => ['featuredResources', 'campaigns', 'feed'].includes(item.value));
const orderSectionValues = new Set(orderSectionOptions.map((item) => item.value));

function splitSections(value: string | undefined, allowed: Set<string>): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => allowed.has(item));
}

function SectionOrderEditor({ value, onChange }: { value?: string[]; onChange?: (value: string[]) => void }) {
  const defaultOrder = orderSectionOptions.map((item) => item.value);
  const order = (value ?? []).filter((key) => orderSectionValues.has(key));
  const displayOrder = order.length ? order : defaultOrder;
  const labelMap = new Map(orderSectionOptions.map((item) => [item.value, item.label]));

  function move(index: number, direction: -1 | 1) {
    const next = [...displayOrder];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange?.(next);
  }

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {displayOrder.map((key, index) => (
        <div
          key={key}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            border: '1px solid #f0f0f0',
            borderRadius: 8,
            padding: '8px 12px',
          }}
        >
          <span>{index + 1}. {labelMap.get(key) ?? key}</span>
          <Space size={4}>
            <Button size="small" disabled={index === 0} onClick={() => move(index, -1)}>上移</Button>
            <Button size="small" disabled={index === displayOrder.length - 1} onClick={() => move(index, 1)}>下移</Button>
          </Space>
        </div>
      ))}
    </div>
  );
}

export function SiteSettingsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<SiteSettingsForm>();

  const query = useQuery({
    queryKey: ['admin-site-settings'],
    queryFn: () => apiRequest<AdminSiteSettings>('/admin/site-settings'),
  });

  useEffect(() => {
    if (!query.data) return;
    form.setFieldsValue({
      siteName: query.data.siteName,
      siteTitle: query.data.siteTitle,
      siteDescription: query.data.siteDescription,
      siteKeywords: query.data.siteKeywords,
      heroTitle: query.data.heroTitle,
      heroSubtitle: query.data.heroSubtitle,
      logoText: query.data.logoText,
      contactEmail: query.data.contactEmail,
      copyrightEmail: query.data.copyrightEmail,
      ogImageUrl: query.data.ogImageUrl,
      canonicalBaseUrl: query.data.canonicalBaseUrl,
      robots: query.data.robots,
      sitemapUrl: query.data.sitemapUrl,
      defaultThemeKey: query.data.defaultThemeKey,
      homeLayoutVariant: query.data.homeLayoutVariant,
      listingDensityMode: query.data.listingDensityMode,
      heroPresentationMode: query.data.heroPresentationMode,
      cardStyleMode: query.data.cardStyleMode,
      navStyleMode: query.data.navStyleMode,
      adminVisualDensity: query.data.adminVisualDensity,
      decorationLevel: query.data.decorationLevel,
      featuredSectionOrder: splitSections(query.data.featuredSectionOrder, orderSectionValues),
      hiddenHomeSections: splitSections(query.data.hiddenHomeSections, sectionValues),
    });
  }, [query.data, form]);

  const save = useMutation({
    mutationFn: async (values: SiteSettingsForm) => {
      if (!query.data) throw new Error('站点设置尚未加载');
      const payload = {
        ...(query.data ?? {}),
        ...values,
        featuredSectionOrder: (values.featuredSectionOrder ?? []).join(','),
        hiddenHomeSections: (values.hiddenHomeSections ?? []).join(','),
      };
      return apiRequest<AdminSiteSettings>('/admin/site-settings', { method: 'PUT', body: JSON.stringify(payload) });
    },
    onSuccess: async (data) => {
      message.success('站点设置已保存');
      queryClient.setQueryData(['admin-site-settings'], data);
      await queryClient.invalidateQueries({ queryKey: ['admin-site-settings'] });
    },
    onError: (error: Error) => message.error(error.message),
  });

  return (
    <section>
      <div className="admin-page-head">
        <div>
          <h1>站点设置</h1>
          <p>维护品牌信息、首页主视觉、SEO 与首页模块；保存后刷新公开站点生效。</p>
        </div>
        <Button type="primary" loading={save.isPending} disabled={!query.data} onClick={() => form.submit()}>保存设置</Button>
      </div>
      {query.error ? <Alert type="error" showIcon message={query.error.message} style={{ marginBottom: 16 }} /> : null}
      {query.data?.updatedAt ? <Typography.Paragraph type="secondary">上次更新：{new Date(query.data.updatedAt).toLocaleString('zh-CN', { hour12: false })}</Typography.Paragraph> : null}
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="修改后刷新公开站点生效"
        description="品牌与 SEO 影响站点标题、描述和分享信息；首页模块控制搜索、分类、轮播、活动与货源列表的展示顺序。"
      />
      <Form<SiteSettingsForm>
        form={form}
        layout="vertical"
        disabled={query.isLoading}
        onFinish={(values) => save.mutate(values)}
        initialValues={{ robots: 'index,follow', featuredSectionOrder: [], hiddenHomeSections: [] }}
      >
        <Card title="品牌与站点" className="admin-table-card" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col xs={24} md={8}><Form.Item name="siteName" label="站点名称" rules={[{ required: true, message: '请填写站点名称' }]}><Input placeholder="拾源" /></Form.Item></Col>
            <Col xs={24} md={8}><Form.Item name="siteTitle" label="站点标题" rules={[{ required: true, message: '请填写站点标题' }]}><Input /></Form.Item></Col>
            <Col xs={24} md={8}><Form.Item name="logoText" label="Logo 文案" rules={[{ required: true, message: '请填写 Logo 文案' }]}><Input /></Form.Item></Col>
          </Row>
          <Form.Item name="siteDescription" label="站点描述" rules={[{ required: true, message: '请填写站点描述' }]}><Input.TextArea rows={2} maxLength={300} showCount /></Form.Item>
          <Form.Item name="siteKeywords" label="站点关键词"><Input placeholder="多个关键词用英文逗号分隔" /></Form.Item>
          <Row gutter={16}>
            <Col xs={24} md={12}><Form.Item name="contactEmail" label="客服邮箱" rules={[{ type: 'email', message: '请输入有效邮箱' }]}><Input placeholder="support@example.com" /></Form.Item></Col>
            <Col xs={24} md={12}><Form.Item name="copyrightEmail" label="侵权投诉邮箱" rules={[{ type: 'email', message: '请输入有效邮箱' }]}><Input placeholder="copyright@example.com" /></Form.Item></Col>
          </Row>
        </Card>

        <Card title="首页主视觉" className="admin-table-card" style={{ marginBottom: 16 }}>
          <Row gutter={16}>
            <Col xs={24} md={12}><Form.Item name="heroTitle" label="Hero 主标题" rules={[{ required: true, message: '请填写 Hero 主标题' }]}><Input /></Form.Item></Col>
            <Col xs={24} md={12}><Form.Item name="heroSubtitle" label="Hero 副标题" rules={[{ required: true, message: '请填写 Hero 副标题' }]}><Input /></Form.Item></Col>
          </Row>
        </Card>

        <Card title="首页模块" className="admin-table-card" style={{ marginBottom: 16 }}>
          <Form.Item name="featuredSectionOrder" label="模块顺序" extra="用上移/下移调整顺序；仅精选轮播、活动、全部货源列表参与排序。搜索框和分类导航固定在首屏，只能通过「隐藏模块」关闭。活动模块在没有进行中的活动时不会显示。">
            <SectionOrderEditor />
          </Form.Item>
          <Form.Item name="hiddenHomeSections" label="隐藏模块" extra="被选中的模块不会在首页展示。">
            <Select mode="multiple" options={sectionOptions} placeholder="选择要隐藏的模块" />
          </Form.Item>
        </Card>

        <Card title="SEO 与分享" className="admin-table-card">
          <Row gutter={16}>
            <Col xs={24} md={12}><Form.Item name="canonicalBaseUrl" label="Canonical 基础地址"><Input placeholder="https://example.com" /></Form.Item></Col>
            <Col xs={24} md={12}><Form.Item name="sitemapUrl" label="Sitemap 地址"><Input placeholder="https://example.com/sitemap.xml" /></Form.Item></Col>
          </Row>
          <Row gutter={16}>
            <Col xs={24} md={8}><Form.Item name="ogImageUrl" label="OG 分享图 URL"><Input /></Form.Item></Col>
            <Col xs={24} md={16}><Form.Item name="robots" label="Robots"><Select options={[{ value: 'index,follow', label: 'index,follow（允许收录）' }, { value: 'noindex,nofollow', label: 'noindex,nofollow（禁止收录）' }]} /></Form.Item></Col>
          </Row>
          <Space>
            <Button type="primary" loading={save.isPending} disabled={!query.data} onClick={() => form.submit()}>保存设置</Button>
            <Button disabled={save.isPending || !query.data} onClick={() => form.resetFields()}>重置</Button>
          </Space>
        </Card>
      </Form>
    </section>
  );
}
