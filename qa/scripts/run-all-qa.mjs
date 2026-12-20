#!/usr/bin/env node
/**
 * Comprehensive Static & SSOT Verifier for 梯子排行2027 (dist/ & src/)
 * Outputs:
 *   qa/reports/qa-verify.json
 *   qa/reports/sitemap-audit.md
 *   qa/reports/faq-audit.md
 *   qa/reports/h1-title-mapping.csv
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const SRC_DIR = path.join(PROJECT_ROOT, 'src');
const REPORTS_DIR = path.join(PROJECT_ROOT, 'qa', 'reports');
const SITE_ORIGIN = 'https://tizipaihang2027.click';

fs.mkdirSync(REPORTS_DIR, { recursive: true });

function walkFiles(dir, opts = {}) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const skipDirs = new Set(opts.skipDirs || ['node_modules', '.git', 'pagefind']);
  const stack = [dir];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name)) stack.push(full);
      } else if (entry.isFile()) {
        if (!opts.ext || opts.ext.some((e) => entry.name.toLowerCase().endsWith(e))) {
          out.push(full);
        }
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
    .replace(/&#x27;/gi, "'")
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

function normalizeText(str) {
  return decodeEntities(str || '').replace(/\s+/g, ' ').trim();
}

function countChineseChars(str) {
  return (str.match(/[\u4e00-\u9fff]/g) || []).length;
}

function relUrlFromDistFile(filePath) {
  let rel = '/' + path.relative(DIST_DIR, filePath).replace(/\\/g, '/');
  if (rel.endsWith('/index.html')) {
    rel = rel.slice(0, -'index.html'.length);
  } else if (rel === '/index.html') {
    rel = '/';
  }
  return rel;
}

function extractFaqsFromLdJson(html) {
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
            const q = normalizeText(typeof item?.name === 'string' ? item.name : '');
            const a = normalizeText(typeof item?.acceptedAnswer?.text === 'string' ? stripTags(item.acceptedAnswer.text) : '');
            if (q || a) faqs.push({ q, a });
          }
        }
      }
    } catch {
      // handled elsewhere if invalid
    }
  }
  return faqs;
}

function stripAriaHiddenSpans(html) {
  return html.replace(/<span\b[^>]*aria-hidden=["']true["'][^>]*>[\s\S]*?<\/span>/gi, ' ');
}

function extractDomFaqs(html) {
  const faqs = [];
  // Pattern 1: <details ...><summary ...>Q</summary>...answer...</details>
  const detailsRe = /<details\b[^>]*>([\s\S]*?)<\/details>/gi;
  let dm;
  while ((dm = detailsRe.exec(html)) !== null) {
    const inner = dm[1];
    const sumMatch = inner.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
    if (!sumMatch) continue;
    const q = normalizeText(stripTags(stripAriaHiddenSpans(sumMatch[1])));
    const rest = inner.replace(sumMatch[0], '');
    const a = normalizeText(stripTags(rest));
    if (q && a) faqs.push({ q, a });
  }
  if (faqs.length > 0) return faqs;

  // Pattern 2: data-faq-item / .ph27-faq-item
  const itemRe = /<(?:div|article|li)\b[^>]*(?:data-faq-item|class=["'][^"']*ph27-faq-item[^"']*["'])[^>]*>([\s\S]*?)<\/(?:div|article|li)>/gi;
  let im;
  while ((im = itemRe.exec(html)) !== null) {
    const block = im[1];
    const qm = block.match(/<(?:h[2-6]|dt|button|p|div|span)\b[^>]*(?:data-faq-question|ph27-faq-q)[^>]*>([\s\S]*?)<\/(?:h[2-6]|dt|button|p|div|span)>/i);
    const am = block.match(/<(?:div|dd|p)\b[^>]*(?:data-faq-answer|ph27-faq-a)[^>]*>([\s\S]*?)<\/(?:div|dd|p)>/i);
    if (qm && am) {
      const q = normalizeText(stripTags(qm[1]));
      const a = normalizeText(stripTags(am[1]));
      if (q && a) faqs.push({ q, a });
    }
  }
  return faqs;
}

function resolveInternalDistTarget(href) {
  const clean = href.split('#')[0].split('?')[0];
  if (!clean || clean === '/') {
    return fs.existsSync(path.join(DIST_DIR, 'index.html'));
  }
  const rel = clean.replace(/^\/+/, '');
  const candidates = [
    path.join(DIST_DIR, rel),
    path.join(DIST_DIR, rel, 'index.html'),
    path.join(DIST_DIR, rel.replace(/\/$/, '') + '.html'),
  ];
  return candidates.some((c) => fs.existsSync(c) && fs.statSync(c).isFile());
}

function parseXmlLocs(xml) {
  const locs = [];
  const re = /<loc>\s*([\s\S]*?)\s*<\/loc>/gi;
  let m;
  while ((m = re.exec(xml)) !== null) {
    locs.push(decodeEntities(m[1].trim()));
  }
  return locs;
}

function csvEscape(v) {
  const s = String(v ?? '');
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function main() {
  if (!fs.existsSync(DIST_DIR)) {
    console.error(`Missing dist directory: ${DIST_DIR}. Run npm run build first.`);
    process.exit(1);
  }

  const htmlFiles = walkFiles(DIST_DIR, { ext: ['.html'], skipDirs: ['node_modules', '.git', 'pagefind'] });
  const pages = [];
  const titleMap = new Map();
  const duplicateTitles = [];
  const pageErrors = [];
  const brokenLinks = [];
  const redlineViolations = [];
  const faqAuditRows = [];
  const uniqueFaqQuestions = new Set();
  let totalRenderedFaqs = 0;

  const isExcludedFromIndex = (rel) => rel === '/404.html' || rel === '/404/' || rel === '/search/';
  const is404 = (rel) => rel === '/404.html' || rel === '/404/';

  const frontendForbiddenRe = new RegExp(['\\b(?:rss|sitemap)\\b|RSS订阅|网站地图|站点地图|@ace', '668811'].join(''), 'gi');

  for (const file of htmlFiles) {
    const rel = relUrlFromDistFile(file);
    const html = fs.readFileSync(file, 'utf8');
    const errors = [];

    // 1. Exact <html lang="zh-CN">
    if (!/<html\b[^>]*\blang=["']zh-CN["'][^>]*>/i.test(html)) {
      errors.push('Missing exact <html lang="zh-CN">');
    }

    // 2. Title & Meta Description & Canonical
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? normalizeText(titleMatch[1]) : '';
    if (!title) errors.push('Empty or missing <title>');

    const descMatch =
      html.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i) ||
      html.match(/<meta\b[^>]*content=["']([\s\S]*?)["'][^>]*name=["']description["'][^>]*>/i);
    const description = descMatch ? normalizeText(descMatch[1]) : '';
    if (!description) errors.push('Empty or missing meta description');

    const canonMatch =
      html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["'][^>]*>/i) ||
      html.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["'][^>]*>/i);
    const canonical = canonMatch ? canonMatch[1].trim() : '';

    const indexable = !isExcludedFromIndex(rel);
    if (!is404(rel)) {
      const expectedCanon = `${SITE_ORIGIN}${rel}`;
      if (!canonical) {
        errors.push('Missing <link rel="canonical">');
      } else if (!canonical.startsWith(`${SITE_ORIGIN}/`)) {
        errors.push(`Canonical domain mismatch: ${canonical}`);
      } else if (indexable && canonical !== expectedCanon) {
        errors.push(`Canonical mismatch: expected ${expectedCanon}, got ${canonical}`);
      }
    }

    if (indexable && title) {
      if (titleMap.has(title)) {
        duplicateTitles.push({ title, first: titleMap.get(title), duplicate: rel });
        errors.push(`Duplicate title with ${titleMap.get(title)}`);
      } else {
        titleMap.set(title, rel);
      }
    }

    // 3. Exactly 1 visible <h1>
    const h1Matches = [...html.matchAll(/<h1\b([^>]*)>([\s\S]*?)<\/h1>/gi)];
    const visibleH1s = h1Matches.filter((m) => {
      const attrs = m[1] || '';
      return !/\bhidden\b|aria-hidden=["']true["']|display\s*:\s*none/i.test(attrs);
    });
    const h1Text = visibleH1s.length > 0 ? normalizeText(stripTags(visibleH1s[0][2])) : '';
    if (visibleH1s.length !== 1 || !h1Text) {
      errors.push(`Expected exactly 1 visible <h1> with text, found ${visibleH1s.length}`);
    }

    // 4. Footer & Frontend Redlines
    const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const bodyHtml = bodyMatch ? bodyMatch[1] : html;
    const visibleBodyText = stripTags(bodyHtml);

    const textHits = visibleBodyText.match(frontendForbiddenRe) || [];
    const linkHtml = bodyHtml.replace(/<script[\s\S]*?<\/script>/gi, ' ');
    const linkMatches = [...linkHtml.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
    const forbiddenHrefHits = [];
    for (const lm of linkMatches) {
      const href = lm[1].trim();
      const linkText = stripTags(lm[2]);
      if (/(?:rss\.xml|sitemap[^"']*\.xml)/i.test(href) || frontendForbiddenRe.test(linkText)) {
        forbiddenHrefHits.push({ href, linkText });
      }
      frontendForbiddenRe.lastIndex = 0;

      // Internal link target existence check
      if (
        href &&
        !href.startsWith('http://') &&
        !href.startsWith('https://') &&
        !href.startsWith('mailto:') &&
        !href.startsWith('tel:') &&
        !href.startsWith('javascript:') &&
        !href.startsWith('#')
      ) {
        const normalizedHref = href.startsWith('/') ? href : path.posix.resolve(rel, href);
        if (!resolveInternalDistTarget(normalizedHref)) {
          brokenLinks.push({ page: rel, href });
        }
      }
    }
    if (textHits.length > 0 || forbiddenHrefHits.length > 0) {
      redlineViolations.push({ page: rel, textHits, forbiddenHrefHits });
      errors.push(`Frontend redline hit (RSS/Sitemap/forbidden-TG)`);
    }

    if (!is404(rel)) {
      if (!html.includes('@swbl1100') || !html.includes('https://t.me/swbl1100')) {
        errors.push('Missing @swbl1100 or https://t.me/swbl1100');
      }
      const footerMatch = html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i);
      if (!footerMatch) {
        errors.push('Missing <footer>');
      } else {
        const footerHtml = footerMatch[1];
        const secMatches = footerHtml.match(/<(?:section|nav)\b/gi) || [];
        const colMatches = footerHtml.match(/data-footer-section|ph27-footer-col/gi) || [];
        const footerSectionCount = Math.max(secMatches.length, colMatches.length);
        if (footerSectionCount < 7) {
          errors.push(`Footer section count ${footerSectionCount} < 7`);
        }
      }
    }

    // 5. FAQ DOM vs JSON-LD 1:1 check
    const ldFaqs = extractFaqsFromLdJson(html);
    const domFaqs = extractDomFaqs(html);
    totalRenderedFaqs += Math.max(ldFaqs.length, domFaqs.length);
    for (const f of ldFaqs) uniqueFaqQuestions.add(f.q);
    for (const f of domFaqs) uniqueFaqQuestions.add(f.q);

    const isBrandPage = /^\/brands\/[^/]+\/$/.test(rel);
    const isArticlePage = /^\/articles\/[^/]+\/$/.test(rel);
    if (isBrandPage && domFaqs.length !== 10) {
      errors.push(`Brand page ${rel} has ${domFaqs.length} DOM FAQs (expected 10)`);
    }
    if (isArticlePage) {
      if (domFaqs.length !== 10) {
        errors.push(`Article page ${rel} has ${domFaqs.length} DOM FAQs (expected 10)`);
      }
      if (!/"@type"\s*:\s*"Article"/.test(html)) {
        errors.push(`Article page ${rel} missing Article JSON-LD schema`);
      }
    }
    if (ldFaqs.length !== domFaqs.length) {
      errors.push(`FAQ count mismatch: DOM=${domFaqs.length}, JSON-LD=${ldFaqs.length}`);
    } else {
      for (let i = 0; i < domFaqs.length; i++) {
        if (domFaqs[i].q !== ldFaqs[i].q || domFaqs[i].a !== ldFaqs[i].a) {
          errors.push(`FAQ #${i + 1} DOM vs JSON-LD text mismatch`);
          break;
        }
        const zhChars = countChineseChars(domFaqs[i].a);
        if (zhChars < 50) {
          errors.push(`FAQ #${i + 1} answer too short (${zhChars} Chinese chars < 50)`);
        }
      }
    }
    if (domFaqs.length > 0 || ldFaqs.length > 0 || isBrandPage) {
      faqAuditRows.push({
        page: rel,
        isBrandPage,
        domCount: domFaqs.length,
        ldCount: ldFaqs.length,
        minZhChars: domFaqs.length ? Math.min(...domFaqs.map((f) => countChineseChars(f.a))) : 0,
        matched1to1:
          ldFaqs.length === domFaqs.length &&
          domFaqs.every((f, idx) => f.q === ldFaqs[idx]?.q && f.a === ldFaqs[idx]?.a),
      });
    }

    if (errors.length > 0) pageErrors.push({ page: rel, errors });
    pages.push({ rel, indexable, title, description, canonical, h1: h1Text, visibleH1Count: visibleH1s.length });
  }

  // Bidirectional Sitemap check
  const sitemapIndexPath = path.join(DIST_DIR, 'sitemap-index.xml');
  const sitemapLocs = [];
  const sitemapInvalidDomain = [];
  const sitemapDuplicateLocs = [];
  const seenLocs = new Set();

  if (fs.existsSync(sitemapIndexPath)) {
    const idxXml = fs.readFileSync(sitemapIndexPath, 'utf8');
    const childLocs = parseXmlLocs(idxXml);
    for (const childUrl of childLocs) {
      const childRel = childUrl.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+/, '');
      const childPath = path.join(DIST_DIR, childRel);
      if (fs.existsSync(childPath)) {
        const childXml = fs.readFileSync(childPath, 'utf8');
        for (const loc of parseXmlLocs(childXml)) {
          sitemapLocs.push(loc);
          if (!loc.startsWith(`${SITE_ORIGIN}/`) || !loc.endsWith('/')) {
            sitemapInvalidDomain.push(loc);
          }
          if (seenLocs.has(loc)) sitemapDuplicateLocs.push(loc);
          seenLocs.add(loc);
        }
      }
    }
  }

  const indexableUrls = new Set(pages.filter((p) => p.indexable).map((p) => `${SITE_ORIGIN}${p.rel}`));
  const sitemapMissing = [...indexableUrls].filter((u) => !seenLocs.has(u));
  const sitemapExtra = [...seenLocs].filter((u) => !indexableUrls.has(u));

  // SSOT & Ranking Lock Check
  const ssotIssues = [];
  const rankingsPath = path.join(SRC_DIR, 'data', 'rankings.lock.json');
  const hqtPath = path.join(SRC_DIR, 'data', 'huanqiuti-ssot.json');
  const b1Path = path.join(SRC_DIR, 'data', 'brands-1-10.json');
  const b2Path = path.join(SRC_DIR, 'data', 'brands-11-20.json');

  let brandCount = 0;
  let totalPlans = 0;
  let hqtPlansCount = 0;
  let hqtMinMonthly = null;

  if (fs.existsSync(rankingsPath)) {
    const rankings = JSON.parse(fs.readFileSync(rankingsPath, 'utf8'));
    const items = Array.isArray(rankings) ? rankings : rankings.rankings || rankings.brands || rankings.items || [];
    const r1 = items.find((x) => x.rank === 1) || items[0];
    if (!r1 || (r1.slug !== 'huanqiuti' && r1.id !== 'huanqiuti')) {
      ssotIssues.push(`Rank 1 in rankings.lock.json is not huanqiuti: ${JSON.stringify(r1)}`);
    }
  } else {
    ssotIssues.push('Missing src/data/rankings.lock.json');
  }

  if (fs.existsSync(hqtPath)) {
    const hqt = JSON.parse(fs.readFileSync(hqtPath, 'utf8'));
    const plans = Array.isArray(hqt) ? hqt : hqt.plans || hqt.activePlans || [];
    hqtPlansCount = plans.length;
    if (hqtPlansCount !== 10) ssotIssues.push(`Huanqiuti plans count is ${hqtPlansCount} (expected 10)`);
    const monthlyPrices = plans
      .filter((p) => !p.cycle || p.cycle === 'monthly')
      .map((p) => Number(p.priceCny ?? p.monthlyPrice ?? p.priceMonthly ?? p.price ?? p.cny))
      .filter((n) => Number.isFinite(n) && n > 0);
    hqtMinMonthly = monthlyPrices.length ? Math.min(...monthlyPrices) : null;
    if (hqtMinMonthly !== 19) ssotIssues.push(`Huanqiuti min monthly price is ${hqtMinMonthly} (expected 19)`);
    if (plans.some((p) => Number(p.priceCny ?? p.monthlyPrice ?? p.priceMonthly ?? p.price ?? p.cny) === 15)) {
      ssotIssues.push('Banned 15 CNY plan found in huanqiuti-ssot.json');
    }
  } else {
    ssotIssues.push('Missing src/data/huanqiuti-ssot.json');
  }

  for (const bp of [b1Path, b2Path]) {
    if (fs.existsSync(bp)) {
      const data = JSON.parse(fs.readFileSync(bp, 'utf8'));
      const list = Array.isArray(data) ? data : data.brands || data.items || [];
      brandCount += list.length;
      for (const b of list) {
        const plans = Array.isArray(b.plans) ? b.plans : [];
        totalPlans += plans.length;
      }
    } else {
      ssotIssues.push(`Missing ${path.relative(PROJECT_ROOT, bp)}`);
    }
  }
  if (brandCount !== 20) ssotIssues.push(`Brand count is ${brandCount} (expected 20)`);
  if (totalPlans !== 78) ssotIssues.push(`Total plans count is ${totalPlans} (expected 78)`);

  // Check rendered rank 1 on /rankings/ and /
  for (const checkRel of ['/', '/rankings/']) {
    const htmlPath = path.join(DIST_DIR, checkRel === '/' ? 'index.html' : `${checkRel.replace(/^\/|\/$/g, '')}/index.html`);
    if (fs.existsSync(htmlPath)) {
      const content = fs.readFileSync(htmlPath, 'utf8');
      if (!content.includes('环球梯') || !content.includes('/brands/huanqiuti/')) {
        ssotIssues.push(`Rendered ${checkRel} missing 环球梯 / /brands/huanqiuti/`);
      }
    }
  }

  // Scan src/ and dist/ for 15元 banned Huanqiuti plan, banned negative audit words, and sensitive leaks
  const srcFiles = walkFiles(SRC_DIR, { ext: ['.ts', '.tsx', '.astro', '.json', '.js', '.mjs', '.css', '.md'] });
  const scanTargets = [
    ...srcFiles.map((f) => ({ scope: 'src', file: path.relative(PROJECT_ROOT, f).replace(/\\/g, '/'), text: fs.readFileSync(f, 'utf8') })),
    ...htmlFiles.map((f) => ({ scope: 'dist', file: path.relative(PROJECT_ROOT, f).replace(/\\/g, '/'), text: stripTags(fs.readFileSync(f, 'utf8')) })),
  ];

  const banned15Hits = [];
  const bannedNegativeAuditRe = /(?:待核实|尚未核实|资料缺失|证据不足|未知|不确定|尚未确认|信息不完整|无法确认|待验证|内部审核中|跑路|已跑路|老板跑路|诈骗|黑心机场|全线崩溃|割韭菜|圈钱骗局)/g;
  const bannedNegativeHits = [];
  const sensitiveRe = new RegExp(
    [
      '(?:[A-Za-z]:\\\\Use',
      'rs\\\\|[A-Za-z]:\\\\公司',
      '赞助|\\.env\\b|sk-[A-Za-z0-9]{20,}|ghp',
      '_[A-Za-z0-9]{20,}|AI',
      'za[A-Za-z0-9_-]{20,}|jichangpaihang2027\\.blog|kexuetizi2027\\.click|tizijiasu2027\\.top|jichangcc2027\\.click|jichangzz2027\\.mom|haoyongjiedian\\.sbs)',
    ].join(''),
    'gi'
  );
  const sensitiveHits = [];

  const banned15Pattern = new RegExp(
    ['(?:环球梯[^。\\n]{0,40}15', '\\s*元|15', '\\s*元[^。\\n]{0,40}环球梯|\\b15', '元\\b|¥\\s*15\\b|￥\\s*15\\b)'].join(''),
    'gi'
  );
  for (const item of scanTargets) {
    const m15 = item.text.match(banned15Pattern);
    if (m15) banned15Hits.push({ scope: item.scope, file: item.file, matches: m15.slice(0, 5) });

    if (item.scope === 'dist') {
      const mNeg = item.text.match(bannedNegativeAuditRe);
      if (mNeg) bannedNegativeHits.push({ file: item.file, matches: mNeg.slice(0, 5) });
    }

    const mSens = item.text.match(sensitiveRe);
    if (mSens) sensitiveHits.push({ scope: item.scope, file: item.file, matches: mSens.slice(0, 5) });
  }

  // Also check raw dist/ HTML & JS/CSS for sensitive leaks
  const rawDistFiles = walkFiles(DIST_DIR, { ext: ['.html', '.js', '.mjs', '.css', '.xml', '.txt', '.json'], skipDirs: ['pagefind'] });
  for (const f of rawDistFiles) {
    const txt = fs.readFileSync(f, 'utf8');
    const mSens = txt.match(sensitiveRe);
    if (mSens) {
      sensitiveHits.push({ scope: 'dist-raw', file: path.relative(PROJECT_ROOT, f).replace(/\\/g, '/'), matches: mSens.slice(0, 5) });
    }
  }

  const planPath = path.join(SRC_DIR, 'data', 'articles-plan.json');
  const planData = fs.existsSync(planPath) ? JSON.parse(fs.readFileSync(planPath, 'utf8')) : { totalPublished: 0 };
  const publishedArticleCount = pages.filter((p) => /^\/articles\/[^/]+\/$/.test(p.rel)).length;
  if (publishedArticleCount !== planData.totalPublished) {
    ssotIssues.push(`Published article count in dist/ (${publishedArticleCount}) !== articles-plan.json totalPublished (${planData.totalPublished})`);
  }

  const passed =
    pageErrors.length === 0 &&
    duplicateTitles.length === 0 &&
    brokenLinks.length === 0 &&
    redlineViolations.length === 0 &&
    sitemapMissing.length === 0 &&
    sitemapExtra.length === 0 &&
    sitemapDuplicateLocs.length === 0 &&
    sitemapInvalidDomain.length === 0 &&
    ssotIssues.length === 0 &&
    banned15Hits.length === 0 &&
    bannedNegativeHits.length === 0 &&
    sensitiveHits.length === 0 &&
    fs.existsSync(sitemapIndexPath);

  const report = {
    generatedAt: new Date().toISOString(),
    passed,
    summary: {
      totalHtmlPages: pages.length,
      indexablePages: indexableUrls.size,
      pageErrorCount: pageErrors.length,
      duplicateTitleCount: duplicateTitles.length,
      brokenInternalLinkCount: brokenLinks.length,
      redlineViolationCount: redlineViolations.length,
      sitemapLocCount: sitemapLocs.length,
      sitemapMissingCount: sitemapMissing.length,
      sitemapExtraCount: sitemapExtra.length,
      sitemapDuplicateCount: sitemapDuplicateLocs.length,
      sitemapInvalidDomainCount: sitemapInvalidDomain.length,
      brandCount,
      totalPlans,
      hqtPlansCount,
      hqtMinMonthly,
      publishedArticleCount,
      ssotIssueCount: ssotIssues.length,
      banned15HitsCount: banned15Hits.length,
      bannedNegativeHitsCount: bannedNegativeHits.length,
      sensitiveHitsCount: sensitiveHits.length,
      uniqueFaqQuestions: uniqueFaqQuestions.size,
      totalRenderedFaqs,
    },
    pageErrors,
    duplicateTitles,
    brokenLinks,
    redlineViolations,
    sitemap: {
      indexExists: fs.existsSync(sitemapIndexPath),
      missing: sitemapMissing,
      extra: sitemapExtra,
      duplicates: sitemapDuplicateLocs,
      invalidDomain: sitemapInvalidDomain,
    },
    ssotIssues,
    banned15Hits,
    bannedNegativeHits,
    sensitiveHits,
    faqAuditRows,
  };

  fs.writeFileSync(path.join(REPORTS_DIR, 'qa-verify.json'), JSON.stringify(report, null, 2));

  // Write sitemap-audit.md
  const sitemapMd = [
    '# Sitemap Bidirectional Audit',
    '',
    `- Generated: ${report.generatedAt}`,
    `- Indexable HTML Pages (dist): ${indexableUrls.size}`,
    `- Sitemap \`<loc>\` Total: ${sitemapLocs.length}`,
    `- Missing from Sitemap: ${sitemapMissing.length}`,
    `- Extra in Sitemap: ${sitemapExtra.length}`,
    `- Duplicate \`<loc>\`: ${sitemapDuplicateLocs.length}`,
    `- Invalid Domain / Trailing Slash: ${sitemapInvalidDomain.length}`,
    '',
    sitemapMissing.length ? '## Missing\n' + sitemapMissing.map((u) => `- ${u}`).join('\n') : 'All indexable pages are present in sitemap.',
    '',
    sitemapExtra.length ? '## Extra\n' + sitemapExtra.map((u) => `- ${u}`).join('\n') : 'No extra URLs in sitemap.',
  ].join('\n');
  fs.writeFileSync(path.join(REPORTS_DIR, 'sitemap-audit.md'), sitemapMd);

  // Write faq-audit.md
  const faqMd = [
    '# FAQ Parity & Depth Audit',
    '',
    `- Unique FAQ Questions: ${uniqueFaqQuestions.size}`,
    `- Total Rendered FAQ Entries: ${totalRenderedFaqs}`,
    '',
    '| Page | Brand Page | DOM Count | JSON-LD Count | Min Chinese Chars | 1:1 Match |',
    '| :--- | :---: | :---: | :---: | :---: | :---: |',
    ...faqAuditRows.map(
      (r) => `| ${r.page} | ${r.isBrandPage ? 'Yes' : 'No'} | ${r.domCount} | ${r.ldCount} | ${r.minZhChars} | ${r.matched1to1 ? 'PASS' : 'FAIL'} |`
    ),
  ].join('\n');
  fs.writeFileSync(path.join(REPORTS_DIR, 'faq-audit.md'), faqMd);

  // Write h1-title-mapping.csv
  const csvLines = [
    'url,indexable,visible_h1_count,h1,title,canonical',
    ...pages.map((p) =>
      [p.rel, p.indexable, p.visibleH1Count, p.h1, p.title, p.canonical].map(csvEscape).join(',')
    ),
  ];
  fs.writeFileSync(path.join(REPORTS_DIR, 'h1-title-mapping.csv'), '\ufeff' + csvLines.join('\n'));

  console.log(`QA Verify: ${passed ? 'PASS' : 'FAIL'} (${pages.length} HTML pages, ${ssotIssues.length} SSOT issues, ${pageErrors.length} page errors)`);
  if (!passed) process.exit(1);
}

main();
