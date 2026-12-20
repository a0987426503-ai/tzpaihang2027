#!/usr/bin/env node
/**
 * Template & Visual Differentiation Verifier vs 41 Historical Sibling Blogs
 * Outputs:
 *   qa/reports/visual-diff.json
 *   qa/reports/visual-diff.md
 *   qa/artifacts/visual-diff/top1-5-side-by-side.png
 *   qa/artifacts/visual-diff/top6-10-side-by-side.png
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const BASELINE_PATH = path.join(PROJECT_ROOT, 'qa', 'baseline', 'historical-visual-baseline.json');
const REPORTS_DIR = path.join(PROJECT_ROOT, 'qa', 'reports');
const ARTIFACTS_DIR = path.join(PROJECT_ROOT, 'qa', 'artifacts', 'visual-diff');
const CURRENT_SHOTS_DIR = path.join(ARTIFACTS_DIR, 'current');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

fs.mkdirSync(REPORTS_DIR, { recursive: true });
fs.mkdirSync(CURRENT_SHOTS_DIR, { recursive: true });

const KEY_ROUTES = [
  '/',
  '/rankings/',
  '/brands/',
  '/brands/huanqiuti/',
  '/huanqiuti/',
  '/plans/',
  '/compare/',
  '/tools/calculator/',
  '/tools/matcher/',
  '/topics/',
  '/clients/',
  '/articles/',
  '/articles/huanqiuti-10-plans-2027-breakdown/',
  '/articles/brand-review-huanqiuti-2027/',
  '/faq/',
  '/search/',
  '/contact/',
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
};

function createStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const rawUrl = (req.url || '/').split('?')[0];
      let relPath = decodeURIComponent(rawUrl);
      if (relPath.endsWith('/')) relPath += 'index.html';
      let filePath = path.join(rootDir, relPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        const htmlAlt = path.join(rootDir, relPath.replace(/\/$/, '') + '.html');
        const idxAlt = path.join(rootDir, relPath, 'index.html');
        if (fs.existsSync(htmlAlt) && fs.statSync(htmlAlt).isFile()) filePath = htmlAlt;
        else if (fs.existsSync(idxAlt) && fs.statSync(idxAlt).isFile()) filePath = idxAlt;
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function jaccard(aSet, bSet) {
  if (!aSet.size && !bSet.size) return 0;
  let inter = 0;
  for (const v of aSet) {
    if (bSet.has(v)) inter++;
  }
  const union = aSet.size + bSet.size - inter;
  return union ? inter / union : 0;
}

function tagNgrams(seqStr, n = 4) {
  const tokens = (seqStr || '').split('>').filter(Boolean);
  const set = new Set();
  for (let i = 0; i <= tokens.length - n; i++) {
    set.add(tokens.slice(i, i + n).join('>'));
  }
  return set;
}

function primaryFont(fontStr) {
  return String(fontStr || '')
    .split(',')[0]
    .replace(/["']/g, '')
    .trim()
    .toLowerCase();
}

function collectCurrentCssVars() {
  const vars = new Set();
  const astroDir = path.join(DIST_DIR, '_astro');
  if (fs.existsSync(astroDir)) {
    for (const name of fs.readdirSync(astroDir)) {
      if (!name.endsWith('.css')) continue;
      const css = fs.readFileSync(path.join(astroDir, name), 'utf8');
      for (const m of css.match(/--[a-zA-Z0-9_-]{2,40}/g) || []) vars.add(m);
    }
  }
  const indexHtml = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(indexHtml)) {
    const html = fs.readFileSync(indexHtml, 'utf8');
    for (const m of html.match(/--[a-zA-Z0-9_-]{2,40}/g) || []) vars.add(m);
  }
  return vars;
}

async function computeImageHistogramVector(page, filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const b64 = fs.readFileSync(filePath).toString('base64');
  return page.evaluate(async (dataUri) => {
    const img = new Image();
    img.src = dataUri;
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
    });
    const w = 32;
    const h = 20;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const vec = [];
    for (let i = 0; i < data.length; i += 4) {
      vec.push(Math.round((data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255 * 1000) / 1000);
    }
    return vec;
  }, `data:image/png;base64,${b64}`);
}

function visualGridSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
  let sumDiff = 0;
  for (let i = 0; i < vecA.length; i++) {
    sumDiff += Math.abs(vecA[i] - vecB[i]);
  }
  const mae = sumDiff / vecA.length; // 0..1
  return Math.max(0, 1 - mae / 0.18);
}

function routeToFileSlug(route) {
  if (route === '/') return 'home';
  return route.replace(/^\/|\/$/g, '').replace(/\//g, '__');
}

function imgDataUri(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return '';
  return `data:image/png;base64,${fs.readFileSync(filePath).toString('base64')}`;
}

async function renderCollage(browser, title, curDesktopPath, curMobilePath, items, outPath) {
  const curDeskUri = imgDataUri(curDesktopPath);
  const curMobUri = imgDataUri(curMobilePath);
  const rowsHtml = items
    .map((item) => {
      const hDesk = item.screenshots?.desktop ? path.join(PROJECT_ROOT, item.screenshots.desktop) : null;
      const hMob = item.screenshots?.mobile ? path.join(PROJECT_ROOT, item.screenshots.mobile) : null;
      return `
        <div class="row">
          <div class="meta">
            <strong>#${item.rank} ${item.name}</strong>
            <span>Similarity: <b>${item.similarityPct.toFixed(2)}%</b></span>
            <span>CSS Vars: ${(item.breakdown.cssVars * 100).toFixed(1)}% | Classes: ${(item.breakdown.classes * 100).toFixed(1)}% | DOM4: ${(item.breakdown.tag4Grams * 100).toFixed(1)}% | Palette/Font: ${(item.breakdown.paletteFont * 100).toFixed(1)}%</span>
          </div>
          <div class="grid">
            <div class="cell"><div class="cap">机场排行2027 (1440x900)</div><img src="${curDeskUri}" /></div>
            <div class="cell"><div class="cap">${item.name} (1440x900)</div>${hDesk && fs.existsSync(hDesk) ? `<img src="${imgDataUri(hDesk)}" />` : '<div class="missing">No desktop shot</div>'}</div>
            <div class="cell mob"><div class="cap">机场排行2027 (390x844)</div><img src="${curMobUri}" /></div>
            <div class="cell mob"><div class="cap">${item.name} (390x844)</div>${hMob && fs.existsSync(hMob) ? `<img src="${imgDataUri(hMob)}" />` : '<div class="missing">No mobile shot</div>'}</div>
          </div>
        </div>
      `;
    })
    .join('\n');

  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin: 0; padding: 24px; background: #0f172a; color: #f8fafc; font-family: system-ui, sans-serif; }
    h1 { margin: 0 0 16px; font-size: 22px; }
    .row { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 14px; margin-bottom: 16px; }
    .meta { display: flex; gap: 18px; align-items: baseline; margin-bottom: 10px; font-size: 14px; color: #cbd5e1; }
    .meta strong { font-size: 16px; color: #ffffff; }
    .meta b { color: #38bdf8; }
    .grid { display: grid; grid-template-columns: 1.6fr 1.6fr 0.7fr 0.7fr; gap: 12px; align-items: start; }
    .cell { background: #0b1120; border: 1px solid #334155; border-radius: 6px; padding: 6px; }
    .cap { font-size: 11px; color: #94a3b8; margin-bottom: 6px; }
    .cell img { width: 100%; height: auto; display: block; border-radius: 4px; }
    .missing { height: 140px; display: grid; place-items: center; color: #64748b; font-size: 12px; }
  </style></head><body><h1>${title}</h1>${rowsHtml}</body></html>`;

  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await ctx.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: outPath, fullPage: true });
  await ctx.close();
}

async function main() {
  if (!fs.existsSync(DIST_DIR)) {
    console.error('Missing dist/. Run npm run build first.');
    process.exit(1);
  }
  if (!fs.existsSync(BASELINE_PATH)) {
    console.error(`Missing ${BASELINE_PATH}. Run npm run qa:baseline first.`);
    process.exit(1);
  }

  const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
  const { server, port } = await createStaticServer(DIST_DIR);
  const baseUrl = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const capturedRoutes = [];
  let currentComputed = null;
  let curDesktopVec = null;

  try {
    const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dPage = await dCtx.newPage();

    for (const route of KEY_ROUTES) {
      const slug = routeToFileSlug(route);
      const desktopShot = path.join(CURRENT_SHOTS_DIR, `${slug}-1440.png`);
      await dPage.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle', timeout: 20000 }).catch(() => dPage.goto(`${baseUrl}${route}`, { waitUntil: 'load', timeout: 20000 }));
      await dPage.waitForTimeout(120);
      await dPage.screenshot({ path: desktopShot, fullPage: false });

      if (route === '/') {
        currentComputed = await dPage.evaluate(() => {
          const bodyStyle = getComputedStyle(document.body);
          const h1 = document.querySelector('h1');
          const h1Style = h1 ? getComputedStyle(h1) : null;
          const header = document.querySelector('header');
          const headerStyle = header ? getComputedStyle(header) : null;
          const footer = document.querySelector('footer');
          const footerStyle = footer ? getComputedStyle(footer) : null;
          const navLinks = Array.from(document.querySelectorAll('header a, nav a'));
          const footerSections = footer ? footer.querySelectorAll('section, nav, [data-footer-section], .ph27-footer-col').length : 0;
          const cards = document.querySelectorAll('article, .card, [class*="card"]').length;
          const tables = document.querySelectorAll('table').length;
          const classTokens = new Set();
          document.querySelectorAll('*').forEach((el) => {
            if (typeof el.className === 'string') {
              el.className.split(/\s+/).filter(Boolean).forEach((c) => {
                if (classTokens.size < 250) classTokens.add(c);
              });
            }
          });
          const tagSequence = Array.from(document.querySelectorAll('body > *, main > *, header *, footer *'))
            .slice(0, 120)
            .map((e) => e.tagName.toLowerCase())
            .join('>');
          return {
            bodyBg: bodyStyle.backgroundColor,
            bodyColor: bodyStyle.color,
            bodyFont: bodyStyle.fontFamily,
            h1Font: h1Style ? h1Style.fontFamily : null,
            h1Size: h1Style ? h1Style.fontSize : null,
            headerBg: headerStyle ? headerStyle.backgroundColor : null,
            footerBg: footerStyle ? footerStyle.backgroundColor : null,
            navLinkCount: navLinks.length,
            footerSectionCount: footerSections,
            cardCount: cards,
            tableCount: tables,
            sampleClasses: [...classTokens],
            tagSequenceHash: tagSequence,
          };
        });

        const footerLoc = dPage.locator('footer').first();
        if (await footerLoc.count()) {
          await footerLoc.scrollIntoViewIfNeeded();
          await footerLoc.screenshot({ path: path.join(CURRENT_SHOTS_DIR, 'footer-1440.png') });
        }
      }
      capturedRoutes.push({ route, desktop: path.relative(PROJECT_ROOT, desktopShot).replace(/\\/g, '/') });
    }
    await dCtx.close();

    const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mPage = await mCtx.newPage();
    for (let i = 0; i < KEY_ROUTES.length; i++) {
      const route = KEY_ROUTES[i];
      const slug = routeToFileSlug(route);
      const mobileShot = path.join(CURRENT_SHOTS_DIR, `${slug}-390.png`);
      await mPage.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle', timeout: 20000 }).catch(() => mPage.goto(`${baseUrl}${route}`, { waitUntil: 'load', timeout: 20000 }));
      await mPage.waitForTimeout(120);
      await mPage.screenshot({ path: mobileShot, fullPage: false });
      capturedRoutes[i].mobile = path.relative(PROJECT_ROOT, mobileShot).replace(/\\/g, '/');

      if (route === '/') {
        const toggle = mPage.locator('[data-mobile-menu-toggle], [data-drawer-toggle], .ph27-menu-toggle, header button[aria-controls], header button[aria-expanded]').first();
        if (await toggle.count()) {
          await toggle.click().catch(() => {});
          await mPage.waitForTimeout(180);
        }
        await mPage.screenshot({ path: path.join(CURRENT_SHOTS_DIR, 'mobile-drawer-390.png'), fullPage: false });
      }
    }
    await mCtx.close();

    const utilCtx = await browser.newContext({ viewport: { width: 800, height: 600 } });
    const utilPage = await utilCtx.newPage();
    const curHomeDeskPath = path.join(CURRENT_SHOTS_DIR, 'home-1440.png');
    const curHomeMobPath = path.join(CURRENT_SHOTS_DIR, 'home-390.png');
    curDesktopVec = await computeImageHistogramVector(utilPage, curHomeDeskPath);

    const curCssVars = collectCurrentCssVars();
    const curClasses = new Set(currentComputed?.sampleClasses || []);
    const curTag4 = tagNgrams(currentComputed?.tagSequenceHash || '', 4);

    const comparisons = [];
    for (const hSite of baseline.sites || []) {
      const hCssVars = new Set(hSite.staticCssVars || []);
      const hClasses = new Set(hSite.computed?.sampleClasses || []);
      const hTag4 = tagNgrams(hSite.computed?.tagSequenceHash || '', 4);

      const cssVarsSim = jaccard(curCssVars, hCssVars);
      const classesSim = jaccard(curClasses, hClasses);
      const tag4Sim = jaccard(curTag4, hTag4);

      let pfHits = 0;
      const hc = hSite.computed;
      if (hc && currentComputed) {
        if (hc.bodyBg === currentComputed.bodyBg) pfHits++;
        if (hc.bodyColor === currentComputed.bodyColor) pfHits++;
        if (hc.headerBg === currentComputed.headerBg) pfHits++;
        if (hc.footerBg === currentComputed.footerBg) pfHits++;
        if (primaryFont(hc.bodyFont) && primaryFont(hc.bodyFont) === primaryFont(currentComputed.bodyFont)) pfHits++;
        if (primaryFont(hc.h1Font) && primaryFont(hc.h1Font) === primaryFont(currentComputed.h1Font)) pfHits++;
        if (hc.h1Size === currentComputed.h1Size) pfHits++;
      }
      const paletteFontSim = pfHits / 7;

      const hDeskPath = hSite.screenshots?.desktop ? path.join(PROJECT_ROOT, hSite.screenshots.desktop) : null;
      const hVec = await computeImageHistogramVector(utilPage, hDeskPath);
      const visualSim = visualGridSimilarity(curDesktopVec, hVec);

      const weighted =
        cssVarsSim * 0.30 +
        classesSim * 0.30 +
        tag4Sim * 0.15 +
        paletteFontSim * 0.15 +
        visualSim * 0.10;

      comparisons.push({
        name: hSite.name,
        framework: hSite.framework,
        similarityPct: Number((weighted * 100).toFixed(2)),
        breakdown: {
          cssVars: Number(cssVarsSim.toFixed(4)),
          classes: Number(classesSim.toFixed(4)),
          tag4Grams: Number(tag4Sim.toFixed(4)),
          paletteFont: Number(paletteFontSim.toFixed(4)),
          visualGrid: Number(visualSim.toFixed(4)),
        },
        screenshots: hSite.screenshots,
      });
    }

    comparisons.sort((a, b) => b.similarityPct - a.similarityPct);
    const ranked = comparisons.map((c, idx) => ({ rank: idx + 1, ...c }));

    await renderCollage(
      browser,
      '机场排行2027 vs Top 1–5 Closest Historical Sites',
      curHomeDeskPath,
      curHomeMobPath,
      ranked.slice(0, 5),
      path.join(ARTIFACTS_DIR, 'top1-5-side-by-side.png')
    );
    await renderCollage(
      browser,
      '机场排行2027 vs Top 6–10 Closest Historical Sites',
      curHomeDeskPath,
      curHomeMobPath,
      ranked.slice(5, 10),
      path.join(ARTIFACTS_DIR, 'top6-10-side-by-side.png')
    );
    await utilCtx.close();

    const maxSimilarityPct = ranked.length ? ranked[0].similarityPct : 0;
    const passed = maxSimilarityPct <= 5.0;

    const report = {
      generatedAt: new Date().toISOString(),
      passed,
      gateMaxSimilarityPct: 5.0,
      maxSimilarityPct,
      historicalSitesCompared: ranked.length,
      currentCssVarCount: curCssVars.size,
      currentComputed,
      capturedRoutes,
      top10: ranked.slice(0, 10),
      allComparisons: ranked,
    };

    fs.writeFileSync(path.join(REPORTS_DIR, 'visual-diff.json'), JSON.stringify(report, null, 2));

    const md = [
      '# Template & Visual Differentiation Report (vs 41 Historical Sites)',
      '',
      `- Generated: ${report.generatedAt}`,
      `- Status: **${passed ? 'PASS' : 'FAIL'}**`,
      `- Max Weighted Similarity: **${maxSimilarityPct.toFixed(2)}%** (Gate <= 5.00%)`,
      `- Key Routes Captured (1440x900 & 390x844): ${capturedRoutes.length}`,
      '',
      '## Top 10 Closest Historical Templates',
      '',
      '| Rank | Site | Framework | Similarity % | CSS Vars | Classes | DOM 4-gram | Palette/Font | Visual Grid |',
      '| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |',
      ...ranked
        .slice(0, 10)
        .map(
          (r) =>
            `| ${r.rank} | ${r.name} | ${r.framework} | ${r.similarityPct.toFixed(2)}% | ${(r.breakdown.cssVars * 100).toFixed(1)}% | ${(r.breakdown.classes * 100).toFixed(1)}% | ${(r.breakdown.tag4Grams * 100).toFixed(1)}% | ${(r.breakdown.paletteFont * 100).toFixed(1)}% | ${(r.breakdown.visualGrid * 100).toFixed(1)}% |`
        ),
    ].join('\n');
    fs.writeFileSync(path.join(REPORTS_DIR, 'visual-diff.md'), md);

    console.log(`Visual Diff: ${passed ? 'PASS' : 'FAIL'} (max similarity=${maxSimilarityPct.toFixed(2)}%, ${ranked.length} sites)`);
    if (!passed) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
