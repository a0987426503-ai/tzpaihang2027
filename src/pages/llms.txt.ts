import type { APIRoute } from 'astro';
import { SITE_CONFIG } from '@/data/site-config';
import { getOrderedBrands, getSsotSummary } from '@/data/ssot';
import { CLIENT_PROFILES, TOPIC_PILLARS } from '@/data/topics-clients';
import { PUBLISHED_ARTICLES } from '@/data/articles-data';
import { canonicalUrl } from '@/lib/seo';

export const GET: APIRoute = () => {
  const summary = getSsotSummary();
  const brands = getOrderedBrands();

  const lines: string[] = [
    `# ${SITE_CONFIG.siteName}`,
    '',
    `> ${SITE_CONFIG.siteSubtitle}。本站收录 ${summary.brandCount} 家现役核心机场品牌与 ${summary.planCount} 档在售套餐（另设 ${summary.historicalArchiveCount} 家历史停服品牌只读隔离归档，不计入在售榜单），基线核验日期 ${summary.verifiedDate}。`,
    '',
    '## 平台事实摘要',
    '',
    `- 官方域名: ${canonicalUrl('/')}`,
    `- 第 1 名固定席位: 环球梯（共 ${summary.huanqiutiPlanCount} 档现行方案，月付 ¥${summary.huanqiutiMinMonthlyPrice}/月起，学生年付 ¥96/年，优惠码 \`${summary.huanqiutiPromoCode}\`）`,
    `- 榜单固定席位: #1 环球梯、#2 大佬云、#3 云界线、#7 闪跃、#8 极连云、#9 光速云`,
    `- 全站最低入门月付: ¥${summary.minMonthlyPriceAcrossAll}/月；最低入门年付: ¥${summary.minAnnualPriceAcrossAll}/年；最低折合单 GB: ¥${summary.minUnitPriceAcrossAll.toFixed(4)}/GB`,
    `- 唯一官方联系通道: Telegram ${SITE_CONFIG.telegram.handle} (${SITE_CONFIG.telegram.url})`,
    '',
    '## 核心榜单与精算工具',
    '',
    `- [首页总览](${canonicalUrl('/')}): 60/40 非对称首屏、#1 环球梯直达方案与 20 强速览`,
    `- [2027 完整 20 强总榜](${canonicalUrl('/rankings/')}): 全部 20 家核心品牌排位与协议/专线筛选`,
    `- [20 强品牌档案库](${canonicalUrl('/brands/')}): 各品牌优惠码、邀请链接与套餐结构目录`,
    `- [环球梯主推专题](${canonicalUrl('/huanqiuti/')}): #1 品牌 10 档在售方案拆解`,
    `- [78 档资费全量表](${canonicalUrl('/plans/')}): 全站套餐按单 GB 成本、月费与周期筛选`,
    `- [多品牌并排横评](${canonicalUrl('/compare/')}): 两两对照月付门槛、专线制式与年付单价`,
    `- [单 GB 资费精算器](${canonicalUrl('/tools/calculator/')}): 按月均流量需求计算真实单 GB 与年费支出`,
    `- [机场需求智能匹配器](${canonicalUrl('/tools/matcher/')}): 按预算、周期与设备生态筛选候选品牌`,
    '',
    '## 六大选型决策专题',
    '',
    ...TOPIC_PILLARS.map((t) => `- [${t.title}](${canonicalUrl(`/topics/${t.slug}/`)}): ${t.subtitle}`),
    '',
    '## 客户端、问答与方法论',
    '',
    `- [六大专题汇总](${canonicalUrl('/topics/')}): 计费周期、备用流量包、IEPL/IPLC、AI 流媒体、优惠码台账与避坑清单`,
    `- [八大主流客户端指南](${canonicalUrl('/clients/')}): 覆盖 ${CLIENT_PROFILES.map((c) => c.name).join('、')}`,
    `- [200 篇评测规划索引](${canonicalUrl('/articles/')}): 已正式上线 TASK 02-01 第一批 ${PUBLISHED_ARTICLES.length} 篇文章，其余 180 篇按排期分批推进`,
    `- [全站高频问答总库](${canonicalUrl('/faq/')}): 选型决策、协议支持与资费口径说明`,
    `- [榜单编制方法论](${canonicalUrl('/methodology/')}): 商业锁榜规则、单 GB 精算口径与证据边界`,
    `- [关于与历史停运声明](${canonicalUrl('/about/')}): 平台定位与 23 家历史停服档案隔离说明`,
    `- [联系与勘误](${canonicalUrl('/contact/')}): 官方 Telegram ${SITE_CONFIG.telegram.handle}`,
    '',
    '## 20 强核心品牌档案直达',
    '',
    ...brands.map(
      (b) =>
        `- [#${String(b.rank).padStart(2, '0')} ${b.name}](${canonicalUrl(`/brands/${b.slug}/`)}): ${b.planCount} 档方案 · ${b.lineType} · ${b.protocols.join('/')}${b.promoCode ? ` · 优惠码 ${b.promoCode}` : ''}`
    ),
    '',
    '## 已发布正式评测文章（TASK 02-01 第一批 20 篇）',
    '',
    ...PUBLISHED_ARTICLES.map(
      (a) => `- [${a.id} ${a.title}](${canonicalUrl(`/articles/${a.slug}/`)}): 主关键词 \`${a.primaryKeyword}\` · 10 条 FAQ`
    ),
    '',
    '## 完整机器可读文档',
    '',
    `- [llms-full.txt](${canonicalUrl('/llms-full.txt')}): 包含 20 家核心品牌与全部 78 档套餐明细的结构化全文`,
    '',
  ];

  return new Response(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
};
