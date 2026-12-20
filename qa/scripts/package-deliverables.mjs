#!/usr/bin/env node
/**
 * Build & Independently Verify the 3 TASK 01 Deliverable ZIP Archives:
 * 1. Source ZIP (via git archive on HEAD SHA)
 * 2. Visual Evidence ZIP (screenshots, collages, visual-diff reports, baseline metadata)
 * 3. QA Evidence ZIP (brief, manifest, scripts, all QA/SEO/originality/browser/npm/git reports)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DELIVERABLES_DIR = path.join(PROJECT_ROOT, 'qa', 'deliverables');
const ARTIFACTS_DIR = path.join(PROJECT_ROOT, 'qa', 'artifacts');
const REPORTS_DIR = path.join(PROJECT_ROOT, 'qa', 'reports');
const BASELINE_DIR = path.join(PROJECT_ROOT, 'qa', 'baseline');

function runGit(args) {
  return execFileSync('git', args, { cwd: PROJECT_ROOT, encoding: 'utf8' }).trim();
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const buf = fs.readFileSync(filePath);
  hash.update(buf);
  return { sha256: hash.digest('hex'), size: buf.length };
}

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const stack = [dir];
  while (stack.length > 0) {
    const cur = stack.pop();
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) out.push(full);
    }
  }
  return out.sort();
}

function copyFileIntoStage(srcAbs, stageRoot, relDest) {
  if (!fs.existsSync(srcAbs)) {
    throw new Error(`Missing required deliverable source file: ${srcAbs}`);
  }
  const destAbs = path.join(stageRoot, relDest);
  fs.mkdirSync(path.dirname(destAbs), { recursive: true });
  fs.copyFileSync(srcAbs, destAbs);
}

function copyDirFilteredIntoStage(srcDirAbs, stageRoot, relBase, filterFn = () => true) {
  for (const fileAbs of walkFiles(srcDirAbs)) {
    const rel = path.relative(srcDirAbs, fileAbs).replace(/\\/g, '/');
    if (!filterFn(rel, fileAbs)) continue;
    copyFileIntoStage(fileAbs, stageRoot, path.posix.join(relBase, rel));
  }
}

function writeManifestAndChecksums(stageDir, readmeText) {
  fs.writeFileSync(path.join(stageDir, 'README.md'), readmeText, 'utf8');
  const payloadFiles = walkFiles(stageDir)
    .map((abs) => path.relative(stageDir, abs).replace(/\\/g, '/'))
    .sort();

  const manifestLines = [
    '# MANIFEST.txt',
    `# GeneratedAt: ${new Date().toISOString()}`,
    `# TotalEntries: ${payloadFiles.length}`,
    '# Format: <sha256> | <bytes> | <relative_path>',
    '',
  ];
  const checksumLines = [];

  for (const rel of payloadFiles) {
    const abs = path.join(stageDir, rel);
    const { sha256, size } = sha256File(abs);
    manifestLines.push(`${sha256} | ${size} | ${rel}`);
    checksumLines.push(`${sha256}  ${rel}`);
  }

  fs.writeFileSync(path.join(stageDir, 'MANIFEST.txt'), manifestLines.join('\n') + '\n', 'utf8');
  fs.writeFileSync(path.join(stageDir, 'SHA256SUMS.txt'), checksumLines.join('\n') + '\n', 'utf8');
  return payloadFiles;
}

function runPsScript(scriptBody) {
  const encoded = Buffer.from(scriptBody, 'utf16le').toString('base64');
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    cwd: PROJECT_ROOT,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  }).trim();
}

function createZipUtf8(stageDir, zipPath) {
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  const ps = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory('${stageDir.replace(/'/g, "''")}', '${zipPath.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, $false, [System.Text.Encoding]::UTF8)
if (-not (Test-Path '${zipPath.replace(/'/g, "''")}')) { throw 'ZIP creation failed' }
Write-Output 'ZIP_CREATED_OK'
`;
  const res = runPsScript(ps);
  if (!res.includes('ZIP_CREATED_OK')) {
    throw new Error(`Failed creating ZIP ${zipPath}: ${res}`);
  }
}

function testAndExtractZip(zipPath, extractDir) {
  fs.rmSync(extractDir, { recursive: true, force: true });
  fs.mkdirSync(extractDir, { recursive: true });
  const ps = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open('${zipPath.replace(/'/g, "''")}', [System.IO.Compression.ZipArchiveMode]::Read, [System.Text.Encoding]::UTF8)
$entryCount = 0
$buf = New-Object byte[] 65536
try {
  foreach ($entry in $zip.Entries) {
    if ([string]::IsNullOrEmpty($entry.Name)) { continue }
    $entryCount++
    $stream = $entry.Open()
    try {
      while ($stream.Read($buf, 0, $buf.Length) -gt 0) {}
    } finally {
      $stream.Dispose()
    }
  }
} finally {
  $zip.Dispose()
}
[System.IO.Compression.ZipFile]::ExtractToDirectory('${zipPath.replace(/'/g, "''")}', '${extractDir.replace(/'/g, "''")}', [System.Text.Encoding]::UTF8)
Write-Output "INTEGRITY_OK:$entryCount"
`;
  const out = runPsScript(ps);
  const m = out.match(/INTEGRITY_OK:(\d+)/);
  if (!m) {
    throw new Error(`ZIP integrity test failed for ${zipPath}: ${out}`);
  }
  return Number(m[1]);
}

function scanSensitiveInExtracted(extractDir, zipKind) {
  const textExt = new Set(['.astro', '.ts', '.tsx', '.js', '.mjs', '.json', '.md', '.css', '.html', '.txt', '.csv', '.log', '.xml', '.yml', '.yaml']);
  const userPathRe = new RegExp(['[A-Za-z]:\\\\', 'Users\\\\'].join(''), 'g');
  const workspacePathRe = new RegExp(['[A-Za-z]:\\\\', '公司', '赞助'].join(''), 'gi');
  const tokenRe = new RegExp([
    '(?:ghp|gho|github_pat)' + '_[A-Za-z0-9_]{20,}',
    'AIza' + '[A-Za-z0-9_-]{25,}',
    'sk-(?:live|proj|test)-' + '[A-Za-z0-9]{16,}',
    'BEGIN [A-Z ]*PRIVATE' + ' KEY',
  ].join('|'), 'g');
  const oldTgRe = new RegExp(['@ace', '668811'].join(''), 'gi');
  const banned15Re = new RegExp(['(?:环球梯[^。\\n]{0,30}15', '\\s*元|15', '\\s*元[^。\\n]{0,30}环球梯)'].join(''), 'gi');

  const hits = [];
  for (const abs of walkFiles(extractDir)) {
    const ext = path.extname(abs).toLowerCase();
    if (!textExt.has(ext)) continue;
    const rel = path.relative(extractDir, abs).replace(/\\/g, '/');
    const txt = fs.readFileSync(abs, 'utf8');

    for (const [label, re] of [
      ['userPath', userPathRe],
      ['workspacePath', workspacePathRe],
      ['secretToken', tokenRe],
      ['oldTelegram', oldTgRe],
      ['banned15Plan', banned15Re],
    ]) {
      const m = txt.match(re);
      if (m) {
        hits.push({ zipKind, file: rel, rule: label, matches: m.slice(0, 3) });
      }
    }
  }
  return hits;
}

function verifyPngHeader(absPath) {
  const fd = fs.openSync(absPath, 'r');
  const buf = Buffer.alloc(8);
  fs.readSync(fd, buf, 0, 8, 0);
  fs.closeSync(fd);
  return buf.toString('hex') === '89504e470d0a1a0a';
}

function main() {
  const skipVisual = process.argv.includes('--skip-visual');
  const taskArg = process.argv.find((a) => a.startsWith('--task='));
  const qaVerify = JSON.parse(fs.readFileSync(path.join(REPORTS_DIR, 'qa-verify.json'), 'utf8'));
  const taskTag = taskArg
    ? taskArg.slice('--task='.length)
    : (qaVerify.summary?.publishedArticleCount >= 200 ? 'task02-04' : qaVerify.summary?.publishedArticleCount >= 140 ? 'task02-03' : qaVerify.summary?.publishedArticleCount >= 40 ? 'task02-02' : qaVerify.summary?.publishedArticleCount > 0 ? 'task02-01' : 'task01');
  const isIncrementalTask = taskTag !== 'task01';
  const fullSha = runGit(['rev-parse', 'HEAD']);
  if (!/^[0-9a-f]{40}$/i.test(fullSha)) {
    throw new Error(`Invalid Git HEAD SHA: ${fullSha}`);
  }
  const shortSha = fullSha.slice(0, 7);
  const dirty = runGit(['status', '--porcelain']);
  if (dirty.length > 0) {
    throw new Error(`Git working tree is not clean:\n${dirty}`);
  }
  const remotes = runGit(['remote', '-v']);
  if (remotes.length > 0) {
    throw new Error(`Git remotes must be empty:\n${remotes}`);
  }

  const lsTreeRaw = runGit(['ls-tree', '-r', '-l', fullSha]);
  const gitTreeFiles = lsTreeRaw
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^\d+\s+blob\s+[0-9a-f]+\s+(\d+)\t(.+)$/);
      if (!m) throw new Error(`Unexpected git ls-tree line: ${line}`);
      return { size: Number(m[1]), path: m[2] };
    });

  fs.mkdirSync(DELIVERABLES_DIR, { recursive: true });
  for (const existing of fs.readdirSync(DELIVERABLES_DIR)) {
    if (!existing.includes(`-${taskTag}-`)) continue;
    if (skipVisual && existing.includes('-visual-')) continue;
    fs.rmSync(path.join(DELIVERABLES_DIR, existing), { recursive: true, force: true });
  }

  const stageVisual = path.join(ARTIFACTS_DIR, 'stage-visual');
  const stageQa = path.join(ARTIFACTS_DIR, 'stage-qa');
  const unzipRoot = path.join(ARTIFACTS_DIR, 'unzip-verify');
  fs.rmSync(stageVisual, { recursive: true, force: true });
  fs.rmSync(stageQa, { recursive: true, force: true });
  fs.rmSync(unzipRoot, { recursive: true, force: true });
  fs.mkdirSync(stageVisual, { recursive: true });
  fs.mkdirSync(stageQa, { recursive: true });

  // Read summary stats for READMEs
  const origReport = JSON.parse(fs.readFileSync(path.join(REPORTS_DIR, 'originality-baseline.json'), 'utf8'));
  const visualReport = JSON.parse(fs.readFileSync(path.join(REPORTS_DIR, 'visual-diff.json'), 'utf8'));
  const browserReport = JSON.parse(fs.readFileSync(path.join(REPORTS_DIR, 'browser-qa.json'), 'utf8'));
  const histInv = JSON.parse(fs.readFileSync(path.join(BASELINE_DIR, 'historical-inventory.json'), 'utf8'));

  // 1. Build Source ZIP via git archive
  const sourceZipName = `tizipaihang2027-${taskTag}-source-${shortSha}.zip`;
  const sourceZipPath = path.join(DELIVERABLES_DIR, sourceZipName);
  execFileSync('git', ['archive', '--format=zip', '--output', sourceZipPath, fullSha], { cwd: PROJECT_ROOT });

  // 2. Stage & Build Visual Evidence ZIP (unless --skip-visual preserves existing unchanged visual archive)
  let visualZipName;
  let visualZipPath;
  let visualManifestEntries = [];
  let visualExpectedSha = fullSha;

  if (skipVisual) {
    const existingVisual = fs
      .readdirSync(DELIVERABLES_DIR)
      .filter((f) => f.includes('-visual-') && f.endsWith('.zip'))
      .sort();
    if (existingVisual.length !== 1) {
      throw new Error(`--skip-visual specified, expected 1 existing visual ZIP, found: ${existingVisual.join(', ')}`);
    }
    visualZipName = existingVisual[0];
    visualZipPath = path.join(DELIVERABLES_DIR, visualZipName);
    visualExpectedSha = null;
  } else {
    copyFileIntoStage(path.join(PROJECT_ROOT, 'qa', 'visual-differentiation-brief.md'), stageVisual, 'visual/qa/visual-differentiation-brief.md');
    copyFileIntoStage(path.join(PROJECT_ROOT, 'qa', 'scripts', 'check-template-diff.mjs'), stageVisual, 'visual/qa/scripts/check-template-diff.mjs');
    copyFileIntoStage(path.join(REPORTS_DIR, 'visual-diff.json'), stageVisual, 'visual/qa/reports/visual-diff.json');
    copyFileIntoStage(path.join(REPORTS_DIR, 'visual-diff.md'), stageVisual, 'visual/qa/reports/visual-diff.md');
    copyFileIntoStage(path.join(BASELINE_DIR, 'historical-inventory.json'), stageVisual, 'visual/qa/baseline/historical-inventory.json');
    copyDirFilteredIntoStage(path.join(ARTIFACTS_DIR, 'visual-diff'), stageVisual, 'visual/qa/artifacts/visual-diff', (rel) => rel.toLowerCase().endsWith('.png'));
    if (!isIncrementalTask) {
      copyFileIntoStage(path.join(BASELINE_DIR, 'historical-visual-baseline.json'), stageVisual, 'visual/qa/baseline/historical-visual-baseline.json');
      copyDirFilteredIntoStage(path.join(ARTIFACTS_DIR, 'historical-screenshots'), stageVisual, 'visual/qa/artifacts/historical-screenshots', (rel) => rel.toLowerCase().endsWith('.png'));
    }

    const visualReadme = [
      `# 梯子排行2027 (tizipaihang2027.click) — ${taskTag.toUpperCase()} Visual Evidence Archive`,
      '',
      `- **Site URL:** https://tizipaihang2027.click/`,
      `- **Git Commit SHA:** \`${fullSha}\``,
      `- **Short SHA:** \`${shortSha}\``,
      `- **Historical Blogs Compared:** ${visualReport.historicalSitesCompared} / ${histInv.totalSites || histInv.totalDirsScanned}`,
      `- **Max Visual/Template Similarity:** ${visualReport.maxSimilarityPct}% (Threshold <= 5.00%)`,
      `- **Closest Historical Site:** ${visualReport.top10?.[0]?.name || 'N/A'} (${visualReport.top10?.[0]?.similarityPct ?? 'N/A'}%)`,
      `- **Status:** ${visualReport.passed ? 'PASS' : 'FAIL'}`,
      ...(isIncrementalTask
        ? [
            `- **Incremental Scope Note:** This ${taskTag.toUpperCase()} visual archive includes fresh current-site desktop (1440x900) and mobile (390x844) screenshots (including the new article template and updated /articles/ index), updated Top 1-10 comparison collages, and updated 41-site visual-diff reports bound to \`${fullSha}\`. Unchanged historical baseline assets (82 historical PNGs & historical-visual-baseline.json from \`f1236ca\`) were not redundantly re-packed and remain archived in \`tizipaihang2027-task01-visual-f1236ca.zip\` (SHA-256: \`8bb62752c88d0e1092907d37817baf32841e341a68e118275e1b76b1f5d4d755\`).`,
          ]
        : [
            '- **Full Scope:** Includes current desktop (1440x900) and mobile (390x844) screenshots, Top 1-5 and Top 6-10 side-by-side comparison collages, and all 41 historical baseline screenshots.',
          ]),
      '',
    ].join('\n');
    visualManifestEntries = writeManifestAndChecksums(stageVisual, visualReadme);
    visualZipName = `tizipaihang2027-${taskTag}-visual-${shortSha}.zip`;
    visualZipPath = path.join(DELIVERABLES_DIR, visualZipName);
    createZipUtf8(stageVisual, visualZipPath);
  }

  // 3. Stage & Build QA Evidence ZIP
  copyFileIntoStage(path.join(PROJECT_ROOT, 'qa', 'project-brief.json'), stageQa, 'qa/project-brief.json');
  copyFileIntoStage(path.join(PROJECT_ROOT, 'qa', 'project-manifest.json'), stageQa, 'qa/project-manifest.json');
  copyDirFilteredIntoStage(path.join(PROJECT_ROOT, 'qa', 'scripts'), stageQa, 'qa/scripts', (rel) => rel.endsWith('.mjs'));
  copyDirFilteredIntoStage(REPORTS_DIR, stageQa, 'qa/reports', (rel) => rel !== 'zip-verification.json');

  const qaReadme = [
    `# 梯子排行2027 (tizipaihang2027.click) — ${taskTag.toUpperCase()} QA Evidence Archive`,
    '',
    `- **Site URL:** https://tizipaihang2027.click/`,
    `- **Git Commit SHA:** \`${fullSha}\``,
    `- **Short SHA:** \`${shortSha}\``,
    `- **Built Static HTML Pages:** ${qaVerify.summary?.totalHtmlPages ?? 'N/A'} (Indexable: ${qaVerify.summary?.indexablePages ?? 'N/A'}, Sitemap loc: ${qaVerify.summary?.sitemapLocCount ?? 'N/A'})`,
    `- **Published Batch Articles:** ${qaVerify.summary?.publishedArticleCount ?? 0} (${(qaVerify.summary?.publishedArticleCount ?? 0) * 10} article FAQs)`,
    `- **FAQ Audit:** ${qaVerify.summary?.uniqueFaqQuestions ?? 'N/A'} unique / ${qaVerify.summary?.totalRenderedFaqs ?? 'N/A'} rendered (Min Chinese chars: >= 50)`,
    `- **Strict Content Overlap (41 Historical Sites):** clean site ${origReport.metrics?.cleanSiteOverlapPct ?? 'N/A'}%, max page ${origReport.metrics?.cleanMaxPageOverlapPct ?? 'N/A'}%, raw site ${origReport.metrics?.rawSiteOverlapPct ?? 'N/A'}%, synonym max ${origReport.metrics?.synonymMaxPageOverlapPct ?? 'N/A'}%`,
    `- **Visual Similarity (41 Historical Sites):** max ${visualReport.maxSimilarityPct}% (${visualReport.top10?.[0]?.name || 'N/A'} ${visualReport.top10?.[0]?.similarityPct ?? 'N/A'}%, archive: ${visualZipName})`,
    `- **Browser QA:** ${browserReport.routesTested} routes x ${browserReport.viewportsTested.length} viewports (CSP=${browserReport.summary?.cspViolationsCount ?? 0}, console=${browserReport.summary?.consoleErrorsCount ?? 0}, pageErrors=${browserReport.summary?.pageErrorsCount ?? 0})`,
    `- **Stop Boundary Confirmed:** ${taskTag.toUpperCase()} complete; stopped before next batch; no remote Git push, no Cloudflare deploy/DNS/SSL, no GSC/Bing actions.`,
    '',
  ].join('\n');
  const qaManifestEntries = writeManifestAndChecksums(stageQa, qaReadme);
  const qaZipName = `tizipaihang2027-${taskTag}-qa-${shortSha}.zip`;
  const qaZipPath = path.join(DELIVERABLES_DIR, qaZipName);
  createZipUtf8(stageQa, qaZipPath);

  // Clean staging dirs right away
  fs.rmSync(stageVisual, { recursive: true, force: true });
  fs.rmSync(stageQa, { recursive: true, force: true });

  // 4. Independent 6-point verification on all 3 ZIPs
  const verificationResults = [];

  for (const spec of [
    { kind: 'source', name: sourceZipName, zipPath: sourceZipPath, expectedGitFiles: gitTreeFiles, expectedSha: fullSha },
    { kind: 'visual', name: visualZipName, zipPath: visualZipPath, expectedManifestEntries: visualManifestEntries, expectedSha: visualExpectedSha },
    { kind: 'qa', name: qaZipName, zipPath: qaZipPath, expectedManifestEntries: qaManifestEntries, expectedSha: fullSha },
  ]) {
    const zipHash = sha256File(spec.zipPath);
    const extractDir = path.join(unzipRoot, spec.kind);
    const archiveEntryCount = testAndExtractZip(spec.zipPath, extractDir);
    const extractedFilesAbs = walkFiles(extractDir);
    const extractedRel = extractedFilesAbs.map((f) => path.relative(extractDir, f).replace(/\\/g, '/')).sort();

    let manifestCheck = { passed: true, missing: [], extra: [], hashMismatches: [], sizeMismatches: [], shaInReadme: true };

    if (spec.kind === 'source') {
      const expectedSet = new Set(spec.expectedGitFiles.map((f) => f.path));
      const actualSet = new Set(extractedRel);
      manifestCheck.missing = [...expectedSet].filter((p) => !actualSet.has(p));
      manifestCheck.extra = [...actualSet].filter((p) => !expectedSet.has(p));
      for (const gf of spec.expectedGitFiles) {
        const extPath = path.join(extractDir, gf.path);
        if (fs.existsSync(extPath)) {
          const st = fs.statSync(extPath);
          if (st.size !== gf.size) manifestCheck.sizeMismatches.push({ path: gf.path, expected: gf.size, actual: st.size });
        }
      }
      manifestCheck.passed =
        manifestCheck.missing.length === 0 &&
        manifestCheck.extra.length === 0 &&
        manifestCheck.sizeMismatches.length === 0;
    } else {
      const manifestRaw = fs.readFileSync(path.join(extractDir, 'MANIFEST.txt'), 'utf8');
      const checksumRaw = fs.readFileSync(path.join(extractDir, 'SHA256SUMS.txt'), 'utf8');
      const readmeRaw = fs.readFileSync(path.join(extractDir, 'README.md'), 'utf8');
      manifestCheck.shaInReadme = spec.expectedSha ? readmeRaw.includes(spec.expectedSha) : /Git Commit SHA[:*\s]*`[0-9a-f]{40}`/i.test(readmeRaw);

      const parsedManifest = manifestRaw
        .split(/\r?\n/)
        .filter((l) => l && !l.startsWith('#'))
        .map((l) => {
          const [sha256, bytesStr, rel] = l.split(' | ');
          return { sha256, bytes: Number(bytesStr), rel };
        });

      const parsedChecksums = new Map(
        checksumRaw
          .split(/\r?\n/)
          .filter(Boolean)
          .map((l) => {
            const idx = l.indexOf('  ');
            return [l.slice(idx + 2), l.slice(0, idx)];
          })
      );

      const expectedExtracted = new Set([...parsedManifest.map((m) => m.rel), 'MANIFEST.txt', 'SHA256SUMS.txt']);
      const actualSet = new Set(extractedRel);
      manifestCheck.missing = [...expectedExtracted].filter((p) => !actualSet.has(p));
      manifestCheck.extra = [...actualSet].filter((p) => !expectedExtracted.has(p));

      for (const m of parsedManifest) {
        const extPath = path.join(extractDir, m.rel);
        if (!fs.existsSync(extPath)) continue;
        const actual = sha256File(extPath);
        if (actual.size !== m.bytes) manifestCheck.sizeMismatches.push({ path: m.rel, expected: m.bytes, actual: actual.size });
        if (actual.sha256 !== m.sha256 || parsedChecksums.get(m.rel) !== m.sha256) {
          manifestCheck.hashMismatches.push({ path: m.rel, expected: m.sha256, actual: actual.sha256 });
        }
      }
      manifestCheck.passed =
        manifestCheck.shaInReadme &&
        manifestCheck.missing.length === 0 &&
        manifestCheck.extra.length === 0 &&
        manifestCheck.sizeMismatches.length === 0 &&
        manifestCheck.hashMismatches.length === 0;
    }

    // Key integrity checks per archive
    const keyIntegrityFailures = [];
    if (spec.kind === 'source') {
      for (const jsonRel of ['package.json', 'src/data/rankings.lock.json', 'src/data/huanqiuti-ssot.json', 'src/data/articles-plan.json']) {
        try {
          JSON.parse(fs.readFileSync(path.join(extractDir, jsonRel), 'utf8'));
        } catch (err) {
          keyIntegrityFailures.push(`${jsonRel}: ${err.message}`);
        }
      }
      for (const reqRel of ['astro.config.mjs', 'src/pages/index.astro', 'src/data/ssot.ts']) {
        const abs = path.join(extractDir, reqRel);
        if (!fs.existsSync(abs) || fs.statSync(abs).size === 0) keyIntegrityFailures.push(`${reqRel}: missing or empty`);
      }
    } else if (spec.kind === 'visual') {
      const jsonChecks = isIncrementalTask
        ? ['visual/qa/reports/visual-diff.json', 'visual/qa/baseline/historical-inventory.json']
        : ['visual/qa/reports/visual-diff.json', 'visual/qa/baseline/historical-visual-baseline.json', 'visual/qa/baseline/historical-inventory.json'];
      for (const jsonRel of jsonChecks) {
        try {
          JSON.parse(fs.readFileSync(path.join(extractDir, jsonRel), 'utf8'));
        } catch (err) {
          keyIntegrityFailures.push(`${jsonRel}: ${err.message}`);
        }
      }
      const pngPaths = extractedFilesAbs.filter((p) => p.toLowerCase().endsWith('.png'));
      const minPngs = isIncrementalTask ? 30 : 110;
      if (pngPaths.length < minPngs) {
        keyIntegrityFailures.push(`Expected >=${minPngs} PNGs in visual archive, found ${pngPaths.length}`);
      }
      for (const p of pngPaths) {
        if (!verifyPngHeader(p)) {
          keyIntegrityFailures.push(`Invalid PNG signature: ${path.relative(extractDir, p)}`);
        }
      }
    } else if (spec.kind === 'qa') {
      for (const jsonRel of [
        'qa/project-brief.json',
        'qa/project-manifest.json',
        'qa/reports/qa-verify.json',
        'qa/reports/originality-baseline.json',
        'qa/reports/visual-diff.json',
        'qa/reports/browser-qa.json',
        'qa/reports/npm-audit.json',
      ]) {
        try {
          JSON.parse(fs.readFileSync(path.join(extractDir, jsonRel), 'utf8'));
        } catch (err) {
          keyIntegrityFailures.push(`${jsonRel}: ${err.message}`);
        }
      }
      for (const reqRel of ['qa/reports/qa-all-run.log', 'qa/reports/git-audit.md', 'qa/reports/faq-audit.md', 'qa/reports/sitemap-audit.md']) {
        const abs = path.join(extractDir, reqRel);
        if (!fs.existsSync(abs) || fs.statSync(abs).size === 0) keyIntegrityFailures.push(`${reqRel}: missing or empty`);
      }
    }

    const sensitiveHits = scanSensitiveInExtracted(extractDir, spec.kind);

    const passed =
      archiveEntryCount === extractedRel.length &&
      manifestCheck.passed &&
      keyIntegrityFailures.length === 0 &&
      sensitiveHits.length === 0;

    verificationResults.push({
      kind: spec.kind,
      fileName: spec.name,
      relPath: path.relative(PROJECT_ROOT, spec.zipPath).replace(/\\/g, '/'),
      absPath: spec.zipPath,
      commitSha: fullSha,
      fileCount: extractedRel.length,
      archiveEntryCount,
      sizeBytes: zipHash.size,
      sizeMB: Number((zipHash.size / (1024 * 1024)).toFixed(2)),
      sha256: zipHash.sha256,
      zipIntegrityExitCode: 0,
      extractTestPassed: true,
      manifestCheck,
      keyIntegrityFailures,
      sensitiveHitsCount: sensitiveHits.length,
      sensitiveHits,
      passed,
    });
  }

  fs.rmSync(unzipRoot, { recursive: true, force: true });

  const allPassed = verificationResults.every((r) => r.passed);
  const summary = {
    generatedAt: new Date().toISOString(),
    commitSha: fullSha,
    shortSha,
    allPassed,
    zipVerificationExitCode: allPassed ? 0 : 1,
    archives: verificationResults,
  };

  fs.writeFileSync(path.join(REPORTS_DIR, 'zip-verification.json'), JSON.stringify(summary, null, 2), 'utf8');

  console.log(`\n[package-deliverables] Commit: ${fullSha}`);
  for (const r of verificationResults) {
    console.log(
      `  - ${r.kind.toUpperCase()}: ${r.fileName} | files=${r.fileCount} | bytes=${r.sizeBytes} (${r.sizeMB} MB) | sha256=${r.sha256} | keyFail=${r.keyIntegrityFailures.length} | sensHits=${r.sensitiveHitsCount} | passed=${r.passed}`
    );
    if (!r.passed) {
      console.error('    DETAILS:', JSON.stringify(r, null, 2));
    }
  }
  console.log(`[package-deliverables] OVERALL EXIT CODE: ${allPassed ? 0 : 1}`);
  process.exit(allPassed ? 0 : 1);
}

main();
