export type SeoBreadcrumbItem = {
  name: string;
  path: string;
};

export function absoluteSeoUrl(path: string) {
  if (/^https?:\/\//i.test(path)) return path;
  const origin = typeof window === 'undefined' ? 'https://src.best' : window.location.origin;
  return new URL(path, origin).toString();
}

export function breadcrumbList(items: SeoBreadcrumbItem[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteSeoUrl(item.path),
    })),
  };
}

export function organizationRef() {
  return {
    '@type': 'Organization',
    name: '拾源 SRC.BEST',
    url: absoluteSeoUrl('/'),
  };
}
