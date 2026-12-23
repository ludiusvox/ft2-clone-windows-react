// Builds the GitHub Pages site (docs/index.html) from README.md.
// Usage: npm run build:site
// The README is the single source of truth; this script renders it with
// GitHub-markdown-style styling and prepends a hero + download section.
import { marked } from 'marked';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(root, 'docs');
const repo = 'ludiusvox/ft2-clone-windows-react';

const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const body = marked.parse(readme, { gfm: true });

fs.mkdirSync(docs, { recursive: true });
// The README references ./ai_studio_code.svg — keep it resolvable from docs/.
fs.copyFileSync(path.join(root, 'ai_studio_code.svg'), path.join(docs, 'ai_studio_code.svg'));
// The README references ./screenshot.png — keep it resolvable from docs/.
fs.copyFileSync(path.join(root, 'screenshot.png'), path.join(docs, 'screenshot.png'));

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vox Tracker on FT2 — Fasttracker II clone for Windows</title>
<meta name="description" content="A modern reimagining of the classic 1996 DOS music tracker FastTracker II: bit-exact C replayer engine, React + Tauri interface, sheet music view, resonance filter, VST2 FX chain, TB-808 drum machine.">
<link rel="icon" href="ai_studio_code.svg" type="image/svg+xml">
<style>
  :root {
    color-scheme: dark;
    --bg: #0d1117; --fg: #e6edf3; --muted: #9198a1; --border: #30363d;
    --card: #161b22; --accent: #4493f8; --btn: #238636; --btn-hover: #2ea043;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--bg); color: var(--fg);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
    font-size: 16px; line-height: 1.5; word-wrap: break-word;
  }
  .hero {
    text-align: center; padding: 48px 20px 8px;
    background: radial-gradient(1200px 400px at 50% -100px, rgba(56,139,253,0.15), transparent 70%);
  }
  .hero img { width: min(720px, 92vw); height: auto; }
  .hero h1 { margin: 18px 0 6px; font-size: 2em; border: none; }
  .hero p.tagline { color: var(--muted); max-width: 720px; margin: 0 auto 22px; }
  .dl-row { display: flex; gap: 12px; justify-content: center; flex-wrap: wrap; margin-bottom: 10px; }
  a.btn {
    display: inline-block; padding: 10px 22px; border-radius: 6px; font-weight: 600;
    text-decoration: none; border: 1px solid var(--border);
  }
  a.btn.primary { background: var(--btn); border-color: rgba(240,246,252,0.1); color: #fff; }
  a.btn.primary:hover { background: var(--btn-hover); }
  a.btn.secondary { background: var(--card); color: var(--fg); }
  a.btn.secondary:hover { border-color: #8b949e; }
  .req { color: var(--muted); font-size: 0.85em; margin-top: 8px; }
  main.markdown-body { max-width: 900px; margin: 0 auto; padding: 24px 20px 80px; }
  /* GitHub-markdown-style rendering */
  .markdown-body h1, .markdown-body h2 { padding-bottom: .3em; border-bottom: 1px solid var(--border); margin-top: 24px; margin-bottom: 16px; }
  .markdown-body h1 { font-size: 2em; } .markdown-body h2 { font-size: 1.5em; } .markdown-body h3 { font-size: 1.25em; }
  .markdown-body h1, .markdown-body h2, .markdown-body h3, .markdown-body h4 { font-weight: 600; }
  .markdown-body a { color: var(--accent); text-decoration: none; }
  .markdown-body a:hover { text-decoration: underline; }
  .markdown-body p > code, .markdown-body li > code, .markdown-body td > code {
    background: rgba(110,118,129,0.4); padding: .2em .4em; border-radius: 6px; font-size: 85%;
    font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
  }
  .markdown-body pre { background: var(--card); border: 1px solid var(--border); border-radius: 6px; padding: 16px; overflow-x: auto; }
  .markdown-body pre code { background: none; padding: 0; font-size: 85%; }
  .markdown-body table { border-collapse: collapse; max-width: 100%; }
  .markdown-body table th, .markdown-body table td { border: 1px solid var(--border); padding: 6px 13px; }
  .markdown-body table th { background: var(--card); font-weight: 600; }
  .markdown-body table tr:nth-child(2n) { background: rgba(22,27,34,0.5); }
  .markdown-body blockquote { border-left: 4px solid var(--border); color: var(--muted); margin: 0 0 16px; padding: 0 1em; }
  .markdown-body hr { border: none; border-top: 2px solid var(--border); margin: 24px 0; }
  .markdown-body img { max-width: 100%; }
  .markdown-body iframe { max-width: 100%; border: 1px solid var(--border); border-radius: 8px; display: block; margin: 0 auto 12px; }
  footer { text-align: center; color: var(--muted); font-size: .85em; padding: 0 20px 40px; }
  footer a { color: var(--accent); }
</style>
</head>
<body>
<header class="hero">
  <p align="center"><img src="ai_studio_code.svg" alt="Vox Tracker based on FT2"></p>
  <h1>Vox Tracker based on FT2</h1>
  <p class="tagline">A modern reimagining of the classic 1996 DOS music tracker <strong>FastTracker II</strong> — bit-exact C replayer engine with a fast React &amp; Tauri v2 interface.</p>
  <div class="dl-row">
    <a id="dl-setup" class="btn primary" href="https://github.com/${repo}/releases/latest/download/VoxTrackerOnFT2-Setup-0.1.0.exe">&#x2B07; Download for Windows <span id="dl-ver"></span></a>
    <a class="btn secondary" href="https://github.com/${repo}/releases">All releases</a>
    <a class="btn secondary" href="https://github.com/${repo}">Source on GitHub</a>
  </div>
  <p class="req">Windows 10/11 &middot; x64 &middot; installer bundles the app + SDL2 runtime DLL &middot; WebView2 runtime required (preinstalled on Windows 11)</p>
</header>
<main class="markdown-body">
${body}
</main>
<footer>
  Vox Tracker on FT2 &mdash; <a href="https://github.com/${repo}">github.com/${repo}</a>
</footer>
<script>
// Keep the download button pointed at the newest release asset.
fetch('https://api.github.com/repos/${repo}/releases/latest', { headers: { 'Accept': 'application/vnd.github+json' } })
  .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error(r.status)); })
  .then(function (rel) {
    document.getElementById('dl-ver').textContent = rel.tag_name;
    var asset = (rel.assets || []).filter(function (a) { return /Setup-.*\\.exe$/i.test(a.name); })[0];
    if (asset) document.getElementById('dl-setup').href = asset.browser_download_url;
  })
  .catch(function () { /* keep the static fallback link */ });
</script>
</body>
</html>
`;

fs.writeFileSync(path.join(docs, 'index.html'), html);
console.log('docs/index.html written (' + html.length + ' bytes)');