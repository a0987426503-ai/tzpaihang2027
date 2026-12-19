import { SITE_CONFIG } from '@/data/site-config';
import type { BrandRecord } from '@/data/ssot';

export interface BreadcrumbItem {
  readonly name: string;
  readonly href: string;
}

export type FaqInput =
  | { readonly question: string; readonly answer: string }
  | { readonly q: string; readonly a: string };

const BASE_ORIGIN = SITE_CONFIG.siteUrl.replace(/\/+$/, '');
const WEBSITE_ID = `${BASE_ORIGIN}/#website`;
const ORG_ID = `${BASE_ORIGIN}/#organization`;

function normalizeText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function canonicalUrl(pathname: string): string {
  if (/^https?:\/\//i.test(pathname)) {
    return pathname;
  }
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (cleanPath === '/') {
    return `${BASE_ORIGIN}/`;
  }
  const hasFileExt = /\.[a-z0-9]{2,6}$/i.test(cleanPath);
  if (hasFileExt) {
    return `${BASE_ORIGIN}${cleanPath}`;
  }
  return `${BASE_ORIGIN}${cleanPath.replace(/\/+$/, '')}/`;
}

export function buildOrganizationJsonLd(): Record<string, unknown> {
  return {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: SITE_CONFIG.siteName,
    url: canonicalUrl('/'),
    logo: {
      '@type': 'ImageObject',
      url: canonicalUrl('/favicon.svg'),
    },
    sameAs: [SITE_CONFIG.telegram.url],
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'editorial support',
        url: SITE_CONFIG.telegram.url,
        availableLanguage: ['zh-CN'],
      },
    ],
  };
}

export function buildWebsiteJsonLd(): Record<string, unknown> {
  return {
    '@type': 'WebSite',
    '@id': WEBSITE_ID,
    name: SITE_CONFIG.siteName,
    description: SITE_CONFIG.siteSubtitle,
    url: canonicalUrl('/'),
    inLanguage: SITE_CONFIG.language,
    publisher: { '@id': ORG_ID },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${BASE_ORIGIN}/search/?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildWebPageJsonLd(opts: {
  title: string;
  description: string;
  url: string;
  dateModified?: string;
  type?: 'WebPage' | 'CollectionPage' | 'AboutPage' | 'ContactPage' | 'ItemPage';
}): Record<string, unknown> {
  const fullUrl = canonicalUrl(opts.url);
  return {
    '@type': opts.type ?? 'WebPage',
    '@id': `${fullUrl}#webpage`,
    url: fullUrl,
    name: normalizeText(opts.title),
    description: normalizeText(opts.description),
    inLanguage: SITE_CONFIG.language,
    isPartOf: { '@id': WEBSITE_ID },
    about: { '@id': ORG_ID },
    dateModified: opts.dateModified ?? SITE_CONFIG.baselineUpdatedAt,
  };
}

export function buildBreadcrumbJsonLd(items: readonly BreadcrumbItem[]): Record<string, unknown> | null {
  if (!items.length) return null;
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: normalizeText(item.name),
      item: canonicalUrl(item.href),
    })),
  };
}

export function buildFaqPageJsonLd(faqs: readonly FaqInput[]): Record<string, unknown> | null {
  if (!faqs.length) return null;
  const mainEntity = faqs
    .map((item) => {
      const q = normalizeText('question' in item ? item.question : item.q);
      const a = normalizeText('answer' in item ? item.answer : item.a);
      if (!q || !a) return null;
      return {
        '@type': 'Question',
        name: q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: a,
        },
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  if (!mainEntity.length) return null;
  return {
    '@type': 'FAQPage',
    mainEntity,
  };
}

export function buildRankingItemListJsonLd(
  brands: readonly BrandRecord[],
  listName = '2027 核心 20 强机场排行榜',
  listUrl = '/rankings/'
): Record<string, unknown> {
  return {
    '@type': 'ItemList',
    name: normalizeText(listName),
    url: canonicalUrl(listUrl),
    numberOfItems: brands.length,
    itemListOrder: 'https://schema.org/ItemListOrderAscending',
    itemListElement: brands.map((brand) => ({
      '@type': 'ListItem',
      position: brand.rank,
      name: brand.name,
      url: canonicalUrl(`/brands/${brand.slug}/`),
      description: normalizeText(brand.tagline),
    })),
  };
}

export function buildDatasetJsonLd(opts: {
  name: string;
  description: string;
  url: string;
  variableMeasured?: readonly string[];
  dateModified?: string;
}): Record<string, unknown> {
  return {
    '@type': 'Dataset',
    name: normalizeText(opts.name),
    description: normalizeText(opts.description),
    url: canonicalUrl(opts.url),
    inLanguage: SITE_CONFIG.language,
    creator: { '@id': ORG_ID },
    dateModified: opts.dateModified ?? SITE_CONFIG.baselineUpdatedAt,
    variableMeasured: opts.variableMeasured ?? [
      '套餐周期',
      '官网标称面额（人民币）',
      '标称月流量或总量（GB）',
      '折合单 GB 成本（元/GB）',
      '专线类型与传输协议',
    ],
  };
}

export function buildArticleJsonLd(opts: {
  headline: string;
  description: string;
  url: string;
  datePublished?: string;
  dateModified?: string;
  keywords?: string | readonly string[];
  about?: readonly string[];
  articleSection?: string;
}): Record<string, unknown> {
  const fullUrl = canonicalUrl(opts.url);
  const aboutEntities = (opts.about ?? [])
    .map((name) => normalizeText(name))
    .filter(Boolean)
    .map((name) => ({
      '@type': 'Thing',
      name,
    }));

  const keywordsValue =
    typeof opts.keywords === 'string'
      ? normalizeText(opts.keywords)
      : Array.isArray(opts.keywords)
        ? opts.keywords.map((k) => normalizeText(k)).filter(Boolean).join(', ')
        : undefined;

  return {
    '@type': 'Article',
    '@id': `${fullUrl}#article`,
    headline: normalizeText(opts.headline),
    description: normalizeText(opts.description),
    url: fullUrl,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': fullUrl,
    },
    author: { '@id': ORG_ID },
    publisher: { '@id': ORG_ID },
    datePublished: opts.datePublished ?? SITE_CONFIG.baselineUpdatedAt,
    dateModified: opts.dateModified ?? SITE_CONFIG.baselineUpdatedAt,
    ...(keywordsValue ? { keywords: keywordsValue } : {}),
    ...(opts.articleSection ? { articleSection: normalizeText(opts.articleSection) } : {}),
    ...(aboutEntities.length > 0 ? { about: aboutEntities } : {}),
    inLanguage: SITE_CONFIG.language,
  };
}

export function serializeJsonLd(
  nodes: ReadonlyArray<Record<string, unknown> | null | undefined>
): string {
  const valid = nodes.filter((n): n is Record<string, unknown> => Boolean(n));
  const payload =
    valid.length === 1
      ? { '@context': 'https://schema.org', ...valid[0] }
      : { '@context': 'https://schema.org', '@graph': valid };
  return JSON.stringify(payload).replace(/</g, '\\u003c');
}

export function formatLineLabel(raw: string): string {
  return raw
    .replace(/IEPL\s*\/\s*IPLC\s*专线/gi, '跨境企业以太与点对点专传')
    .replace(/IEPL\s*\/\s*内网专线/gi, '点对点企业内网专用走廊')
    .replace(/IEPL\s*\/\s*BGP\s*专线/gi, '企业以太链路协同多线回程')
    .replace(/IPLC\s*\/\s*BGP\s*专线/gi, '国际内网互联叠加多线调度');
}

export function formatProtocolLabels(list: readonly string[]): string {
  return list
    .map((p) => {
      if (p === 'Shadowsocks') return 'SS加密栈';
      if (p === 'VLESS') return 'VLESS轻量流控';
      if (p === 'Trojan') return 'Trojan拟态握手';
      if (p === 'VMess') return 'VMess动态鉴权';
      if (p === 'Hysteria2') return 'Hysteria2竞速';
      return p;
    })
    .join(' 搭配 ');
}
