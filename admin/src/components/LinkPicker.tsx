import { LinkOutlined, SearchOutlined } from '@ant-design/icons';
import { Alert, Button, Empty, Input, List, Modal, Space, Spin, Tabs, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../api/client';
import type { PagedResult } from '../api/types';
import './LinkPicker.css';

type LinkPickerProps = {
  id?: string;
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  allowExternal?: boolean;
};

type PageTarget = {
  label: string;
  path: string;
  group: string;
  description?: string;
};

type ContentItem = {
  id: number;
  title: string;
  slug: string;
  isActive?: boolean;
  summary?: string;
  activityType?: string;
};

type LinkCandidate = {
  key: string;
  title: string;
  subtitle?: string;
  path: string;
};

const PAGE_TARGETS: PageTarget[] = [
  { group: '首页与发现', label: '首页', path: '/', description: '公开首页' },
  { group: '首页与发现', label: '货源列表', path: '/resources', description: '全部资源列表' },
  { group: '首页与发现', label: '搜索页', path: '/search', description: '关键词搜索' },
  { group: '首页与发现', label: '组合包列表', path: '/bundles', description: '资源组合包' },
  { group: '首页与发现', label: '教程列表', path: '/articles', description: '教程与文章' },
  { group: '首页与发现', label: '专题列表', path: '/topics', description: '运营专题' },
  { group: '会员与互动', label: '会员中心', path: '/vip', description: '会员套餐与权益' },
  { group: '会员与互动', label: '问答', path: '/qa', description: '用户问答' },
  { group: '会员与互动', label: '已购资源', path: '/library', description: '用户已购内容' },
  { group: '会员与互动', label: '收藏', path: '/favorites', description: '用户收藏' },
  { group: '账户与说明', label: '用户中心', path: '/dashboard', description: '登录后的账户概览' },
  { group: '账户与说明', label: '星币充值', path: '/recharge', description: '充值说明页' },
  { group: '账户与说明', label: '修改密码', path: '/account/change-password' },
  { group: '账户与说明', label: '注销账号', path: '/account/deactivate' },
  { group: '账户与说明', label: '关于我们', path: '/legal/about' },
  { group: '账户与说明', label: '用户协议', path: '/legal/terms' },
  { group: '账户与说明', label: '隐私政策', path: '/legal/privacy' },
];

const CONTENT_SOURCES = {
  resource: {
    endpoint: '/admin/resources',
    label: '货源',
    placeholder: '搜索资源标题或 Slug',
    map: (item: ContentItem): LinkCandidate => ({
      key: `resource-${item.id}`,
      title: item.title,
      subtitle: `资源 · ${item.isActive === false ? '已下架' : '在售'} · /${item.slug}`,
      path: `/resources/${encodeURIComponent(item.slug)}`,
    }),
  },
  article: {
    endpoint: '/admin/articles',
    label: '教程',
    placeholder: '搜索教程标题或 Slug',
    map: (item: ContentItem): LinkCandidate => ({
      key: `article-${item.id}`,
      title: item.title,
      subtitle: `教程 · /${item.slug}`,
      path: `/articles/${encodeURIComponent(item.slug)}`,
    }),
  },
  topic: {
    endpoint: '/admin/topics',
    label: '专题',
    placeholder: '搜索专题标题或 Slug',
    map: (item: ContentItem): LinkCandidate => ({
      key: `topic-${item.id}`,
      title: item.title,
      subtitle: `专题 · /${item.slug}`,
      path: `/topics/${encodeURIComponent(item.slug)}`,
    }),
  },
  bundle: {
    endpoint: '/admin/bundles',
    label: '组合包',
    placeholder: '搜索组合包标题或 Slug',
    map: (item: ContentItem): LinkCandidate => ({
      key: `bundle-${item.id}`,
      title: item.title,
      subtitle: `组合包 · /${item.slug}`,
      path: `/bundles/${encodeURIComponent(item.slug)}`,
    }),
  },
  activity: {
    endpoint: '/admin/campaigns',
    label: '拼团活动',
    placeholder: '搜索拼团活动标题或 Slug',
    map: (item: ContentItem): LinkCandidate | null => item.activityType === 'GroupBuy' ? ({
      key: `activity-${item.id}`,
      title: item.title,
      subtitle: `拼团活动 · /${item.slug}`,
      path: `/activities/${encodeURIComponent(item.slug)}`,
    }) : null,
  },
} as const;

type ContentSourceKey = keyof typeof CONTENT_SOURCES;

function PageTargetList({ onPick }: { onPick: (path: string) => void }) {
  const [search, setSearch] = useState('');
  const keyword = search.trim().toLowerCase();
  const filtered = PAGE_TARGETS.filter((target) =>
    !keyword || target.label.toLowerCase().includes(keyword) || target.path.toLowerCase().includes(keyword) || target.description?.toLowerCase().includes(keyword));
  const groups = useMemo(() => {
    const result = new Map<string, PageTarget[]>();
    for (const target of filtered) {
      const list = result.get(target.group) ?? [];
      list.push(target);
      result.set(target.group, list);
    }
    return [...result.entries()];
  }, [filtered]);

  return (
    <div className="link-picker__panel">
      <Input allowClear prefix={<SearchOutlined />} placeholder="搜索页面名称或路径" value={search} onChange={(event) => setSearch(event.target.value)} />
      <div className="link-picker__list">
        {groups.length === 0 ? <Empty description="没有匹配的页面" /> : null}
        {groups.map(([group, targets]) => (
          <section key={group}>
            <Typography.Text type="secondary" className="link-picker__group-title">{group}</Typography.Text>
            {targets.map((target) => (
              <button key={target.path} type="button" className="link-picker__item" onClick={() => onPick(target.path)}>
                <span>
                  <strong>{target.label}</strong>
                  {target.description ? <small>{target.description}</small> : null}
                </span>
                <code>{target.path}</code>
              </button>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

function ContentList({ sourceKey, onPick }: { sourceKey: ContentSourceKey; onPick: (path: string) => void }) {
  const source = CONTENT_SOURCES[sourceKey];
  const [search, setSearch] = useState('');
  const [keyword, setKeyword] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setKeyword(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = useQuery({
    queryKey: ['link-picker', sourceKey, keyword],
    queryFn: () => {
      const params = new URLSearchParams({ search: keyword, page: '1', pageSize: '20' });
      return apiRequest<PagedResult<ContentItem>>(`${source.endpoint}?${params.toString()}`);
    },
  });

  const items = (query.data?.items ?? []).map(source.map).filter((item): item is LinkCandidate => Boolean(item));

  return (
    <div className="link-picker__panel">
      <Input allowClear prefix={<SearchOutlined />} placeholder={source.placeholder} value={search} onChange={(event) => setSearch(event.target.value)} />
      <div className="link-picker__list">
        {query.isLoading ? <div className="link-picker__loading"><Spin /></div> : null}
        {query.error ? <Alert type="error" showIcon message={(query.error as Error).message} /> : null}
        {!query.isLoading && !query.error && items.length === 0 ? <Empty description={`暂无${source.label}`} /> : null}
        {items.length > 0 ? (
          <List
            dataSource={items}
            renderItem={(item) => (
              <List.Item className="link-picker__list-item">
                <button type="button" className="link-picker__item" onClick={() => onPick(item.path)}>
                  <span>
                    <strong>{item.title}</strong>
                    {item.subtitle ? <small>{item.subtitle}</small> : null}
                  </span>
                  <code>{item.path}</code>
                </button>
              </List.Item>
            )}
          />
        ) : null}
      </div>
    </div>
  );
}

function ExternalLinkPanel({ value, onPick }: { value: string; onPick: (path: string) => void }) {
  const [url, setUrl] = useState(/^https?:\/\//i.test(value) ? value : '');
  const valid = /^https?:\/\/[^\s]+$/i.test(url.trim());

  return (
    <div className="link-picker__panel">
      <Alert type="info" showIcon message="外链会在新窗口打开，并自动带 nofollow / sponsored 标记。" />
      <Space.Compact block>
        <Input placeholder="https://example.com/landing" value={url} onChange={(event) => setUrl(event.target.value)} />
        <Button type="primary" disabled={!valid} onClick={() => onPick(url.trim())}>使用外链</Button>
      </Space.Compact>
    </div>
  );
}

export function LinkPicker({ id, value = '', onChange, placeholder = '/resources/xxx 或 https://…', allowExternal = true }: LinkPickerProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('pages');

  function choose(path: string) {
    onChange?.(path);
    setOpen(false);
  }

  return (
    <>
      <Space.Compact block>
        <Input id={id} value={value} onChange={(event) => onChange?.(event.target.value)} placeholder={placeholder} />
        <Button icon={<LinkOutlined />} onClick={() => setOpen(true)}>选择</Button>
      </Space.Compact>
      <Modal
        open={open}
        title="选择跳转链接"
        width={880}
        footer={null}
        destroyOnHidden
        onCancel={() => setOpen(false)}
      >
        <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
          {allowExternal
            ? '可以选站内页面、搜索站内内容，也可以直接填写外部链接。选中的路径仍可手动修改。'
            : '此字段仅支持站内公开路径；可以选页面或搜索站内内容。选中的路径仍可手动修改。'}
        </Typography.Paragraph>
        <Tabs
          activeKey={tab}
          onChange={setTab}
          destroyOnHidden
          items={[
            { key: 'pages', label: '站内页面', children: <PageTargetList onPick={choose} /> },
            ...(Object.keys(CONTENT_SOURCES) as ContentSourceKey[]).map((key) => ({
              key,
              label: CONTENT_SOURCES[key].label,
              children: <ContentList sourceKey={key} onPick={choose} />,
            })),
            ...(allowExternal ? [{ key: 'external', label: '外链', children: <ExternalLinkPanel value={value} onPick={choose} /> }] : []),
          ]}
        />
      </Modal>
    </>
  );
}
