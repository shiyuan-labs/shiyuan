import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SeoHead } from './SeoHead';
import { useSeo } from './seoStore';
import { fetchSiteSettings } from '../../entities/seo/api';

vi.mock('../../entities/seo/api', () => ({
  fetchSiteSettings: vi.fn(),
}));

function StructuredPageWithSeo() {
  useSeo({
    title: '商品页',
    description: '商品描述',
    canonicalPath: '/resources/demo',
    jsonLd: [
      { '@type': 'Product', name: '测试商品', offers: { '@type': 'Offer', price: 99 } },
      { '@type': 'BreadcrumbList', itemListElement: [] },
    ],
  });
  return null;
}

function PageWithSeo() {
  useSeo({
    title: '测试资源',
    description: '测试资源描述',
    canonicalPath: '/resources/demo',
    image: 'https://example.com/demo.png',
    type: 'product',
  });
  return null;
}

describe('SeoHead', () => {
  afterEach(() => {
    cleanup();
    vi.mocked(fetchSiteSettings).mockReset();
    document.title = '';
    document.head.querySelectorAll('meta[data-test-seo], link[rel="canonical"], #seo-jsonld').forEach((node) => node.remove());
  });

  it('appends every structured data node to the JSON-LD graph', async () => {
    vi.mocked(fetchSiteSettings).mockResolvedValue({
      id: 1,
      siteName: '拾源测试',
      siteTitle: '拾源测试站点',
      siteDescription: '站点描述',
      siteKeywords: '源码,资源',
      heroTitle: '测试主标题',
      heroSubtitle: '测试副标题',
      logoText: '拾源测试',
      ogImageUrl: 'https://example.com/default.png',
      canonicalBaseUrl: 'https://example.com',
      robots: 'index,follow',
      sitemapUrl: 'https://example.com/sitemap.xml',
      featuredSectionOrder: 'search,categories,featuredResources,campaigns,feed',
      hiddenHomeSections: '',
    });

    render(
      <MemoryRouter initialEntries={['/resources/demo']}>
        <SeoHead />
        <StructuredPageWithSeo />
      </MemoryRouter>,
    );

    await waitFor(() => expect(document.getElementById('seo-jsonld')?.textContent).toContain('"Product"'));
    const jsonLd = document.getElementById('seo-jsonld')?.textContent ?? '';
    expect(jsonLd).toContain('"BreadcrumbList"');
    expect(jsonLd).toContain('"测试商品"');
  });

  it('applies site settings and page overrides', async () => {
    vi.mocked(fetchSiteSettings).mockResolvedValue({
      id: 1,
      siteName: '拾源测试',
      siteTitle: '拾源测试站点',
      siteDescription: '站点描述',
      siteKeywords: '源码,资源',
      heroTitle: '测试主标题',
      heroSubtitle: '测试副标题',
      logoText: '拾源测试',
      ogImageUrl: 'https://example.com/default.png',
      canonicalBaseUrl: 'https://example.com',
      robots: 'index,follow',
      sitemapUrl: 'https://example.com/sitemap.xml',
      featuredSectionOrder: 'search,categories,featuredResources,campaigns,feed',
      hiddenHomeSections: '',
    });

    render(
      <MemoryRouter initialEntries={['/resources/demo']}>
        <SeoHead />
        <PageWithSeo />
      </MemoryRouter>,
    );

    await waitFor(() => expect(document.title).toBe('测试资源｜拾源测试'));
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).toBe('测试资源描述');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://example.com/resources/demo');
    expect(document.head.querySelector('meta[property="og:type"]')?.getAttribute('content')).toBe('product');
    expect(document.getElementById('seo-jsonld')?.textContent).toContain('"@type":"Organization"');
  });
});
