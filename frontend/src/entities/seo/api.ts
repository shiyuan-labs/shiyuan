import { useEffect, useState } from 'react';
import { http } from '../../shared/api/http';

export type SiteSettings = {
  id: number;
  siteName: string;
  siteTitle: string;
  siteDescription: string;
  siteKeywords: string;
  heroTitle: string;
  heroSubtitle: string;
  logoText: string;
  contactEmail?: string;
  copyrightEmail?: string;
  ogImageUrl: string;
  canonicalBaseUrl: string;
  robots: string;
  sitemapUrl: string;
  featuredSectionOrder: string;
  hiddenHomeSections: string;
};

let cachedSettings: Promise<SiteSettings> | null = null;

export function fetchSiteSettings(): Promise<SiteSettings> {
  if (!cachedSettings) {
    cachedSettings = http.get<SiteSettings>('/site-settings').then(({ data }) => data);
  }
  return cachedSettings;
}

/** Loads public site settings once per page session; failures fall back to the caller defaults. */
export function useSiteSettings() {
  const [settings, setSettings] = useState<SiteSettings | null>(null);

  useEffect(() => {
    let active = true;
    fetchSiteSettings()
      .then((value) => { if (active) setSettings(value); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  return settings;
}
