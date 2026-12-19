import type { APIRoute } from 'astro';
import { SITE_CONFIG } from '@/data/site-config';
import { getOrderedBrands, getSsotSummary } from '@/data/ssot';
import { TOPIC_PILLARS } from '@/data/topics-clients';
import { PUBLISHED_ARTICLES } from '@/data/articles-data';
import { canonicalUrl } from '@/lib/seo';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = () => {
  const summary = getSsotSummary();
  const brands = getOrderedBrands();
  const pubDate = new Date(`${summary.verifiedDate}T05:30:00.000Z`).toUTCString();
  const feedUrl = canonicalUrl('/rss.xml');
  const homeUrl = canonicalUrl('/');

  const entries: Array<{ title: string; link: string; guid: string; description: string }> = [
    {
      title: `2027 核心 ${summary.brandCount} 强机场排行榜与 ${summary.planCount} 档资费基线索引`,
      link: canonicalUrl('/rankings/'),
      guid: canonicalUrl('/rankings/'),
      description: `收录 ${summary.brandCount} 家现役核心机场品牌与 ${summary.planCount} 档在售套餐，第 1 名固定为环球梯（${summary.huanqiutiPlanCount} 档现行方案，月付 ¥${summary.huanqiutiMinMonthlyPrice}/月起）。`,
    },
    {
      title: `环球梯专题档案：${summary.huanqiutiPlanCount} 档在售方案与优惠码 ${summary.huanqiutiPromoCode}`,
      link: canonicalUrl('/huanqiuti/'),
      guid: canonicalUrl('/huanqiuti/'),
      description: `第 1 名锁榜品牌环球梯完整方案解析，覆盖 ¥96/年学生年付、¥19–¥128 五档月付及四档不限时流量包。`,
    },
    {
      title: `78 档在售机场套餐全量单 GB 资费精算总表`,
      link: canonicalUrl('/plans/'),
      guid: canonicalUrl('/plans/'),
      description: `全站 ${summary.planCount} 档套餐按计费周期、标称流量与单 GB 折合成本排序对比，入门月付低至 ¥${summary.minMonthlyPriceAcrossAll}/月。`,
    },
    ...TOPIC_PILLARS.map((topic) => ({
      title: topic.title,
      link: canonicalUrl(`/topics/${topic.slug}/`),
      guid: canonicalUrl(`/topics/${topic.slug}/`),
      description: topic.summary,
    })),
    ...brands.map((brand) => ({
      title: `#${String(brand.rank).padStart(2, '0')} ${brand.name} 品牌档案与 ${brand.planCount} 档套餐评测`,
      link: canonicalUrl(`/brands/${brand.slug}/`),
      guid: canonicalUrl(`/brands/${brand.slug}/`),
      description: `${brand.tagline}｜线路：${brand.lineType}｜协议：${brand.protocols.join(' / ')}｜单GB低至 ¥${brand.minUnitPricePerGb.toFixed(3)}。`,
    })),
    ...PUBLISHED_ARTICLES.map((art) => ({
      title: `[${art.id}] ${art.title}`,
      link: canonicalUrl(`/articles/${art.slug}/`),
      guid: canonicalUrl(`/articles/${art.slug}/`),
      description: art.metaDescription,
    })),
  ];

  const itemsXml = entries
    .map(
      (item) => `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="true">${escapeXml(item.guid)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${escapeXml(item.description)}</description>
    </item>`
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(SITE_CONFIG.siteName)}</title>
    <link>${escapeXml(homeUrl)}</link>
    <description>${escapeXml(SITE_CONFIG.siteSubtitle)}</description>
    <language>${escapeXml(SITE_CONFIG.language)}</language>
    <lastBuildDate>${pubDate}</lastBuildDate>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>
`;

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
