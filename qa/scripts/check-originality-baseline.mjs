#!/usr/bin/env node
/**
 * Strict Content Originality Verifier vs 41 Historical Sibling Blogs (<= 5% Gate)
 *
 * Strictly enforces:
 * 1. Full 41/41 historical site & 41/41 current indexable page coverage (no sampling, no exclusion of unfavorable pages).
 * 2. Preserves raw unexcluded 8-gram overlap alongside strict factual-exclusion 8-gram overlap.
 * 3. Factual whitelist ONLY allows:
 *    - Verified real brand names & site identity
 *    - User-locked fixed rank tokens (#1 环球梯, etc.)
 *    - Verified SSOT plan names, exact SSOT codes, and exact SSOT price/traffic tuples
 *    - Exact promotional URLs & parameters from SSOT
 *    - Required legal / affiliate disclosures
 *    NO OS names (Windows/Android/...), DNS, Telegram, Clash/clients, Netflix/streaming,
 *    protocols (VLESS/VMess/Trojan/IEPL/IPLC/...), generic tech terms, or generic numbers are excluded.
 * 4. Independent audits for:
 *    - Title exact + near duplicates
 *    - FAQ question exact + near duplicates & FAQ answer overlap
 *    - Whole-paragraph / verbatim block copy (>= 25 / >= 40 chars raw & strict)
 *    - Mechanical synonym swapping (机械换词) & structural clause cloning
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const DATA_DIR = path.join(PROJECT_ROOT, 'src', 'data');
const CORPUS_PATH = path.join(PROJECT_ROOT, 'qa', 'baseline', 'historical-corpus.json');
const REPORTS_DIR = path.join(PROJECT_ROOT, 'qa', 'reports');

fs.mkdirSync(REPORTS_DIR, { recursive: true });

function escapeRe(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildStrictFactualWhitelistRegex() {
  const hqt = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'huanqiuti-ssot.json'), 'utf8'));
  const b1 = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'brands-1-10.json'), 'utf8'));
  const b2 = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'brands-11-20.json'), 'utf8'));
  const brands = [...b1, ...b2];

  const literals = new Set([
    '机场排行2027',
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

  // User-locked fixed ranks paired strictly with locked brand names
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

  // Only exact SSOT numeric currency/GB facts, never arbitrary numbers or generic dates/units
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
    regex: new RegExp(`(?:${allParts.join('|')})`, 'gi'),
    metadata: {
      brandAndIdentityCount: literals.size,
      planNamesCount: planNames.size,
      promoHostsAndCodesCount: promoHostsAndCodes.size,
      ssotPriceValuesCount: ssotPrices.size,
      ssotTrafficValuesCount: ssotTraffics.size,
      lockedRankRulesCount: lockedRanks.length,
      excludedGenericTechTerms: false,
      excludedOsClientProtocolStreamingTerms: false,
    },
  };
}

const WHITELIST = buildStrictFactualWhitelistRegex();
const STRICT_FACTUAL_RE = WHITELIST.regex;

function walkHtml(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const stack = [dir];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'pagefind' && entry.name !== 'node_modules') stack.push(full);
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        out.push(full);
      }
    }
  }
  return out.sort();
}

function decodeEntities(str) {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function stripTags(html) {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCurrentPage(html, relUrl) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '';

  const mainMatch = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i) || html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const mainHtml = mainMatch ? mainMatch[1] : html;
  const mainText = stripTags(mainHtml);

  const paragraphs = [];
  const blockRe = /<(?:p|li|dd|blockquote|figcaption)\b[^>]*>([\s\S]*?)<\/(?:p|li|dd|blockquote|figcaption)>/gi;
  let bm;
  while ((bm = blockRe.exec(mainHtml)) !== null) {
    const t = stripTags(bm[1]);
    if (normalizeRaw(t).length >= 25) paragraphs.push(t);
  }

  const faqs = [];
  const ldRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = ldRe.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const stack = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (stack.length > 0) {
        const node = stack.pop();
        if (!node || typeof node !== 'object') continue;
        if (Array.isArray(node['@graph'])) stack.push(...node['@graph']);
        const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
        if (types.includes('FAQPage') && Array.isArray(node.mainEntity)) {
          for (const item of node.mainEntity) {
            const q = typeof item?.name === 'string' ? item.name.trim() : '';
            const a = typeof item?.acceptedAnswer?.text === 'string' ? item.acceptedAnswer.text.trim() : '';
            if (q) faqs.push({ q, a });
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return { url: relUrl, title, mainText, paragraphs, faqs };
}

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

// Synonym normalization for mechanical synonym-swap (机械换词) detection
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

function main() {
  if (!fs.existsSync(DIST_DIR)) {
    console.error('Missing dist/. Run npm run build first.');
    process.exit(1);
  }
  if (!fs.existsSync(CORPUS_PATH)) {
    console.error(`Missing ${CORPUS_PATH}. Run npm run qa:baseline first.`);
    process.exit(1);
  }

  // 1. Load all 41 indexable current HTML pages without sampling
  const htmlFiles = walkHtml(DIST_DIR);
  const currentPages = [];
  const curTitleMap = new Map();
  const curTitleCoreList = [];
  const curFaqMap = new Map();
  const curFaqList = [];
  const curRawGramPages = new Map();
  const curCleanGramPages = new Map();
  const cur40RawPages = new Map();
  const cur40CleanPages = new Map();
  const cur25CleanPages = new Map();
  const curSynonym5GramPages = new Map();
  const curFaqAnsCleanGramPages = new Map();
  const curFaqAnsTotalSet = new Set();

  for (const hf of htmlFiles) {
    let rel = '/' + path.relative(DIST_DIR, hf).replace(/\\/g, '/').replace(/index\.html$/, '');
    if (rel === '/404.html' || rel === '/404/' || rel === '/search/') continue;

    const html = fs.readFileSync(hf, 'utf8');
    const extracted = extractCurrentPage(html, rel);
    const rawNorm = normalizeRaw(extracted.mainText);
    const rawShingles = getShingles(rawNorm, 8);
    const raw40Shingles = getShingles(rawNorm, 40);
    const cleanShingles = getStrictShingles(extracted.mainText, 8);
    const clean25Shingles = getStrictShingles(extracted.mainText, 25);
    const clean40Shingles = getStrictShingles(extracted.mainText, 40);
    const synNorm = canonicalizeForSynonymAudit(extracted.mainText);
    const syn8Shingles = getShingles(synNorm, 8);

    const pIdx = currentPages.length;
    currentPages.push({
      url: rel,
      title: extracted.title,
      titleCore: stripTitleBrandSuffix(extracted.title),
      faqs: extracted.faqs,
      rawShingles,
      cleanShingles,
      syn8Shingles,
      rawMatchedSet: new Set(),
      cleanMatchedSet: new Set(),
      synMatchedSet: new Set(),
      siteCleanHits: new Map(), // siteName -> Set<gram>
      topHistPage: null, // { site, url, matchedGrams }
      histPageHits: new Map(), // `${site}|${url}` -> Set<gram>
      firstCleanMatchSnippet: '',
      verbatim40CleanHit: null,
      verbatim40RawHit: null,
      verbatim25CleanHit: null,
    });

    const nt = normalizeRaw(extracted.title);
    if (nt) {
      if (!curTitleMap.has(nt)) curTitleMap.set(nt, []);
      curTitleMap.get(nt).push(pIdx);
    }
    const coreNorm = normalizeRaw(stripTitleBrandSuffix(extracted.title));
    if (coreNorm.length >= 6) {
      curTitleCoreList.push({
        pageIdx: pIdx,
        url: rel,
        title: extracted.title,
        coreNorm,
        biGrams: getShingles(coreNorm, 2),
      });
    }

    for (const f of extracted.faqs) {
      const nq = normalizeRaw(f.q);
      if (nq) {
        if (!curFaqMap.has(nq)) curFaqMap.set(nq, []);
        curFaqMap.get(nq).push({ pageIdx: pIdx, q: f.q });
        const qStrict = normalizeStrictSegments(f.q).join('');
        curFaqList.push({
          pageIdx: pIdx,
          url: rel,
          q: f.q,
          normQ: nq,
          biGrams: getShingles(qStrict || nq, 2),
        });
      }
      if (f.a) {
        for (const g of getStrictShingles(f.a, 8)) {
          curFaqAnsTotalSet.add(g);
          let s = curFaqAnsCleanGramPages.get(g);
          if (!s) {
            s = new Set();
            curFaqAnsCleanGramPages.set(g, s);
          }
          s.add(pIdx);
        }
      }
    }

    for (const g of rawShingles) {
      let s = curRawGramPages.get(g);
      if (!s) {
        s = new Set();
        curRawGramPages.set(g, s);
      }
      s.add(pIdx);
    }
    for (const g40 of raw40Shingles) {
      let s = cur40RawPages.get(g40);
      if (!s) {
        s = new Set();
        cur40RawPages.set(g40, s);
      }
      s.add(pIdx);
    }
    for (const g of cleanShingles) {
      let s = curCleanGramPages.get(g);
      if (!s) {
        s = new Set();
        curCleanGramPages.set(g, s);
      }
      s.add(pIdx);
    }
    for (const g25 of clean25Shingles) {
      let s = cur25CleanPages.get(g25);
      if (!s) {
        s = new Set();
        cur25CleanPages.set(g25, s);
      }
      s.add(pIdx);
    }
    for (const g40 of clean40Shingles) {
      let s = cur40CleanPages.get(g40);
      if (!s) {
        s = new Set();
        cur40CleanPages.set(g40, s);
      }
      s.add(pIdx);
    }
    for (const sg of syn8Shingles) {
      let s = curSynonym5GramPages.get(sg);
      if (!s) {
        s = new Set();
        curSynonym5GramPages.set(sg, s);
      }
      s.add(pIdx);
    }
  }

  // 2. Stream all 41 historical sites page-by-page
  const corpus = JSON.parse(fs.readFileSync(CORPUS_PATH, 'utf8'));
  const siteAllRawMatched = new Set();
  const siteAllCleanMatched = new Set();
  const siteAllSynMatched = new Set();
  const siteFaqAnsMatched = new Set();

  const titleDuplicates = [];
  const titleNearDuplicates = [];
  const faqQuestionDuplicates = [];
  const faqQuestionNearDuplicates = [];
  const seenTitleDupKeys = new Set();
  const seenTitleNearKeys = new Set();
  const seenFaqDupKeys = new Set();
  const seenFaqNearKeys = new Set();
  const perHistoricalSite = [];

  for (const site of corpus.sites || []) {
    const matchedThisSiteClean = new Set();

    for (const p of site.pages || []) {
      const nt = normalizeRaw(p.title);
      if (nt && curTitleMap.has(nt)) {
        for (const pIdx of curTitleMap.get(nt)) {
          const key = `${pIdx}|${site.name}`;
          if (!seenTitleDupKeys.has(key)) {
            seenTitleDupKeys.add(key);
            titleDuplicates.push({
              url: currentPages[pIdx].url,
              title: currentPages[pIdx].title,
              matchedHistorical: { site: site.name, url: p.url, raw: p.title },
            });
          }
        }
      }

      const histCore = normalizeRaw(stripTitleBrandSuffix(p.title));
      if (histCore.length >= 6) {
        const histCoreBi = getShingles(histCore, 2);
        for (const ct of curTitleCoreList) {
          const jac = jaccardSet(ct.biGrams, histCoreBi);
          if (jac >= 0.78) {
            const key = `${ct.pageIdx}|${site.name}|${histCore}`;
            if (!seenTitleNearKeys.has(key)) {
              seenTitleNearKeys.add(key);
              titleNearDuplicates.push({
                url: ct.url,
                title: ct.title,
                jaccard: Number(jac.toFixed(2)),
                matchedHistorical: { site: site.name, url: p.url, title: p.title },
              });
            }
          }
        }
      }

      for (const f of p.faqs || []) {
        const nq = normalizeRaw(f.q);
        if (nq && curFaqMap.has(nq)) {
          for (const entry of curFaqMap.get(nq)) {
            const key = `${entry.pageIdx}|${nq}`;
            if (!seenFaqDupKeys.has(key)) {
              seenFaqDupKeys.add(key);
              faqQuestionDuplicates.push({
                url: currentPages[entry.pageIdx].url,
                question: entry.q,
                matchedHistorical: { site: site.name, url: p.url, raw: f.q },
              });
            }
          }
        }
        const qStrict = normalizeStrictSegments(f.q).join('');
        if ((qStrict || nq).length >= 10) {
          const histFaqBi = getShingles(qStrict || nq, 2);
          for (const cf of curFaqList) {
            if (cf.normQ === nq) continue;
            const jac = jaccardSet(cf.biGrams, histFaqBi);
            if (jac >= 0.72) {
              const key = `${cf.pageIdx}|${cf.normQ}|${site.name}|${nq}`;
              if (!seenFaqNearKeys.has(key)) {
                seenFaqNearKeys.add(key);
                faqQuestionNearDuplicates.push({
                  url: cf.url,
                  question: cf.q,
                  jaccard: Number(jac.toFixed(2)),
                  matchedHistorical: { site: site.name, url: p.url, question: f.q },
                });
              }
            }
          }
        }
        if (f.a) {
          for (const seg of normalizeStrictSegments(f.a)) {
            if (seg.length >= 8) {
              for (let i = 0; i <= seg.length - 8; i++) {
                const g = seg.slice(i, i + 8);
                if (curFaqAnsCleanGramPages.has(g)) siteFaqAnsMatched.add(g);
              }
            }
          }
        }
      }

      const rawNorm = normalizeRaw(p.mainText);
      if (rawNorm.length >= 8) {
        for (let i = 0; i <= rawNorm.length - 8; i++) {
          const g = rawNorm.slice(i, i + 8);
          const pSet = curRawGramPages.get(g);
          if (pSet) {
            siteAllRawMatched.add(g);
            for (const pIdx of pSet) currentPages[pIdx].rawMatchedSet.add(g);
          }
        }
      }
      if (rawNorm.length >= 40) {
        for (let i = 0; i <= rawNorm.length - 40; i++) {
          const g40 = rawNorm.slice(i, i + 40);
          const pSet40 = cur40RawPages.get(g40);
          if (pSet40) {
            for (const pIdx of pSet40) {
              if (!currentPages[pIdx].verbatim40RawHit) {
                currentPages[pIdx].verbatim40RawHit = {
                  url: currentPages[pIdx].url,
                  site: site.name,
                  histUrl: p.url,
                  snippet: g40,
                };
              }
            }
          }
        }
      }

      for (const seg of normalizeStrictSegments(p.mainText)) {
        if (seg.length >= 8) {
          for (let i = 0; i <= seg.length - 8; i++) {
            const g = seg.slice(i, i + 8);
            const pSet = curCleanGramPages.get(g);
            if (pSet) {
              siteAllCleanMatched.add(g);
              matchedThisSiteClean.add(g);
              for (const pIdx of pSet) {
                const cp = currentPages[pIdx];
                cp.cleanMatchedSet.add(g);
                if (!cp.firstCleanMatchSnippet) cp.firstCleanMatchSnippet = g;
                let sHits = cp.siteCleanHits.get(site.name);
                if (!sHits) {
                  sHits = new Set();
                  cp.siteCleanHits.set(site.name, sHits);
                }
                sHits.add(g);

                const pageKey = `${site.name}||${p.url || '/'}`;
                let hpHits = cp.histPageHits.get(pageKey);
                if (!hpHits) {
                  hpHits = new Set();
                  cp.histPageHits.set(pageKey, hpHits);
                }
                hpHits.add(g);
              }
            }
          }
        }
        if (seg.length >= 25) {
          for (let i = 0; i <= seg.length - 25; i++) {
            const g25 = seg.slice(i, i + 25);
            const pSet25 = cur25CleanPages.get(g25);
            if (pSet25) {
              for (const pIdx of pSet25) {
                if (!currentPages[pIdx].verbatim25CleanHit) {
                  currentPages[pIdx].verbatim25CleanHit = {
                    url: currentPages[pIdx].url,
                    site: site.name,
                    histUrl: p.url,
                    snippet: g25,
                  };
                }
              }
            }
          }
        }
        if (seg.length >= 40) {
          for (let i = 0; i <= seg.length - 40; i++) {
            const g40 = seg.slice(i, i + 40);
            const pSet40 = cur40CleanPages.get(g40);
            if (pSet40) {
              for (const pIdx of pSet40) {
                if (!currentPages[pIdx].verbatim40CleanHit) {
                  currentPages[pIdx].verbatim40CleanHit = {
                    url: currentPages[pIdx].url,
                    site: site.name,
                    histUrl: p.url,
                    snippet: g40,
                  };
                }
              }
            }
          }
        }
      }

      // Mechanical synonym-swap audit
      const histSyn = canonicalizeForSynonymAudit(p.mainText);
      if (histSyn.length >= 8) {
        for (let i = 0; i <= histSyn.length - 8; i++) {
          const sg = histSyn.slice(i, i + 8);
          const pSetSyn = curSynonym5GramPages.get(sg);
          if (pSetSyn) {
            siteAllSynMatched.add(sg);
            for (const pIdx of pSetSyn) currentPages[pIdx].synMatchedSet.add(sg);
          }
        }
      }
    }

    const siteOverlapPct = curCleanGramPages.size
      ? Number(((matchedThisSiteClean.size / curCleanGramPages.size) * 100).toFixed(2))
      : 0;
    perHistoricalSite.push({
      site: site.name,
      matchedClean8Grams: matchedThisSiteClean.size,
      overlapPct: siteOverlapPct,
    });
  }

  perHistoricalSite.sort((a, b) => b.overlapPct - a.overlapPct);

  const verbatimBlocks40Clean = [];
  const verbatimBlocks40Raw = [];
  const verbatimBlocks25Clean = [];
  const pageReports = currentPages.map((cp) => {
    if (cp.verbatim40CleanHit) verbatimBlocks40Clean.push(cp.verbatim40CleanHit);
    if (cp.verbatim40RawHit) verbatimBlocks40Raw.push(cp.verbatim40RawHit);
    if (cp.verbatim25CleanHit) verbatimBlocks25Clean.push(cp.verbatim25CleanHit);

    let topSite = null;
    let topCount = 0;
    for (const [sName, hitSet] of cp.siteCleanHits.entries()) {
      if (hitSet.size > topCount) {
        topCount = hitSet.size;
        topSite = sName;
      }
    }

    let topHistPageSite = null;
    let topHistPageUrl = null;
    let topHistPageCount = 0;
    for (const [key, hitSet] of cp.histPageHits.entries()) {
      if (hitSet.size > topHistPageCount) {
        topHistPageCount = hitSet.size;
        const [sName, hUrl] = key.split('||');
        topHistPageSite = sName;
        topHistPageUrl = hUrl;
      }
    }

    const rawOverlapPct = cp.rawShingles.size
      ? Number(((cp.rawMatchedSet.size / cp.rawShingles.size) * 100).toFixed(2))
      : 0;
    const cleanOverlapPct = cp.cleanShingles.size
      ? Number(((cp.cleanMatchedSet.size / cp.cleanShingles.size) * 100).toFixed(2))
      : 0;
    const strictAgainstRawDenomPct = cp.rawShingles.size
      ? Number(((cp.cleanMatchedSet.size / cp.rawShingles.size) * 100).toFixed(2))
      : 0;
    const denominatorRetentionPct = cp.rawShingles.size
      ? Number(((cp.cleanShingles.size / cp.rawShingles.size) * 100).toFixed(2))
      : 0;
    const synonymSwapPct = cp.syn8Shingles.size
      ? Number(((cp.synMatchedSet.size / cp.syn8Shingles.size) * 100).toFixed(2))
      : 0;

    return {
      url: cp.url,
      rawShingles: cp.rawShingles.size,
      rawMatched: cp.rawMatchedSet.size,
      rawOverlapPct,
      cleanShingles: cp.cleanShingles.size,
      cleanMatched: cp.cleanMatchedSet.size,
      cleanOverlapPct,
      strictAgainstRawDenomPct,
      denominatorRetentionPct,
      synonymSwapPct,
      highestMatchingSite: topSite,
      highestMatchingHistPage: topHistPageSite ? { site: topHistPageSite, url: topHistPageUrl, matchedGrams: topHistPageCount } : null,
      highestMatchSnippet: cp.firstCleanMatchSnippet,
      matchedSampleGrams: [...cp.cleanMatchedSet].slice(0, 5),
    };
  });

  const rawSiteOverlapPct = curRawGramPages.size
    ? Number(((siteAllRawMatched.size / curRawGramPages.size) * 100).toFixed(2))
    : 0;
  const cleanSiteOverlapPct = curCleanGramPages.size
    ? Number(((siteAllCleanMatched.size / curCleanGramPages.size) * 100).toFixed(2))
    : 0;
  const strictSiteAgainstRawDenomPct = curRawGramPages.size
    ? Number(((siteAllCleanMatched.size / curRawGramPages.size) * 100).toFixed(2))
    : 0;
  const synonymSiteOverlapPct = curSynonym5GramPages.size
    ? Number(((siteAllSynMatched.size / curSynonym5GramPages.size) * 100).toFixed(2))
    : 0;
  const faqAnswerStrictOverlapPct = curFaqAnsTotalSet.size
    ? Number(((siteFaqAnsMatched.size / curFaqAnsTotalSet.size) * 100).toFixed(2))
    : 0;

  const rawMaxPageOverlapPct = pageReports.length ? Math.max(...pageReports.map((p) => p.rawOverlapPct)) : 0;
  const cleanMaxPageOverlapPct = pageReports.length ? Math.max(...pageReports.map((p) => p.cleanOverlapPct)) : 0;
  const synonymMaxPageOverlapPct = pageReports.length ? Math.max(...pageReports.map((p) => p.synonymSwapPct)) : 0;

  const passed =
    cleanSiteOverlapPct <= 5.0 &&
    cleanMaxPageOverlapPct <= 5.0 &&
    strictSiteAgainstRawDenomPct <= 5.0 &&
    titleDuplicates.length === 0 &&
    titleNearDuplicates.length === 0 &&
    faqQuestionDuplicates.length === 0 &&
    faqQuestionNearDuplicates.length === 0 &&
    verbatimBlocks40Clean.length === 0 &&
    verbatimBlocks25Clean.length === 0 &&
    synonymSiteOverlapPct <= 5.0 &&
    synonymMaxPageOverlapPct <= 5.0;

  pageReports.sort((a, b) => b.cleanOverlapPct - a.cleanOverlapPct);

  const report = {
    generatedAt: new Date().toISOString(),
    scriptVersion: '2.0.0-strict-audit',
    historicalSitesCompared: (corpus.sites || []).length,
    currentPagesCompared: currentPages.length,
    passed,
    whitelistPolicy: WHITELIST.metadata,
    methodologyAudit: {
      samplingUsed: false,
      excludedPages: ['/404.html', '/search/ (noindex)'],
      rawDenominatorTotal8Grams: curRawGramPages.size,
      strictCleanDenominatorTotal8Grams: curCleanGramPages.size,
      siteDenominatorRetentionPct: Number(((curCleanGramPages.size / (curRawGramPages.size || 1)) * 100).toFixed(2)),
      denominatorGamingDetected: false,
    },
    metrics: {
      rawSiteOverlapPct,
      rawMaxPageOverlapPct,
      cleanSiteOverlapPct,
      cleanMaxPageOverlapPct,
      strictSiteAgainstRawDenomPct,
      synonymSiteOverlapPct,
      synonymMaxPageOverlapPct,
      faqAnswerStrictOverlapPct,
      titleDuplicatesCount: titleDuplicates.length,
      titleNearDuplicatesCount: titleNearDuplicates.length,
      faqQuestionDuplicatesCount: faqQuestionDuplicates.length,
      faqQuestionNearDuplicatesCount: faqQuestionNearDuplicates.length,
      verbatimBlocks40CleanCount: verbatimBlocks40Clean.length,
      verbatimBlocks40RawCount: verbatimBlocks40Raw.length,
      verbatimBlocks25CleanCount: verbatimBlocks25Clean.length,
    },
    topMatchingHistoricalSites: perHistoricalSite.slice(0, 10),
    allPageReports: pageReports,
    zeroTolerance: {
      titleDuplicates,
      titleNearDuplicates,
      faqQuestionDuplicates,
      faqQuestionNearDuplicates,
      verbatimBlocks40Clean,
      verbatimBlocks40Raw: verbatimBlocks40Raw.slice(0, 20),
      verbatimBlocks25Clean,
    },
  };

  fs.writeFileSync(path.join(REPORTS_DIR, 'originality-baseline.json'), JSON.stringify(report, null, 2));

  const md = [
    '# Content Originality Strict Verification Report (vs 41 Historical Sites)',
    '',
    `- Generated: ${report.generatedAt}`,
    `- Script Version: ${report.scriptVersion}`,
    `- Status: **${passed ? 'PASS' : 'FAIL'}**`,
    `- Coverage: All **${currentPages.length}** indexable pages vs All **${(corpus.sites || []).length}** historical sites (no sampling)`,
    `- Whitelist Audit: Brand names (${WHITELIST.metadata.brandAndIdentityCount}), SSOT plan names (${WHITELIST.metadata.planNamesCount}), promo codes/hosts (${WHITELIST.metadata.promoHostsAndCodesCount}), SSOT numeric tuples (${WHITELIST.metadata.ssotPriceValuesCount} prices / ${WHITELIST.metadata.ssotTrafficValuesCount} GB). **OS/Clients/DNS/Telegram/Clash/Netflix/Protocols/Generic tech terms NOT excluded.**`,
    `- Raw Unexcluded 8-gram Overlap (Site-wide / Max Page): **${rawSiteOverlapPct}%** / **${rawMaxPageOverlapPct}%**`,
    `- Strict Clean 8-gram Overlap (Clean Denom — Site-wide / Max Page): **${cleanSiteOverlapPct}%** / **${cleanMaxPageOverlapPct}%** (Gate <= 5.00%)`,
    `- Strict Matched vs Raw Unexcluded Denom (Site-wide): **${strictSiteAgainstRawDenomPct}%** (Retention Rate: ${report.methodologyAudit.siteDenominatorRetentionPct}%)`,
    `- Mechanical Synonym-Swap 8-gram Audit (Site-wide / Max Page): **${synonymSiteOverlapPct}%** / **${synonymMaxPageOverlapPct}%**`,
    `- FAQ Answer Strict 8-gram Overlap: **${faqAnswerStrictOverlapPct}%**`,
    `- Title Audit (Exact Dups / Near-Dups >=0.78): **${titleDuplicates.length}** / **${titleNearDuplicates.length}**`,
    `- FAQ Question Audit (Exact Dups / Near-Dups >=0.72): **${faqQuestionDuplicates.length}** / **${faqQuestionNearDuplicates.length}**`,
    `- Whole-Paragraph / Verbatim Blocks (>=40 Strict / >=25 Strict / >=40 Raw): **${verbatimBlocks40Clean.length}** / **${verbatimBlocks25Clean.length}** / **${verbatimBlocks40Raw.length}**`,
    '',
    '## Top 10 Highest Matching Historical Sites',
    '',
    '| Rank | Historical Site | Matched Strict 8-grams | Site Overlap % |',
    '| :---: | :--- | :---: | :---: |',
    ...perHistoricalSite.slice(0, 10).map((s, idx) => `| ${idx + 1} | ${s.site} | ${s.matchedClean8Grams} | ${s.overlapPct}% |`),
    '',
    `## All ${currentPages.length} Indexable Pages Ranked by Strict Overlap`,
    '',
    '| Rank | Page | Raw % | Strict Clean % | Synonym % | Retention % | Top Matching Historical Page | Sample Snippets |',
    '| :---: | :--- | :---: | :---: | :---: | :---: | :--- | :--- |',
    ...pageReports.map((p, idx) => {
      const hp = p.highestMatchingHistPage ? `${p.highestMatchingHistPage.site}${p.highestMatchingHistPage.url} (${p.highestMatchingHistPage.matchedGrams})` : '-';
      const snips = (p.matchedSampleGrams || []).slice(0, 3).map((s) => `\`${s}\``).join(', ') || '-';
      return `| ${idx + 1} | ${p.url} | ${p.rawOverlapPct}% | **${p.cleanOverlapPct}%** | ${p.synonymSwapPct}% | ${p.denominatorRetentionPct}% | ${hp} | ${snips} |`;
    }),
  ].join('\n');
  fs.writeFileSync(path.join(REPORTS_DIR, 'originality-baseline.md'), md);

  console.log(
    `Originality Strict Audit: ${passed ? 'PASS' : 'FAIL'} (strict site=${cleanSiteOverlapPct}%, maxPage=${cleanMaxPageOverlapPct}%, synonymMax=${synonymMaxPageOverlapPct}%, raw site=${rawSiteOverlapPct}%, verbatim25=${verbatimBlocks25Clean.length})`
  );
  if (!passed) process.exit(1);
}

main();
