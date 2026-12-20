#!/usr/bin/env node
/**
 * Read-Only Historical Corpus & Visual Baseline Builder for 梯子排行2027
 * Strictly read-only across all 41 sibling directories under parent workspace root.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const CORPUS_ROOT = path.resolve(PROJECT_ROOT, '..');
const CURRENT_SITE_DIR = path.basename(PROJECT_ROOT);
const BASELINE_DIR = path.join(PROJECT_ROOT, 'qa', 'baseline');
const HIST_SHOTS_DIR = path.join(PROJECT_ROOT, 'qa', 'artifacts', 'historical-screenshots');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

fs.mkdirSync(BASELINE_DIR, { recursive: true });
fs.mkdirSync(HIST_SHOTS_DIR, { recursive: true });

function walkFiles(dir, opts = {}) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const skipDirs = new Set(opts.skipDirs || ['node_modules', '.git', 'pagefind']);
  const stack = [dir];
  while (stack.length > 0) {
    const cur = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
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
  return out;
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

function extractHtmlMetadataAndContent(html, relUrl) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : '';

  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["'][^>]*>/i) ||
    html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["'][^>]*>/i);
  const description = descMatch ? decodeEntities(descMatch[1]).replace(/\s+/g, ' ').trim() : '';

  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const h1 = h1Match ? stripTags(h1Match[1]) : '';

  const headings = [];
  const headingRe = /<(h[1-3])[^>]*>([\s\S]*?)<\/\1>/gi;
  let hm;
  while ((hm = headingRe.exec(html)) !== null) {
    const text = stripTags(hm[2]);
    if (text) headings.push({ level: hm[1].toLowerCase(), text });
  }

  const faqs = [];
  const ldRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldm;
  while ((ldm = ldRe.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(ldm[1].trim());
      const stack = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (stack.length > 0) {
        const node = stack.pop();
        if (!node || typeof node !== 'object') continue;
        if (Array.isArray(node['@graph'])) stack.push(...node['@graph']);
        const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
        if (types.includes('FAQPage') && Array.isArray(node.mainEntity)) {
          for (const item of node.mainEntity) {
            const q = typeof item?.name === 'string' ? item.name.trim() : '';
            const a = typeof item?.acceptedAnswer?.text === 'string' ? stripTags(item.acceptedAnswer.text) : '';
            if (q && a) faqs.push({ q, a });
          }
        }
      }
    } catch {
      // ignore malformed ld+json
    }
  }

  const mainMatch = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i) || html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const mainHtml = mainMatch ? mainMatch[1] : html;
  const fullBodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const mainText = stripTags(mainHtml);
  const fullText = stripTags(fullBodyMatch ? fullBodyMatch[1] : html);

  return { url: relUrl, title, description, h1, headings, faqs, mainText, fullText };
}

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
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function listSiblingSites() {
  const entries = fs.readdirSync(CORPUS_ROOT, { withFileTypes: true });
  const sites = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name === CURRENT_SITE_DIR) continue;
    const siteRoot = path.join(CORPUS_ROOT, entry.name);
    const astroDist = path.join(siteRoot, 'dist');
    const vpDist = path.join(siteRoot, 'docs', '.vitepress', 'dist');
    const vpPreview = path.join(siteRoot, 'local-preview');
    let framework = 'unknown';
    let htmlRoot = null;
    if (fs.existsSync(astroDist)) {
      framework = 'astro';
      htmlRoot = astroDist;
    } else if (fs.existsSync(vpDist)) {
      framework = 'vitepress';
      htmlRoot = vpDist;
    } else if (fs.existsSync(vpPreview)) {
      framework = 'vitepress-preview';
      htmlRoot = vpPreview;
    }
    sites.push({ name: entry.name, siteRoot, framework, htmlRoot });
  }
  sites.sort((a, b) => a.name.localeCompare(b.name));
  return sites;
}

async function main() {
  const startedAt = new Date().toISOString();
  const sites = listSiblingSites();
  console.log(`Found ${sites.length} historical sibling directories.`);

  const inventory = [];
  const corpusSites = [];
  const visualBaseline = [];

  for (const site of sites) {
    const htmlFiles = site.htmlRoot ? walkFiles(site.htmlRoot, { ext: ['.html'] }) : [];
    const pages = [];
    const failedHtml = [];
    const seenFaqQuestions = new Set();
    let totalFaqPairs = 0;

    for (const hf of htmlFiles) {
      const rel = '/' + path.relative(site.htmlRoot, hf).replace(/\\/g, '/').replace(/index\.html$/, '');
      if (rel === '/404.html' || rel === '/404/') continue;
      try {
        const html = fs.readFileSync(hf, 'utf8');
        const extracted = extractHtmlMetadataAndContent(html, rel);
        totalFaqPairs += extracted.faqs.length;
        for (const f of extracted.faqs) seenFaqQuestions.add(f.q);
        pages.push(extracted);
      } catch (err) {
        failedHtml.push({ file: rel, error: err.message });
      }
    }

    const cssFiles = site.htmlRoot ? walkFiles(site.htmlRoot, { ext: ['.css'] }) : [];
    const cssVars = new Set();
    for (const cf of cssFiles) {
      try {
        const css = fs.readFileSync(cf, 'utf8');
        for (const m of css.match(/--[a-zA-Z0-9_-]{2,40}/g) || []) cssVars.add(m);
      } catch {
        // ignore
      }
    }

    inventory.push({
      name: site.name,
      framework: site.framework,
      htmlRoot: site.htmlRoot ? path.relative(CORPUS_ROOT, site.htmlRoot).replace(/\\/g, '/') : null,
      totalHtmlFiles: htmlFiles.length,
      parsedPages: pages.length,
      failedHtmlCount: failedHtml.length,
      totalFaqPairsRendered: totalFaqPairs,
      uniqueFaqQuestions: seenFaqQuestions.size,
      capturedScreenshots: null,
    });

    corpusSites.push({ name: site.name, framework: site.framework, pageCount: pages.length, pages });
    visualBaseline.push({
      name: site.name,
      framework: site.framework,
      staticCssVarCount: cssVars.size,
      staticCssVars: [...cssVars].slice(0, 150),
      computed: null,
      screenshots: null,
    });
  }

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    for (let i = 0; i < sites.length; i++) {
      const site = sites[i];
      const inv = inventory[i];
      const vis = visualBaseline[i];
      if (!site.htmlRoot || !fs.existsSync(path.join(site.htmlRoot, 'index.html'))) {
        inv.capturedScreenshots = { status: 'FAILED', reason: 'Missing htmlRoot or index.html' };
        continue;
      }

      const siteShotDir = path.join(HIST_SHOTS_DIR, site.name);
      fs.mkdirSync(siteShotDir, { recursive: true });
      const desktopPng = path.join(siteShotDir, 'desktop-1440.png');
      const mobilePng = path.join(siteShotDir, 'mobile-390.png');

      const { server, port } = await createStaticServer(site.htmlRoot);
      const baseUrl = `http://127.0.0.1:${port}/`;

      try {
        const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const dPage = await dCtx.newPage();
        await dPage.goto(baseUrl, { waitUntil: 'networkidle', timeout: 20000 }).catch(() => dPage.goto(baseUrl, { waitUntil: 'load', timeout: 20000 }));
        await dPage.waitForTimeout(150);
        await dPage.screenshot({ path: desktopPng, fullPage: false });

        const domFeatures = await dPage.evaluate(() => {
          const bodyStyle = getComputedStyle(document.body);
          const h1 = document.querySelector('h1');
          const h1Style = h1 ? getComputedStyle(h1) : null;
          const header = document.querySelector('header, .VPNav');
          const headerStyle = header ? getComputedStyle(header) : null;
          const footer = document.querySelector('footer, .VPFooter');
          const footerStyle = footer ? getComputedStyle(footer) : null;
          const navLinks = Array.from(document.querySelectorAll('header a, nav a, .VPNavBarMenuLink'));
          const footerSections = footer ? footer.querySelectorAll('section, .footer-col, .footer-group, nav, div > ul').length : 0;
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
        await dCtx.close();

        const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const mPage = await mCtx.newPage();
        await mPage.goto(baseUrl, { waitUntil: 'networkidle', timeout: 20000 }).catch(() => mPage.goto(baseUrl, { waitUntil: 'load', timeout: 20000 }));
        await mPage.waitForTimeout(150);
        await mPage.screenshot({ path: mobilePng, fullPage: false });
        await mCtx.close();

        vis.computed = domFeatures;
        vis.screenshots = {
          desktop: path.relative(PROJECT_ROOT, desktopPng).replace(/\\/g, '/'),
          mobile: path.relative(PROJECT_ROOT, mobilePng).replace(/\\/g, '/'),
        };
        inv.capturedScreenshots = {
          status: 'PASS',
          desktopBytes: fs.statSync(desktopPng).size,
          mobileBytes: fs.statSync(mobilePng).size,
        };
      } catch (err) {
        inv.capturedScreenshots = { status: 'FAILED', reason: err.message };
      } finally {
        server.close();
      }
    }
  } finally {
    await browser.close();
  }

  const finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(BASELINE_DIR, 'historical-inventory.json'), JSON.stringify({ startedAt, finishedAt, totalSites: sites.length, inventory }, null, 2));
  fs.writeFileSync(path.join(BASELINE_DIR, 'historical-corpus.json'), JSON.stringify({ startedAt, finishedAt, totalSites: sites.length, sites: corpusSites }));
  fs.writeFileSync(path.join(BASELINE_DIR, 'historical-visual-baseline.json'), JSON.stringify({ startedAt, finishedAt, totalSites: sites.length, sites: visualBaseline }, null, 2));
  const passCount = inventory.filter((x) => x.capturedScreenshots?.status === 'PASS').length;
  console.log(`Baseline built: ${sites.length} sites scanned, ${passCount}/${sites.length} screenshot pairs captured.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
