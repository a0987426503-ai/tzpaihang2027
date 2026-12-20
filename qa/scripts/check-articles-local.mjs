#!/usr/bin/env node
/**
 * Fast Incremental Local QA & Strict 41-Site Originality Checker for Article Shards
 *
 * Usage:
 *   node qa/scripts/check-articles-local.mjs --files=src/data/articles/task-02-01-shard-1.json,src/data/articles/task-02-01-shard-2.json
 *   node qa/scripts/check-articles-local.mjs   (scans src/data/articles/*.json)
 *
 * Enforces:
 * 1. Zod v4 schema & structural rules (10 FAQs each, >=50 Chinese chars per answer, unique id/slug/title/seoTitle/primaryKeyword/FAQ q).
 * 2. Valid SSOT brand slugs + zero banned 15-CNY Huanqiuti plan + zero forbidden-TG / RSS / Sitemap redlines
 *    + zero negative audit words + zero unverified Mbps/Gbps/ms/node-count fabrications.
 * 3. Strict 41-site historical originality gate (exact same factual whitelist as check-originality-baseline.mjs;
 *    NO OS/DNS/Clash/Telegram/protocols/generic numbers excluded):
 *      - strictCleanPct <= 5.0%
 *      - synonymSwapPct <= 5.0%
 *      - verbatim25Count === 0
 *      - titleNearDupCount === 0
 *      - faqNearDupCount === 0
 * 4. Cross-article self-overlap gate among all checked articles (selfStrictCleanPct <= 5.0%,
 *    selfSynonymSwapPct <= 5.0%, selfVerbatim25Count === 0, selfTitleNearDupCount === 0, selfFaqNearDupCount === 0).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(PROJECT_ROOT, 'src', 'data');
const ARTICLES_DIR = path.join(DATA_DIR, 'articles');
const CORPUS_PATH = path.join(PROJECT_ROOT, 'qa', 'baseline', 'historical-corpus.json');

const ArticleBatchSchema = z.enum([
  'TASK 02-01',
  'TASK 02-02',
  'TASK 02-03',
  'TASK 02-04',
]);

const ArticleFaqSchema = z.object({
  q: z.string().min(4),
  a: z.string().refine(
    (val) => (val.match(/[\u4e00-\u9fff]/g) || []).length >= 50,
    { message: 'FAQ answer must contain at least 50 Chinese characters' }
  ),
});

const ArticleSectionSchema = z.object({
  heading: z.string().min(2),
  paragraphs: z.array(z.string().min(10)).min(1),
  bullets: z.array(z.string().min(2)).min(1).optional(),
});

const ArticleComparisonTableSchema = z
  .object({
    caption: z.string().min(2),
    columns: z.array(z.string().min(1)).min(2),
    rows: z.array(z.array(z.string())).min(1),
  })
  .refine(
    (tbl) => tbl.rows.every((row) => row.length === tbl.columns.length),
    { message: 'Every comparisonTable row must match columns length' }
  );

const ArticleInternalLinkSchema = z.object({
  label: z.string().min(2),
  href: z.string().min(1).startsWith('/'),
  note: z.string().min(4),
});

const ArticleEntrySchema = z.object({
  id: z.string().min(1),
  batch: ArticleBatchSchema,
  shard: z.number().int().min(1),
  slug: z.string().min(1).regex(/^[a-z0-9-]+$/),
  title: z.string().min(6),
  seoTitle: z.string().min(6),
  metaDescription: z.string().min(20),
  primaryKeyword: z.string().min(2),
  searchIntent: z.string().min(2),
  pillar: z.string().min(2),
  publishedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  readingMinutes: z.number().int().min(3).max(25),
  keyTakeaways: z.array(z.string().min(6)).min(3),
  aeoDirectAnswer: z.string().min(40),
  comparisonTable: ArticleComparisonTableSchema.optional(),
  sections: z.array(ArticleSectionSchema).min(4),
  relatedBrands: z.array(z.string().min(1)),
  internalLinks: z.array(ArticleInternalLinkSchema).min(2),
  faqs: z.array(ArticleFaqSchema).length(10),
});

const ArticleShardSchema = z.object({
  shardLabel: z.string().min(1),
  articles: z.array(ArticleEntrySchema),
});

function escapeRe(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function loadBrandSlugsAndWhitelist() {
  const hqt = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'huanqiuti-ssot.json'), 'utf8'));
  const b1 = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'brands-1-10.json'), 'utf8'));
  const b2 = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'brands-11-20.json'), 'utf8'));
  const brands = [...b1, ...b2];
  const validBrandSlugs = new Set(brands.map((b) => b.slug));

  const literals = new Set([
    '梯子排行2027',
    'tizipaihang2027.click',
    '@swbl1100',
    'https://t.me/swbl1100',
    'https://tizipaihang2027.click',
    '含推广链接，通过链接注册或购买可能为本站带来佣金',
    '含推广链接,通过链接注册或购买可能为本站带来佣金',
    '含推广链接，通过链接注册可能为本站带来佣金',
    '含推广链接,通过链接注册可能为本站带来佣金',
  ]);

  const promoHostsAndCodes = new Set();
  const planNames = new Set();
  const ssotPrices = new Set();
  const ssotTraffics = new Set();

  if (hqt.affiliateUrl) literals.add(hqt.affiliateUrl);
  if (hqt.promoCode) promoHostsAndCodes.add(hqt.promoCode);
  if (hqt.inviteCode) promoHostsAndCodes.add(hqt.inviteCode);
  for (const p of hqt.activePlans || []) {
    if (p.name && p.name.length >= 3) planNames.add(p.name);
    if (typeof p.priceCny === 'number') ssotPrices.add(String(p.priceCny));
    if (typeof p.trafficGb === 'number') ssotTraffics.add(String(p.trafficGb));
    if (typeof p.annualTotalGb === 'number') ssotTraffics.add(String(p.annualTotalGb));
  }

  for (const b of brands) {
    if (b.name) literals.add(b.name);
    for (const u of [b.affiliateUrl, b.officialUrl]) {
      if (typeof u === 'string' && u.startsWith('http')) {
        literals.add(u);
        try {
          const parsed = new URL(u);
          promoHostsAndCodes.add(parsed.hostname);
        } catch {
          // ignore
        }
      }
    }
    if (b.promoCode && b.promoCode.length >= 3) promoHostsAndCodes.add(b.promoCode);
    if (b.inviteCode && b.inviteCode.length >= 4) promoHostsAndCodes.add(b.inviteCode);
    for (const p of b.plans || []) {
      if (p.name && p.name.length >= 3 && !/^(?:基础版|标准版|高级版|旗舰版|月付版|年付版)$/.test(p.name)) {
        planNames.add(p.name);
      }
      if (typeof p.priceCny === 'number') ssotPrices.add(String(p.priceCny));
      if (typeof p.trafficGb === 'number') ssotTraffics.add(String(p.trafficGb));
      if (typeof p.annualTotalGb === 'number') ssotTraffics.add(String(p.annualTotalGb));
    }
  }

  const lockedRanks = [
    '(?:#|No\\.?\\s*|第)\\s*0?1\\s*(?:名)?\\s*(?:锁定|固定)?\\s*环球梯',
    '(?:#|No\\.?\\s*|第)\\s*0?2\\s*(?:名)?\\s*(?:锁定|固定)?\\s*大佬云',
    '(?:#|No\\.?\\s*|第)\\s*0?3\\s*(?:名)?\\s*(?:锁定|固定)?\\s*云界线',
    '(?:#|No\\.?\\s*|第)\\s*0?7\\s*(?:名)?\\s*(?:锁定|固定)?\\s*闪跃',
    '(?:#|No\\.?\\s*|第)\\s*0?8\\s*(?:名)?\\s*(?:锁定|固定)?\\s*极连云',
    '(?:#|No\\.?\\s*|第)\\s*0?9\\s*(?:名)?\\s*(?:锁定|固定)?\\s*光速云',
  ];

  const sortedLiterals = [...literals].sort((a, b) => b.length - a.length).map(escapeRe);
  const sortedPlans = [...planNames].sort((a, b) => b.length - a.length).map(escapeRe);
  const sortedCodes = [...promoHostsAndCodes]
    .sort((a, b) => b.length - a.length)
    .map((c) => `\\b${escapeRe(c)}\\b`);

  const priceAlts = [...ssotPrices].sort((a, b) => b.length - a.length).map(escapeRe);
  const gbAlts = [...ssotTraffics].sort((a, b) => b.length - a.length).map(escapeRe);
  const ssotFactTuples = [];
  if (priceAlts.length > 0) {
    ssotFactTuples.push(`[¥￥]\\s*(?:${priceAlts.join('|')})(?:\\.0+)?(?:\\s*\\/\\s*(?:月|年))?`);
  }
  if (gbAlts.length > 0) {
    ssotFactTuples.push(`\\b(?:${gbAlts.join('|')})\\s*GB\\b`);
  }

  const allParts = [
    ...lockedRanks,
    ...sortedLiterals,
    ...sortedPlans,
    ...sortedCodes,
    ...ssotFactTuples,
  ];

  return {
    validBrandSlugs,
    strictFactualRe: new RegExp(`(?:${allParts.join('|')})`, 'gi'),
  };
}

const { validBrandSlugs, strictFactualRe: STRICT_FACTUAL_RE } = loadBrandSlugsAndWhitelist();

const SYNONYM_MAP = [
  [/(?:机场|梯子|节点服务|代理服务|加速服务|科学上网工具|网络工具)/g, 'S01'],
  [/(?:套餐|方案|档位|资费|订阅计划|规格)/g, 'S02'],
  [/(?:价格|费用|售价|收费|资费成本|单价|门槛)/g, 'S03'],
  [/(?:稳定|可靠|流畅|平稳|坚挺)/g, 'S04'],
  [/(?:高速|快速|极速|很快|敏捷)/g, 'S05'],
  [/(?:支持|兼容|适配|可用|支持运行)/g, 'S06'],
  [/(?:推荐|首选|建议|值得|优选)/g, 'S07'],
  [/(?:对比|比较|横评|测评|评测对比|对照)/g, 'S08'],
  [/(?:解锁|访问|观看|打开|连通)/g, 'S09'],
  [/(?:新手|小白|初学者|入门|新用户)/g, 'S10'],
  [/(?:官网|官方入口|直达入口|主页|地址)/g, 'S11'],
  [/(?:不限时|一次性|按量计费|长效流量)/g, 'S12'],
  [/(?:月付|按月付费|每月)/g, 'S13'],
  [/(?:年付|按年付费|包年|全年)/g, 'S14'],
  [/(?:流量|带宽|额度|配额)/g, 'S15'],
  [/(?:节点|线路|服务器|中转|专线)/g, 'S16'],
  [/(?:购买|下单|开通|注册|充值)/g, 'S17'],
  [/(?:客户端|软件|应用|工具端)/g, 'S18'],
  [/(?:性价比|划算|实惠|省钱|超值)/g, 'S19'],
];

function normalizeRaw(text) {
  return (text || '').toLowerCase().replace(/[^\u4e00-\u9fffa-z0-9]/g, '');
}

function normalizeStrictSegments(text) {
  const replaced = (text || '').replace(STRICT_FACTUAL_RE, '|');
  return replaced
    .toLowerCase()
    .split('|')
    .map((seg) => seg.replace(/[^\u4e00-\u9fffa-z0-9]/g, ''))
    .filter((seg) => seg.length >= 8);
}

function canonicalizeForSynonymAudit(text) {
  let out = (text || '').replace(STRICT_FACTUAL_RE, ' ').toLowerCase();
  for (const [re, token] of SYNONYM_MAP) {
    out = out.replace(re, token);
  }
  out = out.replace(/(?:来说|而言|的话|以及|或者|并且|而且|能够|可以|进行|提供|使用|方面|情况|问题|用户)/g, '');
  return out.replace(/[^\u4e00-\u9fffa-z0-9]/g, '');
}

function getShingles(str, k) {
  const set = new Set();
  if (str.length < k) return set;
  for (let i = 0; i <= str.length - k; i++) {
    set.add(str.slice(i, i + k));
  }
  return set;
}

function getStrictShingles(text, k) {
  const set = new Set();
  for (const seg of normalizeStrictSegments(text)) {
    if (seg.length < k) continue;
    for (let i = 0; i <= seg.length - k; i++) {
      set.add(seg.slice(i, i + k));
    }
  }
  return set;
}

function jaccardSet(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

function stripTitleBrandSuffix(title) {
  const s = (title || '').trim();
  const suffixMatch = s.match(/^(.*)\s+[—\-|·]\s+([^—\-|·]{2,28})$/);
  if (suffixMatch && suffixMatch[1].trim().length >= 8) {
    return suffixMatch[1].trim();
  }
  const prefixMatch = s.match(/^([^—\-|·]{2,18})\s+[—\-|·]\s+(.{8,})$/);
  if (prefixMatch) {
    return prefixMatch[2].trim();
  }
  return s;
}

function extractArticleText(article) {
  const parts = [
    article.title,
    article.metaDescription,
    article.aeoDirectAnswer,
    ...article.keyTakeaways,
  ];
  if (article.comparisonTable) {
    parts.push(article.comparisonTable.caption);
    parts.push(...article.comparisonTable.columns);
    for (const row of article.comparisonTable.rows) {
      parts.push(...row);
    }
  }
  for (const sec of article.sections) {
    parts.push(sec.heading);
    parts.push(...sec.paragraphs);
    if (sec.bullets) parts.push(...sec.bullets);
  }
  for (const link of article.internalLinks) {
    parts.push(link.label, link.note);
  }
  for (const faq of article.faqs) {
    parts.push(faq.q, faq.a);
  }
  return parts.join(' ');
}

function resolveTargetFiles(argv) {
  const explicitPaths = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--files=')) {
      const list = arg.slice('--files='.length).split(',').map((s) => s.trim()).filter(Boolean);
      explicitPaths.push(...list);
    } else if (arg === '--files' && argv[i + 1]) {
      const list = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
      explicitPaths.push(...list);
    } else if (!arg.startsWith('-')) {
      explicitPaths.push(arg);
    }
  }

  if (explicitPaths.length > 0) {
    return explicitPaths.map((p) => (path.isAbsolute(p) ? p : path.resolve(PROJECT_ROOT, p)));
  }

  if (!fs.existsSync(ARTICLES_DIR)) {
    return [];
  }
  return fs
    .readdirSync(ARTICLES_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => path.join(ARTICLES_DIR, name));
}

function main() {
  const targetFiles = resolveTargetFiles(process.argv.slice(2));
  if (targetFiles.length === 0) {
    console.log('check-articles-local: No article JSON files found in src/data/articles/. Nothing to verify.');
    process.exit(0);
  }

  if (!fs.existsSync(CORPUS_PATH)) {
    console.error(`Missing ${CORPUS_PATH}. Run npm run qa:baseline first.`);
    process.exit(1);
  }

  const banned15Pattern = new RegExp(['(?:环球梯[^。\\n]{0,40}15', '\\s*元|15', '\\s*元[^。\\n]{0,40}环球梯|\\b15', '元\\b|¥\\s*15\\b|￥\\s*15\\b)'].join(''), 'gi');
  const frontendForbiddenRe = new RegExp(['\\b(?:rss|sitemap)\\b|RSS订阅|网站地图|站点地图|@ace', '668811'].join(''), 'gi');
  const bannedNegativeAuditRe = /(?:待核实|尚未核实|资料缺失|证据不足|未知|不确定|尚未确认|信息不完整|无法确认|待验证|内部审核中|跑路|已跑路|老板跑路|诈骗|黑心机场|全线崩溃|割韭菜|圈钱骗局)/g;
  const unverifiedMetricsRe = /(?:\d+(?:\.\d+)?\s*(?:Mbps|Gbps|MB\/s|KB\/s|\bms\b|毫秒)|(?:拥有|提供|部署|多达|超过|约|含|共)?\s*\d+\s*[+＋个条座台]?\s*(?:节点|专线节点|地区节点|国家节点|服务器节点))/gi;

  const articles = [];
  const globalErrors = [];
  const seenIds = new Map();
  const seenSlugs = new Map();
  const seenTitles = new Map();
  const seenSeoTitles = new Map();
  const seenKeywords = new Map();
  const seenFaqQuestions = new Map();

  for (const filePath of targetFiles) {
    const relPath = path.relative(PROJECT_ROOT, filePath).replace(/\\/g, '/');
    if (!fs.existsSync(filePath)) {
      globalErrors.push(`Missing file: ${relPath}`);
      continue;
    }

    let rawJson;
    try {
      rawJson = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (err) {
      globalErrors.push(`Invalid JSON in ${relPath}: ${err.message}`);
      continue;
    }

    const parsedShard = ArticleShardSchema.safeParse(rawJson);
    if (!parsedShard.success) {
      for (const issue of parsedShard.error.issues) {
        globalErrors.push(`Schema error in ${relPath} [${issue.path.join('.')}]: ${issue.message}`);
      }
      continue;
    }

    for (const art of parsedShard.data.articles) {
      const fullText = `${art.seoTitle} ${extractArticleText(art)}`;
      const structuralErrors = [];

      if (seenIds.has(art.id)) {
        structuralErrors.push(`Duplicate id "${art.id}" (already in ${seenIds.get(art.id)})`);
      } else {
        seenIds.set(art.id, relPath);
      }

      if (seenSlugs.has(art.slug)) {
        structuralErrors.push(`Duplicate slug "${art.slug}" (already in ${seenSlugs.get(art.slug)})`);
      } else {
        seenSlugs.set(art.slug, relPath);
      }

      const normTitle = normalizeRaw(art.title);
      if (seenTitles.has(normTitle)) {
        structuralErrors.push(`Duplicate title "${art.title}" (already in ${seenTitles.get(normTitle)})`);
      } else {
        seenTitles.set(normTitle, art.id);
      }

      const normSeoTitle = normalizeRaw(art.seoTitle);
      if (seenSeoTitles.has(normSeoTitle)) {
        structuralErrors.push(`Duplicate seoTitle "${art.seoTitle}" (already in ${seenSeoTitles.get(normSeoTitle)})`);
      } else {
        seenSeoTitles.set(normSeoTitle, art.id);
      }

      const normKw = normalizeRaw(art.primaryKeyword);
      if (seenKeywords.has(normKw)) {
        structuralErrors.push(`Duplicate primaryKeyword "${art.primaryKeyword}" (already in ${seenKeywords.get(normKw)})`);
      } else {
        seenKeywords.set(normKw, art.id);
      }

      for (const slug of art.relatedBrands) {
        if (!validBrandSlugs.has(slug)) {
          structuralErrors.push(`Unknown relatedBrand slug "${slug}"`);
        }
      }

      for (const faq of art.faqs) {
        const nq = normalizeRaw(faq.q);
        if (seenFaqQuestions.has(nq)) {
          structuralErrors.push(`Duplicate FAQ question "${faq.q}" (already in ${seenFaqQuestions.get(nq)})`);
        } else {
          seenFaqQuestions.set(nq, art.id);
        }
      }

      const hit15 = fullText.match(banned15Pattern);
      if (hit15) structuralErrors.push(`Banned 15-CNY Huanqiuti plan hit: ${hit15.slice(0, 3).join(', ')}`);

      const hitRedline = fullText.match(frontendForbiddenRe);
      if (hitRedline) structuralErrors.push(`Forbidden redline hit (forbidden-TG/RSS/Sitemap): ${hitRedline.slice(0, 3).join(', ')}`);

      const hitNeg = fullText.match(bannedNegativeAuditRe);
      if (hitNeg) structuralErrors.push(`Banned negative audit word hit: ${hitNeg.slice(0, 3).join(', ')}`);

      const hitMetric = fullText.match(unverifiedMetricsRe);
      if (hitMetric) structuralErrors.push(`Unverified Mbps/ms/node-count hit: ${hitMetric.slice(0, 3).join(', ')}`);

      const mainText = extractArticleText(art);
      const cleanShingles = getStrictShingles(mainText, 8);
      const clean25Shingles = getStrictShingles(mainText, 25);
      const syn8Shingles = getShingles(canonicalizeForSynonymAudit(mainText), 8);

      const titleVariants = [];
      const seenVar = new Set();
      for (const t of [art.title, art.seoTitle]) {
        const core = normalizeRaw(stripTitleBrandSuffix(t));
        const rawT = normalizeRaw(t);
        if (core.length >= 6 && !seenVar.has(core)) {
          seenVar.add(core);
          titleVariants.push({ raw: t, rawNorm: rawT, coreNorm: core, biGrams: getShingles(core, 2) });
        }
      }

      const faqItems = art.faqs.map((f) => {
        const nq = normalizeRaw(f.q);
        const qStrict = normalizeStrictSegments(f.q).join('');
        return {
          q: f.q,
          normQ: nq,
          biGrams: getShingles(qStrict || nq, 2),
        };
      });

      articles.push({
        file: relPath,
        id: art.id,
        slug: art.slug,
        title: art.title,
        seoTitle: art.seoTitle,
        structuralErrors,
        cleanShingles,
        clean25Shingles,
        syn8Shingles,
        titleVariants,
        faqItems,
        histCleanMatched: new Set(),
        histSynMatched: new Set(),
        histVerbatim25Hits: new Map(),
        histTitleDupHits: new Set(),
        histFaqDupHits: new Set(),
        selfCleanMatched: new Set(),
        selfSynMatched: new Set(),
        selfVerbatim25Hits: new Map(),
        selfTitleDupHits: new Set(),
        selfFaqDupHits: new Set(),
      });
    }
  }

  if (articles.length === 0) {
    for (const err of globalErrors) console.error(`ERROR: ${err}`);
    console.error('check-articles-local: 0 valid articles loaded.');
    process.exit(1);
  }

  // Build inverted indices across checked articles for fast 41-site streaming & cross-article check
  const gramToArticles = new Map();
  const gram25ToArticles = new Map();
  const synToArticles = new Map();
  const titleNormToArticles = new Map();
  const faqNormToArticles = new Map();

  for (let idx = 0; idx < articles.length; idx++) {
    const a = articles[idx];
    for (const g of a.cleanShingles) {
      let s = gramToArticles.get(g);
      if (!s) {
        s = [];
        gramToArticles.set(g, s);
      }
      s.push(idx);
    }
    for (const g25 of a.clean25Shingles) {
      let s = gram25ToArticles.get(g25);
      if (!s) {
        s = [];
        gram25ToArticles.set(g25, s);
      }
      s.push(idx);
    }
    for (const sg of a.syn8Shingles) {
      let s = synToArticles.get(sg);
      if (!s) {
        s = [];
        synToArticles.set(sg, s);
      }
      s.push(idx);
    }
    for (const tv of a.titleVariants) {
      if (tv.rawNorm) {
        let s = titleNormToArticles.get(tv.rawNorm);
        if (!s) {
          s = [];
          titleNormToArticles.set(tv.rawNorm, s);
        }
        s.push({ idx, raw: tv.raw });
      }
    }
    for (const fi of a.faqItems) {
      if (fi.normQ) {
        let s = faqNormToArticles.get(fi.normQ);
        if (!s) {
          s = [];
          faqNormToArticles.set(fi.normQ, s);
        }
        s.push({ idx, q: fi.q });
      }
    }
  }

  // Cross-article self-overlap check (i vs j !== i)
  for (let i = 0; i < articles.length; i++) {
    const a = articles[i];
    for (const g of a.cleanShingles) {
      const holders = gramToArticles.get(g);
      if (holders && holders.some((j) => j !== i)) {
        a.selfCleanMatched.add(g);
      }
    }
    for (const g25 of a.clean25Shingles) {
      const holders = gram25ToArticles.get(g25);
      if (holders) {
        const other = holders.find((j) => j !== i);
        if (other !== undefined && !a.selfVerbatim25Hits.has(g25)) {
          a.selfVerbatim25Hits.set(g25, articles[other].id);
        }
      }
    }
    for (const sg of a.syn8Shingles) {
      const holders = synToArticles.get(sg);
      if (holders && holders.some((j) => j !== i)) {
        a.selfSynMatched.add(sg);
      }
    }
    for (let j = i + 1; j < articles.length; j++) {
      const b = articles[j];
      for (const tva of a.titleVariants) {
        for (const tvb of b.titleVariants) {
          const jac = jaccardSet(tva.biGrams, tvb.biGrams);
          if (tva.rawNorm === tvb.rawNorm || jac >= 0.78) {
            a.selfTitleDupHits.add(`${b.id}(${jac.toFixed(2)})`);
            b.selfTitleDupHits.add(`${a.id}(${jac.toFixed(2)})`);
          }
        }
      }
      for (const fa of a.faqItems) {
        for (const fb of b.faqItems) {
          const jac = jaccardSet(fa.biGrams, fb.biGrams);
          if (fa.normQ === fb.normQ || jac >= 0.72) {
            a.selfFaqDupHits.add(`${b.id}:${fa.q.slice(0, 18)}(${jac.toFixed(2)})`);
            b.selfFaqDupHits.add(`${a.id}:${fb.q.slice(0, 18)}(${jac.toFixed(2)})`);
          }
        }
      }
    }
  }

  // Stream all 41 historical sites page-by-page
  const corpus = JSON.parse(fs.readFileSync(CORPUS_PATH, 'utf8'));
  const siteCount = (corpus.sites || []).length;

  for (const site of corpus.sites || []) {
    for (const p of site.pages || []) {
      const histTitleRaw = normalizeRaw(p.title);
      if (histTitleRaw && titleNormToArticles.has(histTitleRaw)) {
        for (const hit of titleNormToArticles.get(histTitleRaw)) {
          articles[hit.idx].histTitleDupHits.add(`exact:${site.name}${p.url}`);
        }
      }

      const histCore = normalizeRaw(stripTitleBrandSuffix(p.title));
      if (histCore.length >= 6) {
        const histCoreBi = getShingles(histCore, 2);
        for (const a of articles) {
          for (const tv of a.titleVariants) {
            const jac = jaccardSet(tv.biGrams, histCoreBi);
            if (jac >= 0.78) {
              a.histTitleDupHits.add(`near(${jac.toFixed(2)}):${site.name}${p.url}`);
            }
          }
        }
      }

      for (const f of p.faqs || []) {
        const nq = normalizeRaw(f.q);
        if (nq && faqNormToArticles.has(nq)) {
          for (const hit of faqNormToArticles.get(nq)) {
            articles[hit.idx].histFaqDupHits.add(`exact:${site.name}:${hit.q.slice(0, 18)}`);
          }
        }
        const qStrict = normalizeStrictSegments(f.q).join('');
        if ((qStrict || nq).length >= 10) {
          const histFaqBi = getShingles(qStrict || nq, 2);
          for (const a of articles) {
            for (const fi of a.faqItems) {
              if (fi.normQ === nq) continue;
              const jac = jaccardSet(fi.biGrams, histFaqBi);
              if (jac >= 0.72) {
                a.histFaqDupHits.add(`near(${jac.toFixed(2)}):${site.name}:${fi.q.slice(0, 18)}`);
              }
            }
          }
        }
      }

      for (const seg of normalizeStrictSegments(p.mainText)) {
        if (seg.length >= 8) {
          for (let i = 0; i <= seg.length - 8; i++) {
            const g = seg.slice(i, i + 8);
            const holders = gramToArticles.get(g);
            if (holders) {
              for (const idx of holders) articles[idx].histCleanMatched.add(g);
            }
          }
        }
        if (seg.length >= 25) {
          for (let i = 0; i <= seg.length - 25; i++) {
            const g25 = seg.slice(i, i + 25);
            const holders25 = gram25ToArticles.get(g25);
            if (holders25) {
              for (const idx of holders25) {
                if (!articles[idx].histVerbatim25Hits.has(g25)) {
                  articles[idx].histVerbatim25Hits.set(g25, `${site.name}${p.url}`);
                }
              }
            }
          }
        }
      }

      const histSyn = canonicalizeForSynonymAudit(p.mainText);
      if (histSyn.length >= 8) {
        for (let i = 0; i <= histSyn.length - 8; i++) {
          const sg = histSyn.slice(i, i + 8);
          const holdersSyn = synToArticles.get(sg);
          if (holdersSyn) {
            for (const idx of holdersSyn) articles[idx].histSynMatched.add(sg);
          }
        }
      }
    }
  }

  let allPassed = globalErrors.length === 0;
  for (const err of globalErrors) {
    console.error(`GLOBAL ERROR: ${err}`);
  }

  console.log(`Checked ${articles.length} article(s) across ${targetFiles.length} file(s) vs ${siteCount} historical sites:`);
  for (const a of articles) {
    const strictCleanPct = a.cleanShingles.size
      ? Number(((a.histCleanMatched.size / a.cleanShingles.size) * 100).toFixed(2))
      : 0;
    const synonymSwapPct = a.syn8Shingles.size
      ? Number(((a.histSynMatched.size / a.syn8Shingles.size) * 100).toFixed(2))
      : 0;
    const verbatim25Count = a.histVerbatim25Hits.size;
    const titleNearDupCount = a.histTitleDupHits.size;
    const faqNearDupCount = a.histFaqDupHits.size;

    const selfStrictCleanPct = a.cleanShingles.size
      ? Number(((a.selfCleanMatched.size / a.cleanShingles.size) * 100).toFixed(2))
      : 0;
    const selfSynonymSwapPct = a.syn8Shingles.size
      ? Number(((a.selfSynMatched.size / a.syn8Shingles.size) * 100).toFixed(2))
      : 0;
    const selfVerbatim25Count = a.selfVerbatim25Hits.size;
    const selfTitleNearDupCount = a.selfTitleDupHits.size;
    const selfFaqNearDupCount = a.selfFaqDupHits.size;

    const articlePassed =
      a.structuralErrors.length === 0 &&
      strictCleanPct <= 5.0 &&
      synonymSwapPct <= 5.0 &&
      verbatim25Count === 0 &&
      titleNearDupCount === 0 &&
      faqNearDupCount === 0 &&
      selfStrictCleanPct <= 5.0 &&
      selfSynonymSwapPct <= 5.0 &&
      selfVerbatim25Count === 0 &&
      selfTitleNearDupCount === 0 &&
      selfFaqNearDupCount === 0;

    if (!articlePassed) allPassed = false;

    const status = articlePassed ? 'PASS' : 'FAIL';
    console.log(
      `  [${status}] ${a.id} (${a.slug}) | hist: strictCleanPct=${strictCleanPct}% synonymSwapPct=${synonymSwapPct}% verbatim25Count=${verbatim25Count} titleNearDupCount=${titleNearDupCount} faqNearDupCount=${faqNearDupCount} | self: strictCleanPct=${selfStrictCleanPct}% synonymSwapPct=${selfSynonymSwapPct}% verbatim25Count=${selfVerbatim25Count} titleNearDupCount=${selfTitleNearDupCount} faqNearDupCount=${selfFaqNearDupCount}`
    );

    if (!articlePassed) {
      for (const e of a.structuralErrors) console.log(`    - structural/redline: ${e}`);
      if (strictCleanPct > 5.0) {
        console.log(`    - hist strict samples: ${[...a.histCleanMatched].slice(0, 4).join(', ')}`);
      }
      if (verbatim25Count > 0) {
        const [snip, src] = [...a.histVerbatim25Hits.entries()][0];
        console.log(`    - hist verbatim25: "${snip}" (${src})`);
      }
      if (titleNearDupCount > 0) {
        console.log(`    - hist title near-dup: ${[...a.histTitleDupHits].slice(0, 3).join(', ')}`);
      }
      if (faqNearDupCount > 0) {
        console.log(`    - hist faq near-dup: ${[...a.histFaqDupHits].slice(0, 3).join(', ')}`);
      }
      if (selfStrictCleanPct > 5.0) {
        console.log(`    - self strict samples: ${[...a.selfCleanMatched].slice(0, 4).join(', ')}`);
      }
      if (selfVerbatim25Count > 0) {
        const [snip, otherId] = [...a.selfVerbatim25Hits.entries()][0];
        console.log(`    - self verbatim25: "${snip}" (shared with ${otherId})`);
      }
      if (selfTitleNearDupCount > 0) {
        console.log(`    - self title near-dup: ${[...a.selfTitleDupHits].slice(0, 3).join(', ')}`);
      }
      if (selfFaqNearDupCount > 0) {
        console.log(`    - self faq near-dup: ${[...a.selfFaqDupHits].slice(0, 3).join(', ')}`);
      }
    }
  }

  console.log(`check-articles-local: ${allPassed ? 'PASS' : 'FAIL'}`);
  process.exit(allPassed ? 0 : 1);
}

main();
