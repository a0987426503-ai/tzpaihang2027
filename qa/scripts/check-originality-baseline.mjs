#!/usr/bin/env node
/**
 * Streaming Content Originality Verifier vs 41 Historical Sibling Blogs (<= 5% Gate)
 * Losslessly indexes current dist/ (~41 pages) and streams 41 historical sites one by one
 * to avoid V8 heap OOM while keeping 100% exact 8-gram & 40-gram coverage.
 * Outputs:
 *   qa/reports/originality-baseline.json
 *   qa/reports/originality-baseline.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const CORPUS_PATH = path.join(PROJECT_ROOT, 'qa', 'baseline', 'historical-corpus.json');
const REPORTS_DIR = path.join(PROJECT_ROOT, 'qa', 'reports');

fs.mkdirSync(REPORTS_DIR, { recursive: true });

const FACTUAL_EXCLUSION_RE =
  /(?:https?:\/\/[^\s]+|@swbl1100|tizipaihang2027\.click|gscloud\.icu|机场排行2027|环球梯|大佬云|云界线|神行加速|榴莲云|闪电鼠|闪跃|极连云|光速云|光年梯|梯子云|可信云|浪网|暮光加速|快狸|边缘节点|飞V|速界|隐形人|灵动云|环球学生套餐|环球轻享|环球畅游|环球进阶|环球尊享|环球极客|环球备用包|环球随行包|环球灵活包|环球海量包|凌云[·.]?基础版|御云[·.]?高级版|闲云[·.]?随心包|悠云[·.]?长享包|微光\s*Mini|闪动\s*Flicker|飞跃\s*Leap|瞬移\s*Teleport|跃迁\s*Warp|一次性不限时流量包|HQ66|dly88|yjx888|sx0077|ll88|sds88|shanyue|JLY888|AMM|GNT80|kxy80|kl888|xk808|sujie888|j5VBUvw0|Iz1GlCVa|6Y9vSMcc|MsZP3u7G|iDcKeUkn|6tQ7zHUc|bXTk7wDp|jwCMOvQO|E0h6nk90|PQhPFDhO|Sp0UiVhB|sFKkfEYs|eX0eW9FH|JSEqkYiV|e0cAmK7F|mLLL6h6F|gpjPGyNB|kcoensXG|eoNgb3g7|RpGCuoDH|shadowsocks|hysteria2|shadowrocket|quantumult\s*x?|sing-box|nekobox|v2rayn|v2rayng|flclash|mihomo|stash|clash\s*verge\s*rev|clash\s*meta|clash\s*mi|openclash|hiddify|karing|xray-core|vless|vmess|trojan|iepl|iplc|clash|surge|bgp|cn2|windows|macos|android|ios|linux|tvos|harmonyos|apple\s*tv|apple\s*silicon|app\s*store|iphone|ipad|openwrt|sfa\/?sfi\/?sfm|redir-host|fake-ip|tun|dns|telegram|chatgpt|claude|gemini|openai|netflix|disney\+?|\byoutube\b|tiktok|含推广链接[，,]?通过链接注册(?:或购买)?可能为本站带来佣金[。.]?|2026[-./]12(?:[-./]\d{1,2})?|[¥￥]\s*\d+(?:\.\d+)?(?:\s*\/\s*(?:月|年|gb))?|\d+(?:\.\d+)?\s*(?:元|gb|tb|mbps|ms|天|月|年|倍|%))/gi;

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
  const mainText = stripTags(mainMatch ? mainMatch[1] : html);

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
            if (q) faqs.push(q);
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return { url: relUrl, title, mainText, faqs };
}

function normalizeRaw(text) {
  return (text || '').toLowerCase().replace(/[^\u4e00-\u9fffa-z0-9]/g, '');
}

function normalizeCleanSegments(text) {
  const replaced = (text || '').replace(FACTUAL_EXCLUSION_RE, '|');
  return replaced
    .toLowerCase()
    .split('|')
    .map((seg) => seg.replace(/[^\u4e00-\u9fffa-z0-9]/g, ''))
    .filter((seg) => seg.length >= 8);
}

function getShingles(str, k) {
  const set = new Set();
  if (str.length < k) return set;
  for (let i = 0; i <= str.length - k; i++) {
    set.add(str.slice(i, i + k));
  }
  return set;
}

function getCleanShingles(text, k) {
  const set = new Set();
  for (const seg of normalizeCleanSegments(text)) {
    if (seg.length < k) continue;
    for (let i = 0; i <= seg.length - k; i++) {
      set.add(seg.slice(i, i + k));
    }
  }
  return set;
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

  // 1. Index ONLY current site pages (~41 pages -> small memory footprint)
  const htmlFiles = walkHtml(DIST_DIR);
  const currentPages = [];
  const curTitleMap = new Map(); // normTitle -> [pageIdx]
  const curFaqMap = new Map(); // normQ -> [{ pageIdx, q }]
  const curRawGramPages = new Map(); // gram8 -> Set<pageIdx>
  const curCleanGramPages = new Map(); // gram8 -> Set<pageIdx>
  const cur40CleanPages = new Map(); // gram40 -> Set<pageIdx>

  for (const hf of htmlFiles) {
    let rel = '/' + path.relative(DIST_DIR, hf).replace(/\\/g, '/').replace(/index\.html$/, '');
    if (rel === '/404.html' || rel === '/404/' || rel === '/search/') continue;
    const html = fs.readFileSync(hf, 'utf8');
    const extracted = extractCurrentPage(html, rel);
    const rawShingles = getShingles(normalizeRaw(extracted.mainText), 8);
    const cleanShingles = getCleanShingles(extracted.mainText, 8);
    const clean40Shingles = getCleanShingles(extracted.mainText, 40);

    const pIdx = currentPages.length;
    currentPages.push({
      url: rel,
      title: extracted.title,
      faqs: extracted.faqs,
      rawShingles,
      cleanShingles,
      rawMatchedSet: new Set(),
      cleanMatchedSet: new Set(),
      siteCleanHits: new Map(), // siteName -> Set<gram>
      firstCleanMatchSnippet: '',
      verbatim40Hit: null,
    });

    const nt = normalizeRaw(extracted.title);
    if (nt) {
      if (!curTitleMap.has(nt)) curTitleMap.set(nt, []);
      curTitleMap.get(nt).push(pIdx);
    }

    for (const q of extracted.faqs) {
      const nq = normalizeRaw(q);
      if (nq) {
        if (!curFaqMap.has(nq)) curFaqMap.set(nq, []);
        curFaqMap.get(nq).push({ pageIdx: pIdx, q });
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

    for (const g of cleanShingles) {
      let s = curCleanGramPages.get(g);
      if (!s) {
        s = new Set();
        curCleanGramPages.set(g, s);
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
  }

  // 2. Stream historical corpus site by site without keeping historical shingle sets in RAM
  const corpus = JSON.parse(fs.readFileSync(CORPUS_PATH, 'utf8'));
  const siteAllRawMatched = new Set();
  const siteAllCleanMatched = new Set();
  const titleDuplicates = [];
  const faqQuestionDuplicates = [];
  const seenTitleDupKeys = new Set();
  const seenFaqDupKeys = new Set();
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
                matchedHistorical: { site: site.name, raw: f.q },
              });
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

      for (const seg of normalizeCleanSegments(p.mainText)) {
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
                if (!currentPages[pIdx].verbatim40Hit) {
                  currentPages[pIdx].verbatim40Hit = {
                    url: currentPages[pIdx].url,
                    site: site.name,
                    snippet: g40,
                  };
                }
              }
            }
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

  const verbatimBlocks40Plus = [];
  const pageReports = currentPages.map((cp) => {
    if (cp.verbatim40Hit) verbatimBlocks40Plus.push(cp.verbatim40Hit);

    let topSite = null;
    let topCount = 0;
    for (const [sName, hitSet] of cp.siteCleanHits.entries()) {
      if (hitSet.size > topCount) {
        topCount = hitSet.size;
        topSite = sName;
      }
    }

    const rawOverlapPct = cp.rawShingles.size
      ? Number(((cp.rawMatchedSet.size / cp.rawShingles.size) * 100).toFixed(2))
      : 0;
    const cleanOverlapPct = cp.cleanShingles.size
      ? Number(((cp.cleanMatchedSet.size / cp.cleanShingles.size) * 100).toFixed(2))
      : 0;

    return {
      url: cp.url,
      rawShingles: cp.rawShingles.size,
      rawMatched: cp.rawMatchedSet.size,
      rawOverlapPct,
      cleanShingles: cp.cleanShingles.size,
      cleanMatched: cp.cleanMatchedSet.size,
      cleanOverlapPct,
      highestMatchingSite: topSite,
      highestMatchSnippet: cp.firstCleanMatchSnippet,
    };
  });

  const rawSiteOverlapPct = curRawGramPages.size
    ? Number(((siteAllRawMatched.size / curRawGramPages.size) * 100).toFixed(2))
    : 0;
  const cleanSiteOverlapPct = curCleanGramPages.size
    ? Number(((siteAllCleanMatched.size / curCleanGramPages.size) * 100).toFixed(2))
    : 0;
  const rawMaxPageOverlapPct = pageReports.length ? Math.max(...pageReports.map((p) => p.rawOverlapPct)) : 0;
  const cleanMaxPageOverlapPct = pageReports.length ? Math.max(...pageReports.map((p) => p.cleanOverlapPct)) : 0;

  const passed =
    cleanSiteOverlapPct <= 5.0 &&
    cleanMaxPageOverlapPct <= 5.0 &&
    titleDuplicates.length === 0 &&
    faqQuestionDuplicates.length === 0 &&
    verbatimBlocks40Plus.length === 0;

  pageReports.sort((a, b) => b.cleanOverlapPct - a.cleanOverlapPct);

  const report = {
    generatedAt: new Date().toISOString(),
    historicalSitesCompared: (corpus.sites || []).length,
    currentPagesCompared: currentPages.length,
    passed,
    metrics: {
      rawSiteOverlapPct,
      rawMaxPageOverlapPct,
      cleanSiteOverlapPct,
      cleanMaxPageOverlapPct,
      titleDuplicatesCount: titleDuplicates.length,
      faqQuestionDuplicatesCount: faqQuestionDuplicates.length,
      verbatimBlocks40PlusCount: verbatimBlocks40Plus.length,
    },
    topMatchingHistoricalSites: perHistoricalSite.slice(0, 10),
    topOverlapPages: pageReports.slice(0, 15),
    zeroTolerance: {
      titleDuplicates,
      faqQuestionDuplicates,
      verbatimBlocks40Plus,
    },
  };

  fs.writeFileSync(path.join(REPORTS_DIR, 'originality-baseline.json'), JSON.stringify(report, null, 2));

  const md = [
    '# Content Originality Baseline Report (vs 41 Historical Sites)',
    '',
    `- Generated: ${report.generatedAt}`,
    `- Status: **${passed ? 'PASS' : 'FAIL'}**`,
    `- Pages Compared: ${currentPages.length}`,
    `- Raw Unexcluded 8-gram Overlap (Site-wide / Max Page): ${rawSiteOverlapPct}% / ${rawMaxPageOverlapPct}%`,
    `- Clean Minimal-Exclusion 8-gram Overlap (Site-wide / Max Page): **${cleanSiteOverlapPct}%** / **${cleanMaxPageOverlapPct}%** (Gate <= 5.00%)`,
    `- Zero-Tolerance Title Duplicates: ${titleDuplicates.length}`,
    `- Zero-Tolerance FAQ Question Duplicates: ${faqQuestionDuplicates.length}`,
    `- Zero-Tolerance >=40-char Verbatim Blocks: ${verbatimBlocks40Plus.length}`,
    '',
    '## Top 10 Highest Matching Historical Sites',
    '',
    '| Rank | Historical Site | Matched Clean 8-grams | Site Overlap % |',
    '| :---: | :--- | :---: | :---: |',
    ...perHistoricalSite.slice(0, 10).map((s, idx) => `| ${idx + 1} | ${s.site} | ${s.matchedClean8Grams} | ${s.overlapPct}% |`),
    '',
    '## Top 10 Current Pages by Clean 8-gram Overlap',
    '',
    '| Page | Raw % | Clean % | Top Matching Historical Site | Sample Snippet |',
    '| :--- | :---: | :---: | :--- | :--- |',
    ...pageReports
      .slice(0, 10)
      .map((p) => `| ${p.url} | ${p.rawOverlapPct}% | ${p.cleanOverlapPct}% | ${p.highestMatchingSite || '-'} | \`${p.highestMatchSnippet || '-'}\` |`),
  ].join('\n');
  fs.writeFileSync(path.join(REPORTS_DIR, 'originality-baseline.md'), md);

  console.log(
    `Originality Baseline: ${passed ? 'PASS' : 'FAIL'} (clean site=${cleanSiteOverlapPct}%, maxPage=${cleanMaxPageOverlapPct}%, raw site=${rawSiteOverlapPct}%)`
  );
  if (!passed) process.exit(1);
}

main();
