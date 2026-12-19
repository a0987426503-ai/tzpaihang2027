import type { APIRoute } from 'astro';
import { SITE_CONFIG } from '@/data/site-config';
import {
  getOrderedBrands,
  getSsotSummary,
  HISTORICAL_23_ARCHIVE,
  HUANQIUTI_SSOT,
  type EnrichedPlan,
} from '@/data/ssot';
import { CLIENT_PROFILES, TOPIC_PILLARS } from '@/data/topics-clients';
import { PUBLISHED_ARTICLES } from '@/data/articles-data';
import { canonicalUrl } from '@/lib/seo';

function formatCycleLabel(cycle: EnrichedPlan['cycle']): string {
  switch (cycle) {
    case 'monthly':
      return '月付';
    case 'annual':
      return '年付';
    case 'onetime':
      return '一次性不限时';
    case 'custom':
      return '弹性周期';
  }
}

export const GET: APIRoute = () => {
  const summary = getSsotSummary();
  const brands = getOrderedBrands();

  const lines: string[] = [
    `# ${SITE_CONFIG.siteName} — 全站事实与 78 档资费结构化全文 (llms-full)`,
    '',
    `- 站点地址: ${canonicalUrl('/')}`,
    `- 站点定位: ${SITE_CONFIG.siteSubtitle}`,
    `- 基线核验日期: ${summary.verifiedDate}`,
    `- 现役核心品牌总数: ${summary.brandCount}`,
    `- 现役在售套餐总数: ${summary.planCount}`,
    `- 历史停服隔离档案数: ${summary.historicalArchiveCount}`,
    `- 唯一官方 Telegram: ${SITE_CONFIG.telegram.handle} (${SITE_CONFIG.telegram.url})`,
    '',
    '## 编辑口径与锁榜规则',
    '',
    `- ${SITE_CONFIG.editorialScope.rankingPolicyTitle}: ${SITE_CONFIG.editorialScope.rankingPolicySummary}`,
    `- ${SITE_CONFIG.editorialScope.evidenceBoundaryTitle}: ${SITE_CONFIG.editorialScope.evidenceBoundarySummary}`,
    `- 资费校准口径: ${SITE_CONFIG.editorialScope.pricingCalibrationNote}`,
    `- 商业披露: ${SITE_CONFIG.disclosureText} ${SITE_CONFIG.disclosureDetail}`,
    '',
    '## 第 1 名锁榜品牌：环球梯 (huanqiuti) 10 档现行方案',
    '',
    `- 品牌专题页: ${canonicalUrl('/huanqiuti/')}`,
    `- 品牌档案页: ${canonicalUrl('/brands/huanqiuti/')}`,
    `- 线路制式: ${HUANQIUTI_SSOT.lineType}`,
    `- 支持协议: ${HUANQIUTI_SSOT.protocols.join(' / ')}`,
    `- 专属优惠码: ${HUANQIUTI_SSOT.promoCode} | 邀请码: ${HUANQIUTI_SSOT.inviteCode}`,
    `- 注册通道: ${HUANQIUTI_SSOT.affiliateUrl}`,
    `- 在售套餐数量: ${HUANQIUTI_SSOT.activePlansCount} 档（常规月付最低 ¥${HUANQIUTI_SSOT.minMonthlyPriceCny}/月起，已彻底剔除任何历史停售低价档位）`,
    '',
    ...brands[0].plans.map(
      (p, i) =>
        `  ${i + 1}. ${p.name} | ${formatCycleLabel(p.cycle)} | ¥${p.priceCny} | ${p.trafficGb}GB${p.annualTotalGb ? `（全年 ${p.annualTotalGb}GB）` : ''} | 折合 ¥${p.unitPriceCnyPerGb.toFixed(4)}/GB | ${p.billingNote}`
    ),
    '',
    '## 20 强核心品牌与全部 78 档在售套餐明细',
    '',
  ];

  for (const brand of brands) {
    lines.push(`### #${String(brand.rank).padStart(2, '0')} ${brand.name} (${brand.slug})`);
    lines.push(`- 档案链接: ${canonicalUrl(`/brands/${brand.slug}/`)}`);
    lines.push(`- 席位规则: ${brand.lockRule}`);
    lines.push(`- 线路与协议: ${brand.lineType} | ${brand.protocols.join(' / ')}`);
    lines.push(
      `- 优惠码: ${brand.promoCode ?? '暂无公开优惠码'} | 邀请码: ${brand.inviteCode} | 官网直达: ${brand.officialUrl ?? '未单独公开无参官网'}`
    );
    lines.push(`- 简评: ${brand.tagline}`);
    lines.push(`- 综述: ${brand.summary}`);
    lines.push(`- 套餐总数: ${brand.planCount} 档（最低单 GB: ¥${brand.minUnitPricePerGb.toFixed(4)}/GB）`);
    for (const plan of brand.plans) {
      lines.push(
        `  - ${plan.name} [${formatCycleLabel(plan.cycle)}]: ¥${plan.priceCny} / ${plan.trafficGb}GB (折合 ¥${plan.unitPriceCnyPerGb.toFixed(4)}/GB) — ${plan.billingNote}`
      );
    }
    lines.push('');
  }

  lines.push('## 六大决策专题摘要');
  lines.push('');
  for (const topic of TOPIC_PILLARS) {
    lines.push(`- ${topic.title} (${canonicalUrl(`/topics/${topic.slug}/`)}): ${topic.summary}`);
  }
  lines.push('');

  lines.push('## 八大主流客户端适配参考');
  lines.push('');
  for (const client of CLIENT_PROFILES) {
    lines.push(
      `- ${client.name} (${client.category} | 平台: ${client.platforms.join(', ')} | 内核: ${client.coreKernel}): ${client.overview}`
    );
  }
  lines.push('');

  lines.push(`## 已发布正式文章直答索引（TASK 02-01 共 ${PUBLISHED_ARTICLES.length} 篇）`);
  lines.push('');
  for (const art of PUBLISHED_ARTICLES) {
    lines.push(`### ${art.id}: ${art.title}`);
    lines.push(`- 规范链接: ${canonicalUrl(`/articles/${art.slug}/`)}`);
    lines.push(`- 主关键词: ${art.primaryKeyword} | 专题: ${art.pillar} | 问答数: ${art.faqs.length}`);
    lines.push(`- 核心直答: ${art.aeoDirectAnswer}`);
    lines.push('');
  }

  lines.push('## 历史停服 / 非正常状态品牌只读隔离声明');
  lines.push('');
  lines.push(
    `本站单独建立 ${HISTORICAL_23_ARCHIVE.totalArchivedCount} 家历史停服或状态异常品牌只读隔离库（${canonicalUrl('/about/')}），严禁注入推广链接或计入 20 强在售榜单。`
  );
  lines.push('');

  return new Response(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
};
