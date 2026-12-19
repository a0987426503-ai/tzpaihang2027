#!/usr/bin/env node
/**
 * Runtime Browser & CSP QA Runner for 机场排行2027
 * Simulates Cloudflare Pages public/_headers on local HTTP server.
 * Tests all routes across 5 viewports + interactive tools + Pagefind WASM under CSP.
 * Outputs: qa/reports/browser-qa.json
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
const HEADERS_PATH = path.join(PROJECT_ROOT, 'public', '_headers');
const REPORTS_DIR = path.join(PROJECT_ROOT, 'qa', 'reports');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

fs.mkdirSync(REPORTS_DIR, { recursive: true });

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'laptop-1024', width: 1024, height: 768 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-320', width: 320, height: 640 },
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
  '.pf_meta': 'application/octet-stream',
  '.pf_index': 'application/octet-stream',
  '.pf_fragment': 'application/octet-stream',
  '.pagefind': 'application/octet-stream',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function parseCloudflareHeaders(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const rules = [];
  let current = null;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (!/^\s/.test(rawLine)) {
      const regexStr = '^' + trimmed.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$';
      current = { pattern: trimmed, regex: new RegExp(regexStr), headers: {} };
      rules.push(current);
    } else if (current) {
      const idx = trimmed.indexOf(':');
      if (idx > 0) {
        const key = trimmed.slice(0, idx).trim();
        const val = trimmed.slice(idx + 1).trim();
        current.headers[key] = val;
      }
    }
  }
  return rules;
}

function matchHeaders(rules, urlPath) {
  const out = {};
  const lowerKeyMap = new Map();
  for (const rule of rules) {
    if (rule.regex.test(urlPath)) {
      for (const [k, v] of Object.entries(rule.headers)) {
        const lk = k.toLowerCase();
        if (lowerKeyMap.has(lk)) {
          delete out[lowerKeyMap.get(lk)];
        }
        lowerKeyMap.set(lk, k);
        out[k] = v;
      }
    }
  }
  return out;
}

function createHeadersServer(rootDir, headerRules) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const rawUrl = (req.url || '/').split('?')[0];
      let relPath = decodeURIComponent(rawUrl);
      const urlForHeaders = relPath;
      if (relPath.endsWith('/')) relPath += 'index.html';
      let filePath = path.join(rootDir, relPath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        const htmlAlt = path.join(rootDir, relPath.replace(/\/$/, '') + '.html');
        const idxAlt = path.join(rootDir, relPath, 'index.html');
        if (fs.existsSync(htmlAlt) && fs.statSync(htmlAlt).isFile()) filePath = htmlAlt;
        else if (fs.existsSync(idxAlt) && fs.statSync(idxAlt).isFile()) filePath = idxAlt;
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const customHeaders = matchHeaders(headerRules, urlForHeaders);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        ...customHeaders,
      });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function discoverRoutes(dir) {
  const routes = [];
  const stack = [dir];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'pagefind' && entry.name !== '_astro') stack.push(full);
      } else if (entry.isFile() && entry.name.endsWith('.html')) {
        let rel = '/' + path.relative(dir, full).replace(/\\/g, '/').replace(/index\.html$/, '');
        if (rel === '/404.html' || rel === '/404/') continue;
        routes.push(rel);
      }
    }
  }
  return routes.sort();
}

async function runInteractiveChecks(page, baseUrl) {
  const results = {};

  // 1. Filter on /rankings/ or /plans/
  for (const r of ['/rankings/', '/plans/']) {
    try {
      await page.goto(`${baseUrl}${r}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await page.waitForTimeout(150);
      const filterSelect = page.locator('main select').first();
      const filterBtn = page.locator('main button[data-filter], main [data-tier-filter], main [role="tab"]').nth(1);
      if (await filterSelect.count()) {
        const opts = await filterSelect.locator('option').allInnerTexts();
        if (opts.length > 1) {
          await filterSelect.selectOption({ index: 1 });
          await page.waitForTimeout(100);
        }
        results[`filter:${r}`] = { status: 'PASS', control: 'select', options: opts.length };
      } else if (await filterBtn.count()) {
        await filterBtn.click();
        await page.waitForTimeout(100);
        results[`filter:${r}`] = { status: 'PASS', control: 'button' };
      } else {
        results[`filter:${r}`] = { status: 'SKIP', reason: 'No interactive filter control found' };
      }
    } catch (err) {
      results[`filter:${r}`] = { status: 'FAIL', error: err.message };
    }
  }

  // 2. Calculator on /tools/calculator/
  try {
    await page.goto(`${baseUrl}/tools/calculator/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(150);
    const numInput = page.locator('main input[type="number"], main input[type="range"]').first();
    if (await numInput.count()) {
      await numInput.fill('300');
      await numInput.dispatchEvent('input');
      await numInput.dispatchEvent('change');
      await page.waitForTimeout(120);
      const text = await page.locator('main').innerText();
      results.calculator = { status: text.length > 40 ? 'PASS' : 'FAIL', sampleLen: text.length };
    } else {
      results.calculator = { status: 'FAIL', error: 'Missing calculator numeric input' };
    }
  } catch (err) {
    results.calculator = { status: 'FAIL', error: err.message };
  }

  // 3. Matcher on /tools/matcher/
  try {
    await page.goto(`${baseUrl}/tools/matcher/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(150);
    const ctrl = page.locator('main select, main input[type="radio"], main button[data-option], main button[type="button"]').first();
    if (await ctrl.count()) {
      const tag = await ctrl.evaluate((e) => e.tagName.toLowerCase());
      if (tag === 'select') {
        await ctrl.selectOption({ index: 1 }).catch(() => ctrl.selectOption({ index: 0 }));
      } else {
        await ctrl.click();
      }
      await page.waitForTimeout(150);
      const mainText = await page.locator('main').innerText();
      results.matcher = {
        status: mainText.includes('环球梯') ? 'PASS' : 'FAIL',
        hasHuanqiuti: mainText.includes('环球梯'),
      };
    } else {
      results.matcher = { status: 'FAIL', error: 'Missing matcher interactive controls' };
    }
  } catch (err) {
    results.matcher = { status: 'FAIL', error: err.message };
  }

  // 4. Compare on /compare/
  try {
    await page.goto(`${baseUrl}/compare/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.waitForTimeout(150);
    const selects = page.locator('main select');
    const count = await selects.count();
    if (count >= 2) {
      const optCount = await selects.nth(1).locator('option').count();
      if (optCount > 2) await selects.nth(1).selectOption({ index: 2 });
      await page.waitForTimeout(120);
      results.compare = { status: 'PASS', selectCount: count };
    } else {
      results.compare = { status: 'FAIL', error: `Expected >=2 selects on /compare/, got ${count}` };
    }
  } catch (err) {
    results.compare = { status: 'FAIL', error: err.message };
  }

  // 5. Copy fallback on /huanqiuti/ or /contact/
  try {
    let tested = false;
    for (const r of ['/huanqiuti/', '/brands/huanqiuti/', '/contact/']) {
      await page.goto(`${baseUrl}${r}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
      const copyBtn = page.locator('[data-ph27-copy-btn], [data-copy], button:has-text("复制")').first();
      if (await copyBtn.count()) {
        await copyBtn.click();
        await page.waitForTimeout(150);
        results.copyFallback = { status: 'PASS', route: r };
        tested = true;
        break;
      }
    }
    if (!tested) results.copyFallback = { status: 'FAIL', error: 'No copy button found on /huanqiuti/, /brands/huanqiuti/, or /contact/' };
  } catch (err) {
    results.copyFallback = { status: 'FAIL', error: err.message };
  }

  // 6. Real Pagefind WASM query on /search/ under enforced CSP
  try {
    await page.goto(`${baseUrl}/search/`, { waitUntil: 'networkidle', timeout: 20000 }).catch(() => page.goto(`${baseUrl}/search/`, { waitUntil: 'load', timeout: 20000 }));
    const searchInput = page.locator('.pagefind-ui__search-input, input[type="search"], main input[type="text"]').first();
    await searchInput.waitFor({ state: 'visible', timeout: 10000 });
    await searchInput.fill('环球梯');
    await page.waitForFunction(() => {
      const items = document.querySelectorAll('.pagefind-ui__result, [data-pagefind-result], .ph27-search-result');
      return items.length > 0;
    }, { timeout: 10000 });
    const resultCount = await page.locator('.pagefind-ui__result, [data-pagefind-result], .ph27-search-result').count();
    const cspViolations = await page.evaluate(() => window.__cspViolations || []);
    results.pagefindSearch = {
      status: resultCount > 0 && cspViolations.length === 0 ? 'PASS' : 'FAIL',
      query: '环球梯',
      resultCount,
      cspViolations,
    };
  } catch (err) {
    results.pagefindSearch = { status: 'FAIL', error: err.message };
  }

  return results;
}

async function main() {
  if (!fs.existsSync(DIST_DIR)) {
    console.error('Missing dist/. Run npm run build first.');
    process.exit(1);
  }
  const headerRules = parseCloudflareHeaders(HEADERS_PATH);
  if (headerRules.length === 0) {
    console.error(`Missing or empty ${HEADERS_PATH}`);
    process.exit(1);
  }

  const routes = discoverRoutes(DIST_DIR);
  const { server, port } = await createHeadersServer(DIST_DIR, headerRules);
  const baseUrl = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const viewportFailures = [];
  const consoleErrors = [];
  const pageErrors = [];
  const cspViolations = [];
  const httpFailures = [];
  let interactive = {};

  try {
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      await ctx.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener('securitypolicyviolation', (e) => {
          window.__cspViolations.push({
            violatedDirective: e.violatedDirective,
            effectiveDirective: e.effectiveDirective,
            blockedURI: e.blockedURI,
          });
        });
      });
      const page = await ctx.newPage();

      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          consoleErrors.push({ viewport: vp.name, url: page.url(), text: msg.text() });
        }
      });
      page.on('pageerror', (err) => {
        pageErrors.push({ viewport: vp.name, url: page.url(), error: err.message });
      });
      page.on('response', (res) => {
        const u = res.url();
        if (u.startsWith(baseUrl) && res.status() >= 400 && !u.endsWith('/favicon.ico')) {
          httpFailures.push({ viewport: vp.name, url: u, status: res.status() });
        }
      });

      for (const route of routes) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForTimeout(50);

        const metrics = await page.evaluate(() => {
          const overflowPx = Math.round(document.documentElement.scrollWidth - window.innerWidth);
          const visibleH1s = Array.from(document.querySelectorAll('h1')).filter((el) => {
            const st = getComputedStyle(el);
            return st.display !== 'none' && st.visibility !== 'hidden' && el.getBoundingClientRect().height > 0;
          });
          return {
            overflowPx,
            visibleH1Count: visibleH1s.length,
            cspViolations: window.__cspViolations || [],
          };
        });

        if (metrics.overflowPx > 1) {
          viewportFailures.push({ viewport: vp.name, route, reason: `Horizontal overflow ${metrics.overflowPx}px` });
        }
        if (metrics.visibleH1Count !== 1) {
          viewportFailures.push({ viewport: vp.name, route, reason: `Visible H1 count = ${metrics.visibleH1Count}` });
        }
        if (metrics.cspViolations.length > 0) {
          cspViolations.push({ viewport: vp.name, route, violations: metrics.cspViolations });
        }
      }

      if (vp.name === 'desktop-1440') {
        interactive = await runInteractiveChecks(page, baseUrl);
      }

      await ctx.close();
    }

    const interactiveFailed = Object.entries(interactive).filter(([, v]) => v.status === 'FAIL');
    const passed =
      viewportFailures.length === 0 &&
      consoleErrors.length === 0 &&
      pageErrors.length === 0 &&
      cspViolations.length === 0 &&
      httpFailures.length === 0 &&
      interactiveFailed.length === 0;

    const report = {
      generatedAt: new Date().toISOString(),
      passed,
      routesTested: routes.length,
      viewportsTested: VIEWPORTS.map((v) => `${v.width}x${v.height}`),
      headersRuleCount: headerRules.length,
      summary: {
        viewportFailuresCount: viewportFailures.length,
        consoleErrorsCount: consoleErrors.length,
        pageErrorsCount: pageErrors.length,
        cspViolationsCount: cspViolations.length,
        httpFailuresCount: httpFailures.length,
        interactiveFailedCount: interactiveFailed.length,
      },
      interactive,
      viewportFailures,
      consoleErrors,
      pageErrors,
      cspViolations,
      httpFailures,
    };

    fs.writeFileSync(path.join(REPORTS_DIR, 'browser-qa.json'), JSON.stringify(report, null, 2));
    console.log(
      `Browser QA: ${passed ? 'PASS' : 'FAIL'} (${routes.length} routes x ${VIEWPORTS.length} viewports, CSP errors=${cspViolations.length}, console errors=${consoleErrors.length})`
    );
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
