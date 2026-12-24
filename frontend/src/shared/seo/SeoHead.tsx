import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { fetchSiteSettings, type SiteSettings } from '../../entities/seo/api';
import { getSeoOverride, subscribeSeo, type SeoOverride } from './seoStore';

const ROUTE_TITLES: Array<[string, string]> = [
  ['/resources', '资源商城'],
  ['/bundles', '组合包'],
  ['/vip', '会员中心'],
  ['/articles', '教程与公告'],
  ['/topics', '专题'],
  ['/qa', '问答'],
  ['/dashboard', '个人中心'],
  ['/library', '已购资源'],
  ['/favorites', '我的收藏'],
  ['/recharge', '星币充值'],
  ['/legal/about', '关于我们'],
  ['/legal/contact', '联系我们'],
  ['/legal/terms', '用户协议'],
  ['/legal/privacy', '隐私政策'],
];

function routeTitle(pathname: string) {
  const match = ROUTE_TITLES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  return match?.[1];
}

function canonicalPath(pathname: string, baseUrl: string, override?: string) {
  const path = override ?? pathname;
  const clean = path.split('?')[0].replace(/\/+$/, '') || '/';
  return `${baseUrl.replace(/\/+$/, '')}${clean === '/' ? '/' : clean}`;
}

function setMeta(attribute: 'name' | 'property', key: string, content?: string) {
  const selector = `meta[${attribute}="${key}"]`;
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!content) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function setLink(rel: string, href?: string) {
  let element = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!href) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement('link');
    element.rel = rel;
    document.head.appendChild(element);
  }
  element.href = href;
}

function setJsonLd(settings: SiteSettings, override: SeoOverride | null, url: string) {
  const baseUrl = settings.canonicalBaseUrl.replace(/\/+$/, '');
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Organization',
      name: settings.siteName,
      url: baseUrl,
      logo: `${baseUrl}/favicon.svg`,
    },
    {
      '@type': 'WebSite',
      name: settings.siteName,
      url,
      potentialAction: {
        '@type': 'SearchAction',
        target: `${baseUrl}/search?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
  ];
  if (override?.jsonLd) {
    graph.push(...(Array.isArray(override.jsonLd) ? override.jsonLd : [override.jsonLd]));
  }

  let script = document.getElementById('seo-jsonld') as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement('script');
    script.id = 'seo-jsonld';
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });
}

function applySeo(settings: SiteSettings, pathname: string, override: SeoOverride | null) {
  const baseUrl = settings.canonicalBaseUrl.replace(/\/+$/, '');
  const pathTitle = routeTitle(pathname);
  const title = override?.title
    ? `${override.title}｜${settings.siteName}`
    : pathTitle
      ? `${pathTitle}｜${settings.siteName}`
      : settings.siteTitle;
  const description = override?.description ?? settings.siteDescription;
  const image = override?.image || settings.ogImageUrl;
  const url = canonicalPath(pathname, baseUrl, override?.canonicalPath);
  const robots = override?.robots ?? settings.robots ?? 'index,follow';

  document.documentElement.lang = 'zh-CN';
  document.title = title;
  setMeta('name', 'description', description);
  setMeta('name', 'keywords', settings.siteKeywords);
  setMeta('name', 'robots', robots);
  setMeta('property', 'og:title', title);
  setMeta('property', 'og:description', description);
  setMeta('property', 'og:type', override?.type ?? 'website');
  setMeta('property', 'og:url', url);
  setMeta('property', 'og:image', image);
  setMeta('property', 'og:site_name', settings.siteName);
  setMeta('name', 'twitter:card', 'summary_large_image');
  setMeta('name', 'twitter:title', title);
  setMeta('name', 'twitter:description', description);
  setMeta('name', 'twitter:image', image);
  setLink('canonical', url);
  setJsonLd(settings, override, url);
}

export function SeoHead() {
  const location = useLocation();
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [override, setOverride] = useState<SeoOverride | null>(null);

  useEffect(() => {
    let active = true;
    fetchSiteSettings()
      .then((value) => { if (active) setSettings(value); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setOverride(getSeoOverride());
    return subscribeSeo(setOverride);
  }, []);

  useEffect(() => {
    if (settings) applySeo(settings, location.pathname, override);
  }, [settings, location.pathname, override]);

  return null;
}
