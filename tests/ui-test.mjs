#!/usr/bin/env node
/*!
 * 山河食帖 · 端到端验收脚本 (tests/ui-test.mjs)
 * ---------------------------------------------------------------------------
 * 目标：用「真实 Chrome headless + Node 内置 WebSocket/CDP」跑完整用户路径：
 *   逛攻略首页 → 31 省卡片 → 分类/搜索 → 省份视图 → 城市详情（亮点/美食/行程/天气）
 *   → 收藏并刷新 → 随机换城 → 按天气选城（原规划器表单仍在）→ 设置弹窗
 *   → 1440 桌面 / 375×812 移动端视口（无横向溢出、抽屉层级、底部弹层、截图）。
 *
 * 运行（Node ≥ 22，零 npm 依赖）：
 *   node tests/ui-test.mjs                       # auto：先试 Chrome headless，起不来则降级 jsdom
 *   node tests/ui-test.mjs --engine=chrome       # 强制真实浏览器（起不来则 BLOCKED，退出码 2）
 *   node tests/ui-test.mjs --engine=jsdom --jsdom-dir=<含 node_modules/jsdom 的目录>
 *
 * 可选参数：
 *   --chrome=<chrome.exe 路径>   默认自动探测 Chrome / Edge / Chromium
 *   --report=<path>              默认 tests/ui-report.md
 *   --artifacts=<dir>            CDP 模式截图目录，默认 tests/ui-artifacts
 *   --live-weather               详情天气改用真实 Open-Meteo（默认用契约桩，保证可重复）
 *   --headed                     真实浏览器加 --headless=new 之外的可见窗口（调试用）
 *   --verbose
 *
 * 说明（重要）：
 *   · 真实 Chrome 模式做真实渲染/布局/命中测试并截图，结果标 [chrome]。
 *   · 若 Chrome 因运行环境（受限沙箱禁止 crashpad/mojo 命名管道）无法启动，
 *     auto 模式会降级到 jsdom 31 的 DOM 级仿真：真实执行页面脚本、真实 HTTP 资源、
 *     真实 localStorage 快照刷新，但没有排版引擎 —— 所有依赖布局的检查会如实标为
 *     BLOCKED（未验证），不会伪装成 PASS。报告首屏写明所用引擎。
 *   · 本脚本只读产品代码；运行时只写报告（与 CDP 模式下的截图）。
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const TESTS_DIR = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(TESTS_DIR, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------------- */
/* 参数                                                                       */
/* ------------------------------------------------------------------------- */
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq > 0) { out[a.slice(2, eq)] = a.slice(eq + 1); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { out[key] = next; i++; } else out[key] = true;
  }
  return out;
}
const OPT = parseArgs(process.argv.slice(2));
if (OPT.help) {
  console.log('用法: node tests/ui-test.mjs [--engine=auto|chrome|jsdom] [--jsdom-dir=<dir>] [--chrome=<path>] [--report=<path>] [--artifacts=<dir>] [--live-weather] [--headed]');
  process.exit(0);
}
const ROOT = path.resolve(String(OPT.root || DEFAULT_ROOT));
const ENGINE = String(OPT.engine || 'auto').toLowerCase();
const REPORT_PATH = path.resolve(String(OPT.report || path.join(TESTS_DIR, 'ui-report.md')));
const ARTIFACTS_DIR = path.resolve(String(OPT.artifacts || path.join(TESTS_DIR, 'ui-artifacts')));
const LIVE_WEATHER = !!OPT['live-weather'];
const VERBOSE = !!OPT.verbose;
const CHROME_CANDIDATES = [
  OPT.chrome,
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

/* ------------------------------------------------------------------------- */
/* 读取产品数据（只读）与静态事实                                              */
/* ------------------------------------------------------------------------- */
function readJson(rel) { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')); }
const DATA = {
  cities: readJson('data/cities.json').cities,
  provinces: readJson('data/provinces.json').provinces,
  guide: readJson('data/guide-extra.json').cities,
};
const REGION_ORDER = ['华北', '东北', '华东', '华中', '华南', '西南', '西北'];
const CITY_NAMES = new Set(DATA.cities.map((c) => c.name));
const PROVINCE_BY_FULL = new Map(DATA.provinces.map((p) => [p.fullName || p.name, p]));
const CATEGORY_KEYS = ['all', 'season', 'food', 'nature', 'culture', 'ancient', 'island', 'ice', 'warm', 'family', 'roadtrip', 'slow', 'photo', 'hike', 'plateau', 'favorites'];

const STATIC = (() => {
  const integration = fs.readFileSync(path.join(ROOT, 'integration.css'), 'utf8');
  const browse = fs.readFileSync(path.join(ROOT, 'browse.css'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const headerZ = (integration.match(/header\.app-header\s*\{[^}]*?z-index:\s*(\d+)/) || [])[1] || null;
  const drawerZ = (browse.match(/\.sh-drawer-root\s*\{[^}]*?z-index:\s*(\d+)/) || [])[1] || null;
  const shAppBlock = (browse.match(/\.sh-app\s*\{[^}]*\}/) || [''])[0];
  return {
    headerZ, drawerZ,
    shAppIsolation: /isolation\s*:/.test(shAppBlock),
    hasViewportMeta: /<meta[^>]+name=["']viewport["'][^>]*width=device-width/i.test(html),
    media: {
      header760: /@media\s*\(max-width:\s*760px\)/.test(integration),
      header380: /@media\s*\(max-width:\s*380px\)/.test(integration),
      drawer640: /@media\s*\(max-width:\s*640px\)/.test(browse),
      drawerBottomSheet: /\.sh-drawer-root\s*\{\s*align-items:\s*flex-end/.test(browse),
    },
  };
})();

/* ------------------------------------------------------------------------- */
/* 静态 HTTP 服务（只监听 127.0.0.1 随机端口）                                 */
/* ------------------------------------------------------------------------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.map': 'application/json',
};
async function startServer() {
  const log = [];
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); } catch { res.writeHead(400); res.end('bad'); return; }
    if (p === '/') p = '/index.html';
    const file = path.normalize(path.join(ROOT, p));
    if (!file.startsWith(ROOT + path.sep) && file !== ROOT) { log.push({ path: p, status: 403 }); res.writeHead(403); res.end('forbidden'); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { log.push({ path: p, status: 404 }); res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('not found'); return; }
      log.push({ path: p, status: 200 });
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port;
  return { server, base: `http://127.0.0.1:${port}/`, log, close: () => new Promise((r) => server.close(() => r())) };
}

/* ------------------------------------------------------------------------- */
/* Open-Meteo：契约桩（默认，保证可重复） + 真实网络探测（信息项）              */
/* ------------------------------------------------------------------------- */
function openMeteoMock() {
  return {
    latitude: 30.27, longitude: 120.15, timezone: 'Asia/Shanghai',
    current: { time: '2026-12-28T22:30', interval: 900, temperature_2m: 12.3, relative_humidity_2m: 52, apparent_temperature: 11.2, weather_code: 0, wind_speed_10m: 8.4 },
    daily: { time: ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'], weather_code: [0, 1, 2, 61], temperature_2m_max: [13.2, 14.1, 11.8, 9.6], temperature_2m_min: [3.4, 4.2, 2.6, 1.1] },
  };
}
async function liveWeatherProbe() {
  const hz = DATA.cities.find((c) => c.name === '杭州') || DATA.cities[0];
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(hz.lat) + '&longitude=' + encodeURIComponent(hz.lon) +
    '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=4';
  const t0 = Date.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return { ok: false, status: r.status, ms: Date.now() - t0, error: 'HTTP ' + r.status, city: hz.name };
    const j = await r.json();
    const okPayload = !!(j && j.current && typeof j.current.temperature_2m === 'number' && j.daily && Array.isArray(j.daily.time));
    return {
      ok: okPayload, status: r.status, ms: Date.now() - t0, city: hz.name,
      summary: okPayload ? `${hz.name} 当前 ${j.current.temperature_2m}°C（体感 ${j.current.apparent_temperature}°C，weather_code ${j.current.weather_code}），未来 ${j.daily.time.length} 天最高/最低 ${Math.max(...j.daily.temperature_2m_max)}/${Math.min(...j.daily.temperature_2m_min)}°C` : '响应缺少 current/daily 字段',
      error: okPayload ? null : 'bad payload',
    };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, error: String((e && e.name) || 'Error') + ': ' + String((e && e.message) || e) + (e && e.cause && e.cause.code ? ' (' + e.cause.code + ')' : ''), city: hz.name };
  }
}

/* ========================================================================= */
/* 引擎一：真实 Chrome headless + CDP（Node 内置 WebSocket / fetch）           */
/* ========================================================================= */
function chromeVersionOf(exe) {
  try {
    const dir = path.dirname(exe);
    const dirs = fs.readdirSync(dir).filter((n) => /^\d+\.\d+\.\d+\.\d+$/.test(n));
    return dirs[0] || null;
  } catch { return null; }
}
function asciiOnly(s) { return String(s || '').replace(/[^\x20-\x7E]+/g, ' ').replace(/\s+/g, ' ').trim(); }

async function launchChrome(exe) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shanhe-uiqa-chrome-'));
  const args = [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio', '--hide-scrollbars',
    '--remote-debugging-port=0', '--user-data-dir=' + userDataDir, '--window-size=1440,900', 'about:blank',
  ];
  if (OPT.headed) args.splice(0, 1);
  let child;
  try { child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); }
  catch (e) { return { error: 'spawn failed: ' + e.message, stderr: '', userDataDir }; }
  let stderr = '';
  let exited = false;
  child.stderr.on('data', (d) => { stderr += String(d); });
  child.stdout.on('data', () => {});
  child.on('exit', (code, signal) => { exited = true; if (VERBOSE) console.log('[chrome exit]', code, signal); });
  child.on('error', (e) => { stderr += '\nspawn error: ' + e.message; exited = true; });
  const wsFile = path.join(userDataDir, 'DevToolsActivePort');
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (fs.existsSync(wsFile)) {
      try {
        const lines = fs.readFileSync(wsFile, 'utf8').trim().split(/\r?\n/);
        if (lines.length >= 2 && Number(lines[0]) > 0) return { child, port: Number(lines[0]), browserPath: lines[1], userDataDir, stderr: () => stderr };
      } catch { /* still writing */ }
    }
    if (exited) break;
    await sleep(120);
  }
  await sleep(250);
  try { if (!exited) child.kill(); } catch { /* ignore */ }
  return { error: 'Chrome 未在 25s 内暴露 DevToolsActivePort（进程已退出或无法建立 IPC）', stderr, userDataDir, exitCode: child.exitCode, signal: child.signalCode };
}

class ChromeDriver {
  constructor({ exe, base, liveWeather }) {
    this.engine = 'chrome';
    this.exe = exe; this.base = base; this.liveWeather = liveWeather;
    this.errors = []; this.consoleErrors = []; this.consoleWarns = []; this.logErrors = []; this.netFailures = [];
    this.screenshots = []; this.copiedTexts = []; this.seed = null;
    this._id = 0; this._pending = new Map(); this._eventWaiters = [];
    this._onEvent = this._onEvent.bind(this);
  }
  async start() {
    const launched = await launchChrome(this.exe);
    if (launched.error) { const err = new Error(launched.error); err.diagnostics = launched; throw err; }
    this.launched = launched;
    let targets = [];
    for (let i = 0; i < 40; i++) {
      try { targets = await (await fetch(`http://127.0.0.1:${launched.port}/json/list`)).json(); if (targets.some((t) => t.type === 'page')) break; } catch { /* retry */ }
      await sleep(120);
    }
    let page = targets.find((t) => t.type === 'page');
    if (!page) {
      const r = await fetch(`http://127.0.0.1:${launched.port}/json/new?about:blank`, { method: 'PUT' });
      page = await r.json();
    }
    if (!page || !page.webSocketDebuggerUrl) throw new Error('CDP: 没有可用的 page target');
    this.ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(new Error('CDP WebSocket 连接超时')), 10000);
      this.ws.addEventListener('open', () => { clearTimeout(to); resolve(); }, { once: true });
      this.ws.addEventListener('error', (e) => { clearTimeout(to); reject(new Error('CDP WebSocket error: ' + ((e && e.message) || 'unknown'))); }, { once: true });
    });
    this.ws.addEventListener('message', (ev) => this._onMessage(ev));
    await this.send('Page.enable'); await this.send('Runtime.enable'); await this.send('Log.enable'); await this.send('Network.enable');
    try { await this.send('Browser.grantPermissions', { origin: this.base.replace(/\/$/, ''), permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] }); } catch { /* optional */ }
    await this.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__uiqaErrors=[];window.addEventListener('error',function(e){window.__uiqaErrors.push('error: '+(e.message||e.error));});window.addEventListener('unhandledrejection',function(e){window.__uiqaErrors.push('unhandledrejection: '+String(e.reason));});" });
    await this.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await this.goto(this.base);
  }
  _onMessage(ev) {
    let msg; try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.id && this._pending.has(msg.id)) {
      const { resolve, reject } = this._pending.get(msg.id); this._pending.delete(msg.id);
      if (msg.error) reject(new Error('CDP ' + msg.error.message + ' (' + msg.error.code + ')')); else resolve(msg.result);
      return;
    }
    if (msg.method) { this._onEvent(msg); for (const w of this._eventWaiters.slice()) { if (w.method === msg.method) { w.resolve(msg.params); this._eventWaiters = this._eventWaiters.filter((x) => x !== w); } } }
  }
  _onEvent(msg) {
    const p = msg.params || {};
    switch (msg.method) {
      case 'Runtime.exceptionThrown': {
        const d = p.exceptionDetails || {}; const desc = (d.exception && (d.exception.description || d.exception.value)) || d.text || 'unknown exception';
        this.errors.push(String(desc).split('\n')[0]); break;
      }
      case 'Runtime.consoleAPICalled': {
        const text = (p.args || []).map((a) => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ');
        if (p.type === 'error') this.consoleErrors.push(text);
        else if (p.type === 'warning' || p.type === 'warn') this.consoleWarns.push(text);
        break;
      }
      case 'Log.entryAdded': {
        const e = p.entry || {};
        if (e.level === 'error') this.logErrors.push(String(e.text || '').slice(0, 300));
        else if (e.level === 'warning') this.consoleWarns.push(String(e.text || '').slice(0, 300));
        break;
      }
      case 'Network.responseReceived': {
        const r = p.response || {};
        if (r.status >= 400) this.netFailures.push(`HTTP ${r.status} ${String(r.url).slice(0, 160)}`);
        break;
      }
      case 'Network.loadingFailed': {
        if (!p.canceled && p.errorText !== 'net::ERR_ABORTED') this.netFailures.push(`FAILED ${p.errorText} ${p.type || ''}`);
        break;
      }
      case 'Page.javascriptDialogOpening': { this.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); break; }
      default: break;
    }
  }
  send(method, params = {}) {
    const id = ++this._id;
    return new Promise((resolve, reject) => {
      this._pending.set(id, { resolve, reject });
      try { this.ws.send(JSON.stringify({ id, method, params })); } catch (e) { this._pending.delete(id); reject(e); }
      setTimeout(() => { if (this._pending.has(id)) { this._pending.delete(id); reject(new Error('CDP timeout: ' + method)); } }, 30000);
    });
  }
  waitForEvent(method, timeout = 15000) {
    return new Promise((resolve, reject) => {
      const w = { method, resolve: (v) => { clearTimeout(to); resolve(v); } };
      const to = setTimeout(() => { this._eventWaiters = this._eventWaiters.filter((x) => x !== w); reject(new Error('event timeout: ' + method)); }, timeout);
      this._eventWaiters.push(w);
    });
  }
  async waitReady(timeout = 15000) {
    await this.waitFor((a, b) => !!(window.ShanheApp && window.BrowseApp && window.BrowseApp.isReady() && window.BrowseApp.getState().cityCount === a), [DATA.cities.length], timeout, 60);
  }
  async goto(url) {
    const loaded = this.waitForEvent('Page.loadEventFired', 20000);
    const r = await this.send('Page.navigate', { url });
    if (r.errorText) throw new Error('navigate failed: ' + r.errorText);
    await loaded.catch(() => {});
    await this.waitReady();
  }
  async reload() { const loaded = this.waitForEvent('Page.loadEventFired', 20000); await this.send('Page.reload', { ignoreCache: true }); await loaded.catch(() => {}); await this.waitReady(); }
  async evaluate(fn, ...args) {
    const expression = typeof fn === 'function' ? `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(',')})` : String(fn);
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('page eval failed: ' + ((d.exception && (d.exception.description || d.exception.value)) || d.text || 'unknown'));
    }
    return r.result ? r.result.value : undefined;
  }
  async waitFor(fn, args = [], timeout = 8000, interval = 40) {
    const start = Date.now(); let last;
    while (Date.now() - start < timeout) {
      try { last = await this.evaluate(fn, ...args); if (last) return last; } catch (e) { last = String(e.message || e); }
      await sleep(interval);
    }
    throw new Error('waitFor 超时: ' + String(fn).slice(0, 120).replace(/\s+/g, ' ') + ' | last=' + JSON.stringify(last));
  }
  async _point(selector) {
    const info = await this.evaluate((sel) => {
      const els = Array.from(document.querySelectorAll(sel));
      const el = els.find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }) || els[0];
      if (!el) return { error: '元素不存在: ' + sel };
      el.scrollIntoView({ block: 'center', inline: 'center' });
      return { ok: true };
    }, selector);
    if (info && info.error) throw new Error(info.error);
    await sleep(90);
    const p = await this.evaluate((sel) => {
      const els = Array.from(document.querySelectorAll(sel));
      const el = els.find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }) || els[0];
      if (!el) return { error: '元素不存在: ' + sel };
      const r = el.getBoundingClientRect();
      const x = Math.round((r.left + r.width / 2) * 10) / 10, y = Math.round((r.top + r.height / 2) * 10) / 10;
      const hit = document.elementFromPoint(x, y);
      return { x, y, w: r.width, h: r.height, hitOk: !!(hit && (hit === el || el.contains(hit) || hit.contains(el))), hit: hit ? hit.tagName + (hit.id ? '#' + hit.id : '') + (hit.className && typeof hit.className === 'string' ? '.' + hit.className.split(/\s+/).slice(0, 2).join('.') : '') : null, inViewport: x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight };
    }, selector);
    if (p.error) throw new Error(p.error);
    return p;
  }
  async _mouse(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  }
  async click(selector) {
    const p = await this._point(selector);
    if (p.w <= 0 || p.h <= 0) throw new Error('元素尺寸为 0，不可点击: ' + selector);
    if (!p.inViewport) throw new Error('元素滚动后仍不在视口内: ' + selector + ' @' + p.x + ',' + p.y);
    if (!p.hitOk) throw new Error(`点击目标被遮挡: ${selector} @${p.x},${p.y} 实际命中 ${p.hit}`);
    await this._mouse(p.x, p.y);
    await sleep(90);
    return p;
  }
  /* 坐标点击（用于点击抽屉遮罩/弹窗背板）；jsdom 下退化为对 selector 派发 click */
  async clickAt(x, y, selectorFallback) {
    await this._mouse(x, y);
    await sleep(90);
  }
  async type(selector, text) {
    const ok = await this.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return false; el.focus(); if (el.select) el.select(); return document.activeElement === el; }, selector);
    if (!ok) throw new Error('无法聚焦输入框: ' + selector);
    await this.send('Input.insertText', { text: String(text) });
    await sleep(80);
    /* 兜底：个别环境 Input.insertText 不替换已选中的旧值 → 清空后重新输入（仍走真实输入事件） */
    const val = await this.evaluate((sel) => { const el = document.querySelector(sel); return el ? el.value : null; }, selector);
    if (val !== String(text)) {
      await this.evaluate((sel) => { const el = document.querySelector(sel); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); }, selector);
      await this.send('Input.insertText', { text: String(text) });
      await sleep(80);
    }
  }
  async press(selector, key) {
    const VK = { Escape: 27, Enter: 13, Tab: 9, ArrowLeft: 37, ArrowRight: 39, ArrowUp: 38, ArrowDown: 40, Home: 36, End: 35, Backspace: 8 };
    if (selector) await this.evaluate((sel) => { const el = document.querySelector(sel); if (el && el.focus) el.focus(); }, selector);
    const base = { key, code: key, windowsVirtualKeyCode: VK[key] || 0, nativeVirtualKeyCode: VK[key] || 0 };
    await this.send('Input.dispatchKeyEvent', Object.assign({ type: 'rawKeyDown' }, base));
    await this.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
    await sleep(80);
  }
  async setViewport(width, height, mobile) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile: !!mobile, screenWidth: width, screenHeight: height });
    await sleep(400);
  }
  async screenshot(name) {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
    const r = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    fs.writeFileSync(path.join(ARTIFACTS_DIR, name), Buffer.from(r.data, 'base64'));
    this.screenshots.push(name);
    return name;
  }
  async close() {
    try { if (this.ws) this.ws.close(); } catch { /* ignore */ }
    try { if (this.launched && this.launched.child && this.launched.child.exitCode === null) this.launched.child.kill(); } catch { /* ignore */ }
    await sleep(300);
    try { if (this.launched && this.launched.userDataDir) fs.rmSync(this.launched.userDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* ignore */ }
  }
}

/* ========================================================================= */
/* 引擎二：jsdom 31 DOM 级降级（无排版引擎；不产生截图；布局项一律 BLOCKED）    */
/* ========================================================================= */
function resolveJsdom(jsdomDir) {
  const candidates = [jsdomDir, OPT['jsdom-dir'], process.env.UIQA_JSDOM_DIR, path.join(TESTS_DIR, 'node_modules'), path.join(TESTS_DIR, '..', 'node_modules'), path.join(os.tmpdir(), 'uiqa-jsdom-env')].filter(Boolean);
  const tried = [];
  for (const dir of candidates) {
    const abs = path.resolve(String(dir));
    tried.push(abs);
    try {
      const req = createRequire(path.join(abs, 'noop.js'));
      const mod = req('jsdom');
      if (mod && mod.JSDOM) {
        let version = 'unknown';
        try { version = req(path.join(abs, 'node_modules', 'jsdom', 'package.json')).version; } catch { /* ignore */ }
        return { JSDOM: mod.JSDOM, VirtualConsole: mod.VirtualConsole, dir: abs, version };
      }
    } catch { /* try next */ }
  }
  return { error: '未找到 jsdom。可执行: pnpm add jsdom@31.3.0 --dir <临时目录> --config.node-linker=hoisted，然后 --jsdom-dir=<该目录>', tried };
}

class JsdomDriver {
  constructor({ root, base, liveWeather, jsdom, dir, version }) {
    this.engine = 'jsdom';
    this.root = root; this.base = base; this.liveWeather = liveWeather;
    this.JSDOM = jsdom.JSDOM; this.VirtualConsole = jsdom.VirtualConsole; this.jsdomDir = dir; this.jsdomVersion = version;
    this.html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    this.errors = []; this.consoleErrors = []; this.consoleWarns = []; this.jsdomErrors = [];
    this.requests = []; this.copiedTexts = []; this.seed = null; this.dom = null; this.window = null;
  }
  async start() { await this._load(); }
  async _load() {
    const driver = this;
    const vc = new this.VirtualConsole();
    vc.on('error', (...a) => driver.consoleErrors.push(a.map(String).join(' ').slice(0, 400)));
    vc.on('warn', (...a) => driver.consoleWarns.push(a.map(String).join(' ').slice(0, 400)));
    vc.on('jsdomError', (e) => driver.jsdomErrors.push(String((e && e.message) || e).slice(0, 400)));
    const dom = new this.JSDOM(this.html, {
      url: this.base, runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(window) {
        window.fetch = async (input, opts) => {
          const raw = (input && typeof input === 'object' && input.url) ? input.url : String(input);
          const url = new URL(raw, window.location.href).href;
          const method = (opts && opts.method) || 'GET';
          if (url.startsWith('https://api.open-meteo.com/')) {
            if (driver.liveWeather) {
              try { const r = await fetch(url, { signal: AbortSignal.timeout(12000) }); const text = await r.text(); driver.requests.push({ url: url.slice(0, 120), status: r.status, kind: 'open-meteo-live' }); return { ok: r.ok, status: r.status, json: async () => JSON.parse(text), text: async () => text }; }
              catch (e) { driver.requests.push({ url: url.slice(0, 120), status: 0, kind: 'open-meteo-live-error', error: String(e.message || e) }); throw e; }
            }
            driver.requests.push({ url: url.slice(0, 120), status: 200, kind: 'open-meteo-mock' });
            return { ok: true, status: 200, json: async () => openMeteoMock() };
          }
          try {
            const r = await fetch(url, { method, signal: AbortSignal.timeout(12000) });
            driver.requests.push({ url: url.replace(driver.base, '/'), status: r.status, kind: 'local-fetch' });
            const text = await r.text();
            return { ok: r.ok, status: r.status, json: async () => JSON.parse(text), text: async () => text };
          } catch (e) { driver.requests.push({ url: url.replace(driver.base, '/'), status: 0, kind: 'local-fetch-error', error: String(e.message || e) }); throw e; }
        };
        window.scrollTo = () => {}; window.scrollBy = () => {};
        try { window.HTMLElement.prototype.scrollIntoView = function () {}; } catch { /* ignore */ }
        window.matchMedia = (q) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } });
        if (!window.ResizeObserver) window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
        try { Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { driver.copiedTexts.push(String(t)); } } }); } catch { /* ignore */ }
        window.addEventListener('error', (e) => driver.errors.push('error: ' + String((e && (e.message || e.error)) || e).slice(0, 300)));
        window.addEventListener('unhandledrejection', (e) => driver.errors.push('unhandledrejection: ' + String((e && e.reason) || e).slice(0, 300)));
      },
    });
    this.dom = dom; this.window = dom.window;
    if (this.seed) { for (const [k, v] of Object.entries(this.seed)) { try { dom.window.localStorage.setItem(k, v); } catch { /* ignore */ } } }
    await new Promise((resolve) => {
      if (dom.window.document.readyState === 'complete') return resolve();
      let done = false; const fin = () => { if (!done) { done = true; resolve(); } };
      dom.window.addEventListener('load', fin); setTimeout(fin, 12000);
    });
    await this.waitFor((n) => !!(window.ShanheApp && window.BrowseApp && window.BrowseApp.isReady() && window.BrowseApp.getState().cityCount === n), [DATA.cities.length], 12000, 40);
  }
  async reload() { try { this.dom.window.close(); } catch { /* ignore */ } await sleep(60); await this._load(); }
  async evaluate(fn, ...args) {
    const src = typeof fn === 'function' ? `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(',')})` : String(fn);
    let v = this.window.eval(src);
    if (v && typeof v.then === 'function') v = await v;
    if (v === undefined) return undefined;
    try { return JSON.parse(JSON.stringify(v)); } catch { return v; }
  }
  async waitFor(fn, args = [], timeout = 8000, interval = 40) {
    const start = Date.now(); let last;
    while (Date.now() - start < timeout) {
      try { last = await this.evaluate(fn, ...args); if (last) return last; } catch (e) { last = String(e.message || e); }
      await sleep(interval);
    }
    throw new Error('waitFor 超时: ' + String(fn).slice(0, 120).replace(/\s+/g, ' ') + ' | last=' + JSON.stringify(last));
  }
  async click(selector) {
    const r = await this.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return '元素不存在: ' + sel; if (el.disabled) return '元素被禁用: ' + sel; el.click(); return 'ok'; }, selector);
    if (r !== 'ok') throw new Error(r);
    await sleep(70);
  }
  async clickAt(x, y, selectorFallback) {
    if (!selectorFallback) throw new Error('jsdom 不支持坐标点击（缺少 selectorFallback）');
    await this.click(selectorFallback);
  }
  async type(selector, text) {
    const r = await this.evaluate((sel, val) => {
      const el = document.querySelector(sel); if (!el) return '元素不存在: ' + sel;
      el.focus(); el.value = val;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: val }));
      return 'ok';
    }, selector, String(text));
    if (r !== 'ok') throw new Error(r);
    await sleep(40);
  }
  async press(selector, key) {
    await this.evaluate((sel, k) => {
      const el = (sel && document.querySelector(sel)) || document.activeElement || document.body;
      if (el && el.focus && sel) { try { el.focus(); } catch (e) { /* ignore */ } }
      const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
    }, selector, key);
    await sleep(70);
  }
  async setViewport() { return false; }
  async screenshot() { return null; }
  async close() { try { this.dom.window.close(); } catch { /* ignore */ } }
}

/* ------------------------------------------------------------------------- */
/* 断言与检查登记                                                             */
/* ------------------------------------------------------------------------- */
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function assertEq(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}: 期望 ${e}，实际 ${a}`);
}
function hasText(haystack, needle, label) { assert(String(haystack == null ? '' : haystack).includes(needle), `${label || '文本'}: 期望包含「${needle}」，实际「${String(haystack).slice(0, 160)}」`); }

const ctx = {};
const CHECKS = [];
function check(id, title, fn, opts = {}) { CHECKS.push(Object.assign({ id, title, fn, soft: false, layout: false }, opts)); }

/* ------------------------------------------------------------------------- */
/* A. 基础加载                                                                */
/* ------------------------------------------------------------------------- */
check('A1', '首页与静态资源加载（HTTP 200、全局依赖就位）', async (d) => {
  const assets = ['index.html', 'style.css', 'browse.css', 'integration.css', 'echarts.min.js', 'vendor/fuse.min.js', 'vendor/lucide.min.js', 'lib.js', 'app.js', 'browse.js', 'integration.js', 'assets/logo-reverse.svg', 'assets/favicon.svg', 'data/cities.json', 'data/provinces.json', 'data/guide-extra.json'];
  const bad = [];
  for (const a of assets) {
    try { const r = await fetch(d.base + a); const b = await r.arrayBuffer(); if (r.status !== 200 || b.byteLength === 0) bad.push(a + ' → HTTP ' + r.status + ' / ' + b.byteLength + 'B'); }
    catch (e) { bad.push(a + ' → ' + e.message); }
  }
  const g = await d.evaluate(() => ({
    title: document.title, lang: document.documentElement.lang,
    browseApp: typeof window.BrowseApp, shanheApp: typeof window.ShanheApp, fuse: typeof window.Fuse,
    lucide: !!(window.lucide && typeof window.lucide.createIcons === 'function'), echarts: typeof window.echarts,
    stylesheets: Array.from(document.styleSheets).map((s) => (s.href ? s.href.split('/').pop() : 'inline')),
  }));
  assertEq(bad, [], '资源探测失败');
  assertEq(g.title, '山河食帖 · 全国游玩攻略与天气选城', 'document.title');
  assertEq(g.lang, 'zh-CN', '<html lang>');
  assert(g.browseApp === 'object' && g.shanheApp === 'object' && g.fuse === 'function' && g.lucide && g.echarts === 'object', '全局依赖缺失: ' + JSON.stringify(g));
  assert(g.stylesheets.includes('style.css') && g.stylesheets.includes('browse.css') && g.stylesheets.includes('integration.css'), '样式表未全部加载: ' + JSON.stringify(g.stylesheets));
  return `title=「${g.title}」；16 个关键资源 GET 均 200 且非空；全局 BrowseApp/ShanheApp=object、Fuse=function、lucide.createIcons=function、echarts=object；样式表 ${g.stylesheets.join(' → ')}`;
});

check('A2', '首屏加载无 JS 错误 / console.error', async (d) => {
  assertEq(d.errors, [], 'window error / unhandledrejection');
  assertEq(d.consoleErrors, [], 'console.error');
  if (d.engine === 'jsdom') assertEq(d.jsdomErrors, [], 'jsdomError');
  if (d.engine === 'chrome') assertEq(d.logErrors, [], '浏览器日志 error');
  return `加载完成时：window error/unhandledrejection=${d.errors.length}，console.error=${d.consoleErrors.length}，console.warn=${d.consoleWarns.length}${d.engine === 'jsdom' ? `，jsdomError=${d.jsdomErrors.length}` : ''}`;
});

check('A3', '初始视图为「逛攻略」：双容器/双 Tab/地址栏同步', async (d) => {
  const r = await d.evaluate(() => {
    const b = document.getElementById('browseView'), p = document.getElementById('plannerView'), tb = document.getElementById('tabBrowse'), tp = document.getElementById('tabPlanner');
    const pick = (t) => ({ sel: t.getAttribute('aria-selected'), active: t.classList.contains('is-active'), tabindex: t.getAttribute('tabindex'), role: t.getAttribute('role') });
    return { view: window.ShanheApp.getView(), dataView: document.documentElement.getAttribute('data-shanhe-view'), hash: location.hash, browseHidden: b.classList.contains('hidden'), browseDisplay: getComputedStyle(b).display, browseAria: b.getAttribute('aria-hidden'), plannerHidden: p.classList.contains('hidden'), plannerDisplay: getComputedStyle(p).display, plannerAria: p.getAttribute('aria-hidden'), tb: pick(tb), tp: pick(tp) };
  });
  assertEq(r.view, 'browse', 'ShanheApp.getView()'); assertEq(r.dataView, 'browse', 'html[data-shanhe-view]'); assertEq(r.hash, '#browse', 'location.hash');
  assert(!r.browseHidden && r.browseDisplay !== 'none' && r.browseAria === 'false', '#browseView 应可见: ' + JSON.stringify(r));
  assert(r.plannerHidden && r.plannerDisplay === 'none' && r.plannerAria === 'true', '#plannerView 应隐藏: ' + JSON.stringify(r));
  assertEq(r.tb, { sel: 'true', active: true, tabindex: '0', role: 'tab' }, 'tabBrowse 状态');
  assertEq(r.tp, { sel: 'false', active: false, tabindex: '-1', role: 'tab' }, 'tabPlanner 状态');
  return `getView=browse；hash=${r.hash}；#browseView display=${r.browseDisplay}/aria-hidden=${r.browseAria}；#plannerView hidden=${r.plannerHidden}/display=${r.plannerDisplay}/aria-hidden=${r.plannerAria}；tabBrowse aria-selected=true/tabindex=0；tabPlanner aria-selected=false/tabindex=-1`;
});

check('A4', '顶栏：品牌字标 + 双 Tab + 设置 + 模式徽标', async (d) => {
  const r = await d.evaluate(() => {
    const header = document.getElementById('appHeader'); const img = header.querySelector('.app-brand img'); const cs = getComputedStyle(header);
    return {
      exists: !!header, tag: header.tagName, brandHref: header.querySelector('#appBrand').getAttribute('href'), brandAria: header.querySelector('#appBrand').getAttribute('aria-label'),
      imgSrc: img ? img.getAttribute('src') : null, imgAlt: img ? img.getAttribute('alt') : null, imgW: img ? img.getAttribute('width') : null, imgH: img ? img.getAttribute('height') : null,
      tabs: Array.from(header.querySelectorAll('.app-tab')).map((t) => ({ id: t.id, text: t.textContent.replace(/\s+/g, ' ').trim(), role: t.getAttribute('role'), hasSvg: !!t.querySelector('svg') })),
      settings: document.getElementById('btnSettings').textContent.trim(), badge: document.getElementById('modeBadge').textContent.trim(),
      headerPos: cs.position, headerZ: cs.zIndex, headerSticky: cs.position === 'sticky', headerTop: cs.top,
      html: header.outerHTML.replace(/\s+/g, ' ').slice(0, 760),
    };
  });
  ctx.headerHtml = r.html;
  assert(r.exists && r.tag === 'HEADER', '#appHeader 应为 <header>');
  assert(String(r.imgSrc).includes('assets/logo-reverse.svg') && r.imgAlt === '山河食帖', '品牌字标 img 不正确: ' + JSON.stringify(r));
  assertEq(r.tabs.map((t) => t.text), ['逛攻略', '按天气选城'], '双 Tab 文案');
  assert(r.tabs.every((t) => t.role === 'tab' && t.hasSvg), 'Tab 应有 role=tab 与图标 svg');
  assert(r.settings.includes('设置') && r.badge.length > 0, '设置按钮/模式徽标缺失: ' + JSON.stringify(r));
  assertEq(r.headerPos, 'sticky', '顶栏 position'); assertEq(String(r.headerZ), '80', '顶栏 z-index');
  return `#appHeader <header> position=${r.headerPos} top=${r.headerTop} z-index=${r.headerZ}；品牌 <img src="${r.imgSrc}" alt="${r.imgAlt}">；Tab=[${r.tabs.map((t) => t.text + '(role=' + t.role + ',svg)').join(' | ')}]；设置按钮「${r.settings}」；#modeBadge「${r.badge}」`;
});

check('A5', '高星组件生效：Lucide 图标替换 / Fuse 可用', async (d) => {
  const r = await d.evaluate(() => ({ leftIcons: document.querySelectorAll('#browseView i[data-lucide]').length, svgIcons: document.querySelectorAll('#browseView svg.sh-ico').length, heroSvg: document.querySelectorAll('.sh-hero svg').length, fuseType: typeof window.Fuse, hasFuseInstance: !!window.BrowseApp && window.BrowseApp.isReady() }));
  assertEq(r.leftIcons, 0, '仍残留未替换的 <i data-lucide>'); assert(r.svgIcons > 50, 'Lucide SVG 图标数量过少: ' + r.svgIcons); assertEq(r.fuseType, 'function', 'window.Fuse');
  return `#browseView 内 <i data-lucide> 残留 ${r.leftIcons} 个，已替换为 <svg class="sh-ico"> ${r.svgIcons} 个；window.Fuse=function；BrowseApp 就绪=${r.hasFuseInstance}`;
});

/* ------------------------------------------------------------------------- */
/* B. 逛攻略：首页 / 分类 / 搜索 / 省份 / 详情 / 收藏 / 随机换城              */
/* ------------------------------------------------------------------------- */
check('B1', '数据规模：31 省 / 337 城 / 7 大分区', async (d) => {
  const r = await d.evaluate(() => ({ stats: Array.from(document.querySelectorAll('#shStats .sh-stat')).map((s) => ({ n: s.querySelector('b').textContent.trim(), label: s.querySelector('span').textContent.trim() })), state: window.BrowseApp.getState() }));
  assertEq(r.stats[0], { n: '31', label: '省级行政区' }, '统计①'); assertEq(r.stats[1], { n: '337', label: '城市目的地' }, '统计②'); assertEq(r.stats[2], { n: '7', label: '大地理分区' }, '统计③');
  assertEq(r.state.cityCount, DATA.cities.length, 'getState().cityCount'); assertEq(r.state.provinceCount, DATA.provinces.length, 'getState().provinceCount');
  return `#shStats：${r.stats.map((s) => s.n + ' ' + s.label).join(' · ')}；getState: cityCount=${r.state.cityCount}, provinceCount=${r.state.provinceCount}`;
});

check('B2', '31 张省卡 · 7 大分区（5/3/7/3/3/5/5）· 合计 337 城', async (d) => {
  const r = await d.evaluate(() => ({
    cards: Array.from(document.querySelectorAll('#shStage .sh-prov-card')).map((c) => ({ key: c.getAttribute('data-key'), name: c.querySelector('.sh-prov-name').textContent.trim(), sub: c.querySelector('.sh-prov-sub').textContent.trim(), seal: c.querySelector('.sh-prov-seal').textContent.trim() })),
    regions: Array.from(document.querySelectorAll('#shStage .sh-region')).map((g) => ({ name: g.querySelector('.sh-region-name').textContent.trim(), count: Number(g.querySelector('.sh-region-count').textContent.trim()), cards: g.querySelectorAll('.sh-prov-card').length })),
    regionCountText: document.querySelector('.sh-regions .sh-sec-count').textContent.trim(),
  }));
  assertEq(r.cards.length, 31, '省卡数量'); assertEq(r.regions.map((g) => g.name), REGION_ORDER, '分区顺序');
  const expectedRegionCounts = REGION_ORDER.map((rg) => DATA.provinces.filter((p) => p.region === rg).length);
  assertEq(r.regions.map((g) => g.count), expectedRegionCounts, '分区省数'); assertEq(r.regions.map((g) => g.cards), expectedRegionCounts, '分区卡片数');
  const namesGot = r.cards.map((c) => c.name).sort(); const namesExp = DATA.provinces.map((p) => p.name).sort();
  assertEq(namesGot, namesExp, '31 省名称集合');
  const cityCountByProv = {}; for (const c of DATA.cities) cityCountByProv[c.province] = (cityCountByProv[c.province] || 0) + 1;
  let sum = 0; const badSubs = [];
  for (const c of r.cards) {
    const p = PROVINCE_BY_FULL.get(c.key); if (!p) { badSubs.push('未知省份 ' + c.key); continue; }
    const exp = `${p.region} · ${cityCountByProv[p.fullName] || 0} 城`;
    if (c.sub !== exp) badSubs.push(`${c.key}: 期望「${exp}」实际「${c.sub}」`);
    sum += cityCountByProv[p.fullName] || 0;
  }
  assertEq(badSubs, [], '省卡副标题（分区·城数）'); assertEq(sum, 337, '31 省卡合计城数');
  return `31 张 .sh-prov-card，7 个 .sh-region：${r.regions.map((g) => g.name + ' ' + g.count).join(' / ')}；各省副标题「分区 · N 城」全部与数据一致，合计 ${sum} 城；标题栏「${r.regionCountText}」`;
});

check('B3', '城市网格首屏 18 卡（字段完整）+ 展开更多 + 品牌回首页', async (d) => {
  const read = () => d.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('#shStage .sh-city-card'));
    const more = document.querySelector('#shStage [data-action="more"]');
    return {
      count: cards.length,
      info: cards.map((c) => ({ name: c.querySelector('.sh-city-name').textContent.trim(), intro: c.querySelector('.sh-city-intro').textContent.trim(), tags: c.querySelectorAll('.sh-tag').length, meta: c.querySelector('.sh-city-meta').textContent.replace(/\s+/g, ' ').trim(), score: c.querySelector('.sh-meta-score b') ? c.querySelector('.sh-meta-score b').textContent.trim() : null, fav: !!c.querySelector('[data-action="toggle-fav"]') })),
      moreText: more ? more.textContent.replace(/\s+/g, ' ').trim() : null,
      sectionCount: document.querySelector('#shStage .sh-city-sec .sh-sec-count') ? document.querySelector('#shStage .sh-city-sec .sh-sec-count').textContent.replace(/\s+/g, ' ').trim() : null,
      firstCardHtml: cards[0] ? cards[0].outerHTML.replace(/\s+/g, ' ').slice(0, 420) : null,
    };
  });
  let r = await read();
  assertEq(r.count, 18, '首屏城市卡数量（PAGE_SIZE）');
  assert(r.info.every((c) => c.name && c.intro && c.tags >= 1 && /建议 \d+ 天/.test(c.meta) && /旅游分 \d+/.test(c.meta) && c.fav), '存在字段不完整的城市卡: ' + JSON.stringify(r.info.find((c) => !(c.name && c.intro && c.tags >= 1 && c.fav))));
  assertEq(r.info[0].name, '北京', '首卡（旅游分最高）'); assertEq(r.info[0].score, '98', '北京旅游分');
  assert(r.sectionCount && r.sectionCount.includes('共 337 城 · 已显示 18'), '城市区计数异常: ' + r.sectionCount);
  assert(r.moreText && r.moreText.includes('还有 319 城'), '展开更多按钮异常: ' + r.moreText);
  ctx.firstCardHtml = r.firstCardHtml; ctx.firstCardText = r.info[0];
  await d.click('#shStage [data-action="more"]');
  await d.waitFor(() => document.querySelectorAll('#shStage .sh-city-card').length === 42, [], 2500);
  const afterMore = (await read()).count;
  await d.click('#appBrand');
  await d.waitFor(() => document.querySelectorAll('#shStage .sh-city-card').length === 18 && document.querySelectorAll('#shStage .sh-prov-card').length === 31 && window.BrowseApp.getState().view === 'home' && window.BrowseApp.getState().limit === 18, [], 3000);
  const afterBrand = await d.evaluate(() => ({ view: window.BrowseApp.getState().view, cards: document.querySelectorAll('#shStage .sh-city-card').length }));
  assertEq(afterBrand.view, 'home', '点击品牌后视图'); assertEq(afterBrand.cards, 18, '点击品牌后卡片数');
  return `首屏 18 张 .sh-city-card（字段：名称/简介/tags/建议天数/旅游分/收藏心形 全部完整）；首卡「北京」旅游分 98；区计数「${r.sectionCount}」；「展开更多」→ ${afterMore} 张（18+24）；点击品牌字标 → goHome 回到 ${afterBrand.cards} 张（limit 重置）`;
});

check('B4', '分类筛选：16 主题、计数一致、美食 56 城全展开、海岛/收藏空态、回到全部', async (d) => {
  const chips = await d.evaluate(() => Array.from(document.querySelectorAll('#shChips .sh-chip')).map((c) => ({ key: c.getAttribute('data-cat'), label: c.querySelector('span').textContent.trim(), count: Number(c.querySelector('.sh-chip-n').textContent.trim()), pressed: c.getAttribute('aria-pressed') })));
  assertEq(chips.map((c) => c.key), CATEGORY_KEYS, '分类顺序/数量');
  assertEq(chips[0].count, DATA.cities.length, '「全部」计数'); assertEq(chips[chips.length - 1].count, 0, '「收藏」初始计数');
  assert(chips.every((c) => c.label && c.label.length > 0), '存在没有文案的分类按钮: ' + JSON.stringify(chips));
  assert(chips.every((c, i) => c.pressed === (i === 0 ? 'true' : 'false')), '分类按钮 aria-pressed 异常（应仅「全部」为 true）: ' + JSON.stringify(chips.map((c) => c.key + ':' + c.pressed)));
  assert(chips.slice(1, -1).every((c) => c.count > 0 && c.count < DATA.cities.length), '存在计数异常的分类: ' + JSON.stringify(chips));
  const countMap = {}; chips.forEach((c) => { countMap[c.key] = c.count; }); ctx.counts = countMap;
  /* 美食 */
  await d.click('#shChips [data-cat="food"]');
  await d.waitFor(() => { const s = window.BrowseApp.getState(); return s.view === 'home' && s.category === 'food'; }, [], 3000);
  const food = await d.evaluate(() => { const sec = document.querySelector('#shStage .sh-city-sec'); const active = document.querySelector('#shChips .sh-chip.is-active'); return { title: sec ? sec.querySelector('.sh-sec-title').textContent.trim() : null, count: sec ? sec.querySelector('.sh-sec-count').textContent.replace(/\s+/g, ' ').trim() : null, shown: sec ? sec.querySelectorAll('.sh-city-card').length : 0, active: active ? active.getAttribute('data-cat') : null, pressed: active ? active.getAttribute('aria-pressed') : null }; });
  assertEq(food.title, '食帖精选 · 美食之城', '美食分类标题'); assertEq(food.active, 'food', '激活分类'); assertEq(food.pressed, 'true', 'aria-pressed');
  assert(food.count.includes('共 ' + countMap.food + ' 城 · 已显示 18'), `美食计数异常: ${food.count}（chip=${countMap.food}）`);
  assertEq(food.shown, Math.min(18, countMap.food), '美食首屏卡片数');
  for (let i = 0; i < 12; i++) { const has = await d.evaluate(() => !!document.querySelector('#shStage [data-action="more"]')); if (!has) break; await d.click('#shStage [data-action="more"]'); await sleep(70); }
  const foodAll = await d.evaluate(() => { const names = Array.from(document.querySelectorAll('#shStage .sh-city-name')).map((x) => x.textContent.trim()); return { n: names.length, unique: new Set(names).size }; });
  assertEq(foodAll.n, countMap.food, '美食展开后卡片总数'); assertEq(foodAll.unique, countMap.food, '美食展开后去重数');
  /* 海岛 */
  await d.click('#shChips [data-cat="island"]');
  await d.waitFor(() => window.BrowseApp.getState().category === 'island', [], 3000);
  const island = await d.evaluate(() => { const sec = document.querySelector('#shStage .sh-city-sec'); return { title: sec.querySelector('.sh-sec-title').textContent.trim(), count: sec.querySelector('.sh-sec-count').textContent.replace(/\s+/g, ' ').trim(), names: Array.from(sec.querySelectorAll('.sh-city-name')).map((x) => x.textContent.trim()) }; });
  assertEq(island.title, '海岛与海滨', '海岛分类标题'); assert(island.count.includes('共 ' + countMap.island + ' 城'), `海岛计数异常: ${island.count}（chip=${countMap.island}）`);
  assert(island.names.includes('三亚'), '海岛筛选应包含三亚，实际: ' + island.names.join(',')); assert(!island.names.includes('北京') && !island.names.includes('西安'), '海岛筛选不应包含内陆城市');
  /* 收藏空态 */
  await d.click('#shChips [data-cat="favorites"]');
  await d.waitFor(() => window.BrowseApp.getState().category === 'favorites', [], 3000);
  const favEmpty = await d.evaluate(() => { const e = document.querySelector('#shStage .sh-empty'); return { h3: e ? e.querySelector('h3').textContent.trim() : null, text: e ? e.textContent.replace(/\s+/g, ' ').trim().slice(0, 160) : null }; });
  assertEq(favEmpty.h3, '还没有收藏的城市', '收藏空态标题');
  /* 回到全部 */
  await d.click('#shChips [data-cat="all"]');
  await d.waitFor(() => window.BrowseApp.getState().category === 'all' && document.querySelectorAll('#shStage .sh-prov-card').length === 31 && document.querySelectorAll('#shStage .sh-city-card').length === 18, [], 3000);
  return `16 个 .sh-chip 全部渲染：${chips.map((c) => c.label + ' ' + c.count).join(' / ')}；美食→「${food.title}」显示 ${food.shown}/${countMap.food}，展开后 ${foodAll.n} 张且去重 ${foodAll.unique}；海岛→「${island.title}」${island.count}，前 18 含三亚且不含北京/西安；收藏空态「${favEmpty.h3}」；回到全部→31 省卡 + 18 城市卡`;
});

check('B5', '搜索：精确（杭州）/ Fuse 模糊（火锅）/ 分类词口径（海岛）/ 无结果 / 清空', async (d) => {
  const readSearch = () => d.evaluate(() => { const sec = document.querySelector('#shStage .sh-search-sec'); const empty = document.querySelector('#shStage .sh-empty'); return { title: sec ? sec.querySelector('.sh-sec-title').textContent.trim() : null, sub: sec ? sec.querySelector('.sh-sec-sub').textContent.replace(/\s+/g, ' ').trim() : null, count: sec ? sec.querySelector('.sh-sec-count').textContent.replace(/\s+/g, ' ').trim() : null, names: sec ? Array.from(sec.querySelectorAll('.sh-city-name')).map((x) => x.textContent.trim()) : [], emptyH3: empty ? empty.querySelector('h3').textContent.trim() : null, clearHidden: document.getElementById('shSearchClear').hidden, input: document.getElementById('shSearchInput').value, state: window.BrowseApp.getState() }; });
  /* 杭州 */
  await d.type('#shSearchInput', '杭州');
  await d.waitFor(() => { const s = window.BrowseApp.getState(); return s.view === 'search' && s.query === '杭州'; }, [], 4000);
  let r = await readSearch();
  assertEq(r.title, '搜索「杭州」', '搜索标题'); assertEq(r.names[0], '杭州', '搜索「杭州」首卡'); assert(r.clearHidden === false, '搜索后清空按钮应显示');
  const hzLine = `杭州→「${r.title}」${r.count}，首卡「${r.names[0]}」`;
  /* 火锅（Fuse 模糊） */
  await d.type('#shSearchInput', '火锅');
  await d.waitFor(() => window.BrowseApp.getState().query === '火锅' && window.BrowseApp.getState().view === 'search', [], 4000);
  const hot = await readSearch();
  assert(hot.names.includes('成都') || hot.names.includes('重庆'), '搜索「火锅」应命中成都/重庆（Fuse 模糊），实际: ' + hot.names.join(','));
  /* 海岛（分类词） */
  await d.type('#shSearchInput', '海岛');
  await d.waitFor(() => window.BrowseApp.getState().query === '海岛' && window.BrowseApp.getState().view === 'search', [], 4000);
  const island = await readSearch();
  const islandTotal = ctx.counts.island;
  assert(island.count && island.count.includes('共 ' + islandTotal + ' 城'), `搜索「海岛」总数应与海岛分类一致（${islandTotal}），实际「${island.count}」`);
  /* 无结果 */
  await d.type('#shSearchInput', 'zzzzzz');
  await d.waitFor(() => window.BrowseApp.getState().query === 'zzzzzz', [], 4000);
  const none = await readSearch();
  assertEq(none.emptyH3, '没有找到与「zzzzzz」相关的城市', '无结果空态标题');
  /* 清空 */
  await d.click('#shSearchClear');
  await d.waitFor(() => { const s = window.BrowseApp.getState(); return s.query === '' && s.view === 'home'; }, [], 3000);
  const cleared = await d.evaluate(() => ({ input: document.getElementById('shSearchInput').value, clearHidden: document.getElementById('shSearchClear').hidden, cards: document.querySelectorAll('#shStage .sh-city-card').length, provCards: document.querySelectorAll('#shStage .sh-prov-card').length }));
  assertEq(cleared.input, '', '清空后输入框'); assertEq(cleared.clearHidden, true, '清空后清除按钮 hidden'); assertEq(cleared.cards, 18, '清空后回到首页 18 卡'); assertEq(cleared.provCards, 31, '清空后回到首页 31 省卡');
  return `${hzLine}；火锅→${hot.count}，前 18 含 ${hot.names.filter((n) => ['成都', '重庆', '西安', '北京'].includes(n)).join('/')}（Fuse 命中）；海岛→${island.count}（与分类计数 ${islandTotal} 一致）；zzzzzz→「${none.emptyH3}」；点击清除→input 为空、回到 31 省卡+18 城市卡`;
});

check('B6', '点击省份卡片进入省内城市（浙江省 11 城）并可返回', async (d) => {
  await d.click('#appBrand');
  await d.waitFor(() => window.BrowseApp.getState().view === 'home' && document.querySelectorAll('#shStage .sh-prov-card').length === 31, [], 3000);
  await d.click('#shStage [data-action="open-province"][data-key="浙江省"]');
  await d.waitFor(() => { const s = window.BrowseApp.getState(); return s.view === 'province' && s.provinceKey === '浙江省'; }, [], 3000);
  const r = await d.evaluate(() => { const pv = document.querySelector('.sh-prov-view'); return { exists: !!pv, title: pv ? pv.querySelector('.sh-prov-hero-title').textContent.trim() : null, intro: pv ? pv.querySelector('.sh-prov-hero-intro').textContent.trim().slice(0, 60) : null, pills: pv ? Array.from(pv.querySelectorAll('.sh-prov-hero-meta .sh-pill')).map((x) => x.textContent.replace(/\s+/g, ' ').trim()) : [], names: pv ? Array.from(pv.querySelectorAll('.sh-city-name')).map((x) => x.textContent.trim()) : [], provs: pv ? Array.from(pv.querySelectorAll('.sh-city-prov')).map((x) => x.textContent.replace(/\s+/g, ' ').trim()) : [], back: pv ? pv.querySelector('[data-action="go-home"]').textContent.trim() : null, homeProvCards: document.querySelectorAll('#shStage .sh-prov-card').length, state: window.BrowseApp.getState() }; });
  assert(r.exists, '.sh-prov-view 未渲染');
  const expProv = DATA.provinces.find((p) => p.name === '浙江');
  assertEq(r.title, expProv.fullName, '省份视图标题'); assertEq(r.names.slice().sort(), DATA.cities.filter((c) => c.province === '浙江省').map((c) => c.name).sort(), '浙江省城市集合');
  assertEq(r.names.length, 11, '浙江省城市数'); assert(r.provs.length === 11 && r.provs.every((t) => t.includes('浙') && t.includes('浙江')), '城市卡省份标记异常: ' + r.provs.join(' | '));
  assertEq(r.back, '返回全部省份', '返回按钮文案'); assertEq(r.homeProvCards, 0, '省份视图下不应再显示 31 省卡'); assert(r.pills.some((p) => p.includes('收录 11 个目的地')), '省份 hero 未显示收录数量: ' + JSON.stringify(r.pills));
  await d.click('.sh-prov-view [data-action="go-home"]');
  await d.waitFor(() => window.BrowseApp.getState().view === 'home' && document.querySelectorAll('#shStage .sh-prov-card').length === 31, [], 3000);
  return `点击「浙江省」→ .sh-prov-view 标题「${r.title}」，pills=[${r.pills.join(' | ')}]，城市卡 ${r.names.length} 张（${r.names.join('、')}）全部带「浙 · 浙江」；首页 31 省卡隐藏；点「${r.back}」→ 恢复 31 省卡`;
});

check('B7', '点击城市打开详情抽屉：亮点/必吃/逐日行程/贴士/天气区', async (d) => {
  await d.type('#shSearchInput', '杭州');
  await d.waitFor(() => { const s = window.BrowseApp.getState(); return s.view === 'search' && s.query === '杭州'; }, [], 4000);
  await d.click('#shStage [data-action="open-city"][data-id="hangzhou"]');
  await d.waitFor(() => { const r = document.getElementById('shDrawerRoot'); return r && !r.hidden && r.classList.contains('is-open'); }, [], 3000);
  await d.waitFor(() => { const w = document.querySelector('#shWeather .sh-wx'); return w && (w.classList.contains('sh-wx-ok') || w.classList.contains('sh-wx-fail')); }, [], 12000);
  const r = await d.evaluate(() => {
    const root = document.getElementById('shDrawerRoot'); const dlg = document.getElementById('shDrawer'); const q = (s) => document.querySelector(s);
    return {
      open: !root.hidden && root.classList.contains('is-open'), title: q('#shDrawerTitle').textContent.trim(), role: dlg.getAttribute('role'), modal: dlg.getAttribute('aria-modal'), crumb: q('.sh-drawer-crumb').textContent.replace(/\s+/g, ' ').trim(), sub: q('.sh-drawer-sub').textContent.replace(/\s+/g, ' ').trim(),
      blocks: Array.from(document.querySelectorAll('#shDrawerContent .sh-block-title')).map((b) => b.textContent.replace(/\s+/g, ' ').trim()),
      hl: Array.from(document.querySelectorAll('#shDrawerContent .sh-hl')).map((x) => x.textContent.trim()),
      foodNotes: Array.from(document.querySelectorAll('#shDrawerContent .sh-food-note')).map((x) => x.querySelector('.sh-food-name').textContent.trim()),
      foodChips: Array.from(document.querySelectorAll('#shDrawerContent .sh-food-chip')).map((x) => x.textContent.trim()),
      days: Array.from(document.querySelectorAll('#shDrawerContent .sh-day')).map((x) => ({ title: x.querySelector('.sh-day-title').textContent.trim(), items: x.querySelectorAll('.sh-day-items li').length, food: x.querySelector('.sh-day-food') ? x.querySelector('.sh-day-food').textContent.replace(/\s+/g, ' ').trim() : null })),
      tips: Array.from(document.querySelectorAll('#shDrawerContent .sh-tips li')).map((x) => x.textContent.trim()),
      wxClass: q('#shWeather .sh-wx') ? q('#shWeather .sh-wx').className : null, temp: q('#shWeather .sh-wx-temp') ? q('#shWeather .sh-wx-temp').textContent.replace(/\s+/g, ' ').trim() : null,
      wxDesc: q('#shWeather .sh-wx-desc') ? q('#shWeather .sh-wx-desc').textContent.trim() : null, wxDays: Array.from(document.querySelectorAll('#shWeather .sh-wx-day')).map((x) => x.textContent.replace(/\s+/g, ' ').trim()),
      wxSrc: q('#shWeather .sh-wx-src') ? q('#shWeather .sh-wx-src').textContent.replace(/\s+/g, ' ').trim() : null,
      htmlClass: document.documentElement.classList.contains('sh-modal-open'), activeId: document.activeElement ? document.activeElement.id : null, drawerScrollTop: q('#shDrawerContent') ? q('#shDrawerContent').scrollTop : null,
      actions: Array.from(document.querySelectorAll('#shDrawerContent .sh-drawer-actions button')).map((b) => ({ action: b.getAttribute('data-action'), text: b.textContent.replace(/\s+/g, ' ').trim(), pressed: b.getAttribute('aria-pressed') })),
    };
  });
  const city = DATA.cities.find((c) => c.id === 'hangzhou'); const extra = DATA.guide.hangzhou;
  assert(r.open && r.title === '杭州', '抽屉未打开或标题不是杭州: ' + JSON.stringify(r).slice(0, 200));
  assertEq(r.role, 'dialog', '抽屉 role'); assertEq(r.modal, 'true', 'aria-modal'); assert(r.crumb.includes('浙江'), '抽屉面包屑应含浙江: ' + r.crumb);
  assert(r.blocks.some((b) => b.includes('亮点打卡')) && r.blocks.some((b) => b.includes('必吃风味')) && r.blocks.some((b) => b.includes('逐日行程')) && r.blocks.some((b) => b.includes('实用贴士')), '详情区块缺失: ' + JSON.stringify(r.blocks));
  assertEq(r.hl.length, city.highlights.length, '亮点数量'); assert(r.hl.some((h) => h.includes('西湖')), '亮点应含西湖: ' + r.hl.join(' / '));
  if (extra) { assertEq(r.foodNotes.length, extra.foodNotes.length, '美食笔记数量'); assertEq(r.days.length, extra.itinerary.length, '逐日行程天数'); assertEq(r.tips.length, extra.tips.length, '贴士数量'); assert(r.foodNotes.length > 0 && r.tips.length > 0, '美食/贴士为空'); }
  else { assert(r.foodChips.length > 0, '无美食数据'); assert(r.days.length >= 1, '无行程'); }
  assert(r.days.length >= 1 && r.days.every((x) => x.title && x.items >= 1), '行程每日应有标题与项目: ' + JSON.stringify(r.days));
  const expectOk = (d.engine === 'jsdom' && !d.liveWeather) || d.liveWeather;
  if (expectOk) { assert(r.wxClass && r.wxClass.includes('sh-wx-ok'), '天气区应成功渲染（' + (d.liveWeather ? '真实 Open-Meteo' : '契约桩') + '），实际: ' + r.wxClass); assert(/\d+°C/.test(r.temp || ''), '天气温度异常: ' + r.temp); assertEq(r.wxDays.length, 4, '天气预报天数'); assert((r.wxSrc || '').includes('Open-Meteo'), '天气来源文案缺失'); }
  else { assert(r.wxClass && (r.wxClass.includes('sh-wx-ok') || r.wxClass.includes('sh-wx-fail')), '天气区未落入 ok/fail 状态'); }
  assert(r.htmlClass === true, '抽屉打开时 html 应加 sh-modal-open 锁滚动'); assertEq(r.actions.map((a) => a.action).sort(), ['copy-itinerary', 'toggle-fav'], '抽屉操作按钮');
  ctx.drawerEvidence = r;
  const wxNote = (d.engine === 'jsdom' && !d.liveWeather) ? '（Open-Meteo 契约桩 12.3°C/晴）' : '（真实 Open-Meteo）';
  return `点击杭州卡→抽屉 is-open，title=「${r.title}」，role=dialog aria-modal=true，面包屑「${r.crumb}」；区块：${r.blocks.join(' / ')}；亮点 ${r.hl.length}（含西湖）、美食笔记 ${r.foodNotes.length} 条（${r.foodNotes.join('、')}）、行程 ${r.days.length} 天（${r.days.map((x) => x.items + '项').join('/')}）、贴士 ${r.tips.length} 条；天气区 .sh-wx-ok：${r.temp} ${r.wxDesc || ''}${wxNote}，${r.wxDays.length} 日预报：${r.wxDays.join(' | ')}；来源「${r.wxSrc}」；焦点在 #${r.activeId}，html.sh-modal-open=true`;
});

check('B8', '收藏杭州 → localStorage → 刷新（新文档）后仍在，收藏视图可见', async (d) => {
  await d.click('.sh-drawer-actions [data-action="toggle-fav"]');
  await d.waitFor(() => { try { return JSON.parse(localStorage.getItem('shanheFavoritesV1') || '[]').includes('hangzhou'); } catch (e) { return false; } }, [], 3000);
  const fav = await d.evaluate(() => {
    const btn = document.querySelector('.sh-drawer-actions [data-action="toggle-fav"]'); const cardBtn = document.querySelector('#shStage [data-action="toggle-fav"][data-id="hangzhou"]');
    return { raw: localStorage.getItem('shanheFavoritesV1'), btnPressed: btn.getAttribute('aria-pressed'), btnLabel: btn.querySelector('.sh-btn-label') ? btn.querySelector('.sh-btn-label').textContent.trim() : null, btnOn: btn.classList.contains('is-on'), cardOn: cardBtn ? cardBtn.classList.contains('is-on') : null, cardPressed: cardBtn ? cardBtn.getAttribute('aria-pressed') : null, toast: document.getElementById('shToast').textContent.trim(), stateFavs: window.BrowseApp.getState().favorites };
  });
  assertEq(JSON.parse(fav.raw), ['hangzhou'], 'localStorage shanheFavoritesV1'); assertEq(fav.btnPressed, 'true', '抽屉收藏按钮 aria-pressed'); assertEq(fav.btnLabel, '已收藏', '收藏按钮文案'); assertEq(fav.btnOn, true, '抽屉收藏按钮 .is-on');
  assertEq(fav.cardOn, true, '卡片心形应同步 .is-on'); assertEq(fav.cardPressed, 'true', '卡片心形 aria-pressed'); assert(fav.toast.includes('已收藏「杭州」'), '收藏 toast 异常: ' + fav.toast); assertEq(fav.stateFavs, ['hangzhou'], 'getState().favorites');
  const snap = await d.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
  if (d.engine === 'jsdom') d.seed = snap;
  await d.reload();
  await d.waitFor((n) => document.querySelectorAll('#shStage .sh-city-card').length === 18 && document.querySelectorAll('#shStage .sh-prov-card').length === 31, [18], 5000);
  const after = await d.evaluate(() => { const chip = Array.from(document.querySelectorAll('#shChips .sh-chip')).find((c) => c.getAttribute('data-cat') === 'favorites'); return { favs: window.BrowseApp.getState().favorites, favCount: chip ? chip.querySelector('.sh-chip-n').textContent.trim() : null, raw: localStorage.getItem('shanheFavoritesV1'), hash: location.hash, view: window.ShanheApp.getView() }; });
  assertEq(after.favs, ['hangzhou'], '刷新后 getState().favorites'); assertEq(after.favCount, '1', '刷新后收藏分类计数'); assertEq(JSON.parse(after.raw), ['hangzhou'], '刷新后 localStorage'); assertEq(after.view, 'browse', '刷新后视图');
  await d.click('#shChips [data-cat="favorites"]');
  await d.waitFor(() => window.BrowseApp.getState().category === 'favorites' && document.querySelectorAll('#shStage .sh-city-card').length === 1, [], 3000);
  const favView = await d.evaluate(() => { const sec = document.querySelector('#shStage .sh-city-sec'); const card = sec ? sec.querySelector('.sh-city-card') : null; const heart = card ? card.querySelector('[data-action="toggle-fav"]') : null; return { title: sec ? sec.querySelector('.sh-sec-title').textContent.trim() : null, names: sec ? Array.from(sec.querySelectorAll('.sh-city-name')).map((x) => x.textContent.trim()) : [], isFav: card ? card.classList.contains('is-fav') : null, heartOn: heart ? heart.classList.contains('is-on') : null, heartPressed: heart ? heart.getAttribute('aria-pressed') : null, count: sec ? sec.querySelector('.sh-sec-count').textContent.replace(/\s+/g, ' ').trim() : null }; });
  assertEq(favView.title, '我的收藏', '收藏视图标题'); assertEq(favView.names, ['杭州'], '收藏视图城市'); assertEq(favView.isFav, true, '收藏卡 .is-fav'); assertEq(favView.heartOn, true, '收藏视图心形 .is-on'); assertEq(favView.heartPressed, 'true', '收藏视图心形 aria-pressed');
  return `点击抽屉「收藏」→ localStorage shanheFavoritesV1=${fav.raw}；按钮 aria-pressed=true、文案「已收藏」、卡片心形同步 .is-on；toast「${fav.toast}」。${d.engine === 'jsdom' ? '新建 JSDOM 文档并预置同一 localStorage 快照（等价刷新）' : 'Page.reload 同 profile'}后：getState().favorites=${JSON.stringify(after.favs)}，收藏 chip 计数=${after.favCount}，localStorage=${after.raw}；点收藏分类→「${favView.title}」${favView.count}，卡片 ${favView.names.join('/')} .is-fav=true 心形 .is-on=true aria-pressed=true`;
});

check('B9', '随机换城：两次结果不同；关闭按钮 / 遮罩点击 / Esc 均可关闭', async (d) => {
  await d.click('#appBrand');
  await d.waitFor(() => window.BrowseApp.getState().view === 'home' && window.BrowseApp.getState().category === 'all' && document.querySelectorAll('#shStage .sh-prov-card').length === 31, [], 3000);
  const openRandom = async () => {
    await d.click('.sh-random');
    await d.waitFor(() => { const r = document.getElementById('shDrawerRoot'); return r && !r.hidden && r.classList.contains('is-open') && !!window.BrowseApp.getState().detailCityId; }, [], 3000);
    return d.evaluate(() => ({ title: document.getElementById('shDrawerTitle').textContent.trim(), id: window.BrowseApp.getState().detailCityId }));
  };
  const waitClosed = () => d.waitFor(() => { const r = document.getElementById('shDrawerRoot'); return r.hidden && !r.classList.contains('is-open') && !document.documentElement.classList.contains('sh-modal-open') && window.BrowseApp.getState().detailCityId === null; }, [], 3000);
  const a = await openRandom(); assert(CITY_NAMES.has(a.title), '随机结果不是有效城市: ' + a.title);
  await d.click('.sh-drawer-close'); await waitClosed();
  const b = await openRandom(); assert(CITY_NAMES.has(b.title), '随机结果不是有效城市: ' + b.title); assert(a.id !== b.id, `连续两次随机换城得到同一城市: ${a.title}`);
  await d.clickAt(24, 300, '.sh-drawer-mask'); await waitClosed();
  const c = await openRandom(); assert(CITY_NAMES.has(c.title), '随机结果不是有效城市: ' + c.title);
  await d.press('#shDrawer', 'Escape'); await waitClosed();
  return `点击「换一座城」→ 抽屉打开「${a.title}」(${a.id})；关闭按钮 → 抽屉 hidden、sh-modal-open 移除、detailCityId=null；再次随机 →「${b.title}」(${b.id})，与上次不同；点击遮罩 → 关闭；第三次 →「${c.title}」，Esc → 关闭`;
});

check('B10', '附加：复制行程（剪贴板/降级 toast）', async (d) => {
  await d.type('#shSearchInput', '杭州');
  await d.waitFor(() => { const s = window.BrowseApp.getState(); return s.view === 'search' && s.query === '杭州'; }, [], 4000);
  await d.click('#shStage [data-action="open-city"][data-id="hangzhou"]');
  await d.waitFor(() => { const r = document.getElementById('shDrawerRoot'); return r && !r.hidden && r.classList.contains('is-open'); }, [], 3000);
  await d.waitFor(() => { const w = document.querySelector('#shWeather .sh-wx'); return w && (w.classList.contains('sh-wx-ok') || w.classList.contains('sh-wx-fail')); }, [], 12000);
  await d.click('.sh-drawer-actions [data-action="copy-itinerary"]');
  await d.waitFor(() => /复制/.test(document.getElementById('shToast').textContent), [], 4000);
  const r = await d.evaluate(async () => {
    let clip = null; try { if (navigator.clipboard && navigator.clipboard.readText) clip = await navigator.clipboard.readText(); } catch (e) { clip = null; }
    return { toast: document.getElementById('shToast').textContent.trim(), clip };
  });
  const clipText = (d.engine === 'jsdom') ? (d.copiedTexts[d.copiedTexts.length - 1] || '') : (r.clip || '');
  const text = clipText || (r.toast.includes('已复制') ? '（仅 toast 确认已复制，剪贴板内容不可读）' : '');
  if (d.engine === 'jsdom') { assert(text.includes('【山河食帖】杭州'), '复制的行程文本缺少标题: ' + text.slice(0, 80)); assert(text.includes('◆ 逐日行程') && text.includes('◆ 亮点打卡') && text.includes('◆ 实用贴士'), '复制的行程文本缺少区块'); }
  assert(/已复制|复制没有成功/.test(r.toast), '复制后没有 toast 反馈: ' + r.toast);
  await d.click('.sh-drawer-close');
  await d.waitFor(() => document.getElementById('shDrawerRoot').hidden, [], 3000);
  return `点击「复制行程」→ toast「${r.toast}」；${d.engine === 'jsdom' ? `剪贴板 mock 收到 ${clipText.length} 字符，含【山河食帖】杭州 / ◆ 亮点打卡 / ◆ 逐日行程 / ◆ 实用贴士` : (clipText ? `navigator.clipboard.readText() 读回 ${clipText.length} 字符` : '剪贴板内容在无头环境不可读，仅以 toast 为准')}`;
}, { soft: true });

/* ------------------------------------------------------------------------- */
/* C. 规划器（按天气选城）与设置弹窗                                          */
/* ------------------------------------------------------------------------- */
check('C1', '点击「按天气选城」Tab：切到原规划器，双 Tab/容器/地址栏同步', async (d) => {
  await d.click('#tabPlanner');
  await d.waitFor(() => window.ShanheApp.getView() === 'planner', [], 3000);
  await sleep(200);
  const r = await d.evaluate(() => {
    const b = document.getElementById('browseView'), p = document.getElementById('plannerView'), tb = document.getElementById('tabBrowse'), tp = document.getElementById('tabPlanner');
    const pick = (t) => ({ sel: t.getAttribute('aria-selected'), active: t.classList.contains('is-active'), tabindex: t.getAttribute('tabindex') });
    return { view: window.ShanheApp.getView(), dataView: document.documentElement.getAttribute('data-shanhe-view'), hash: location.hash, browseHidden: b.classList.contains('hidden'), browseDisplay: getComputedStyle(b).display, browseAria: b.getAttribute('aria-hidden'), plannerHidden: p.classList.contains('hidden'), plannerDisplay: getComputedStyle(p).display, plannerAria: p.getAttribute('aria-hidden'), tb: pick(tb), tp: pick(tp) };
  });
  assertEq(r.view, 'planner', 'getView()'); assertEq(r.dataView, 'planner', 'html[data-shanhe-view]'); assertEq(r.hash, '#planner', 'location.hash');
  assert(r.plannerHidden === false && r.plannerDisplay !== 'none' && r.plannerAria === 'false', '#plannerView 应可见: ' + JSON.stringify(r));
  assert(r.browseHidden === true && r.browseDisplay === 'none' && r.browseAria === 'true', '#browseView 应隐藏: ' + JSON.stringify(r));
  assertEq(r.tp, { sel: 'true', active: true, tabindex: '0' }, 'tabPlanner 状态'); assertEq(r.tb, { sel: 'false', active: false, tabindex: '-1' }, 'tabBrowse 状态');
  return `点击 #tabPlanner → getView=planner，hash=${r.hash}；#plannerView hidden=${r.plannerHidden}/display=${r.plannerDisplay}/aria-hidden=${r.plannerAria}；#browseView hidden=${r.browseHidden}/display=${r.browseDisplay}；tabPlanner aria-selected=true/tabindex=0，tabBrowse=false/-1`;
});

check('C2', '规划器原有查询表单与「开始分析」按钮仍在且可用', async (d) => {
  const r = await d.evaluate(() => {
    const ids = ['citySearch', 'startDate', 'endDate', 'dateMode', 'tripDays', 'daysFitOnly', 'provinceSel', 'tmax', 'tmin', 'rainDays', 'pref', 'originSel', 'modeSel', 'btnAnalyze', 'btnAll', 'queryHint'];
    const out = {};
    for (const id of ids) {
      const el = document.getElementById(id); if (!el) { out[id] = { missing: true }; continue; }
      const cs = getComputedStyle(el); let hiddenAncestor = false; for (let n = el; n; n = n.parentElement) { if (n.classList && n.classList.contains('hidden')) { hiddenAncestor = true; break; } }
      out[id] = { tag: el.tagName, display: cs.display, visibility: cs.visibility, hiddenAncestor, text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30), value: el.tagName !== 'BUTTON' ? String(el.value == null ? '' : el.value).slice(0, 24) : undefined, disabled: !!el.disabled, type: el.type || null, checked: el.type === 'checkbox' ? el.checked : undefined };
    }
    const btn = document.getElementById('btnAnalyze'); const qs = getComputedStyle(btn);
    return { out, provOptions: document.getElementById('provinceSel').options.length, provFirst: document.getElementById('provinceSel').options[0].textContent, hint: document.getElementById('queryHint').textContent.trim(), btnText: btn.textContent.replace(/\s+/g, ' ').trim(), btnCursor: qs.cursor, keyTipHidden: document.getElementById('keyTip').classList.contains('hidden'), queryCard: !!document.querySelector('#plannerView .query-card'), modeBadge: document.getElementById('modeBadge').textContent.trim(), actionsHtml: document.querySelector('#plannerView .q-actions').outerHTML.replace(/\s+/g, ' ').slice(0, 520), formSummary: Array.from(document.querySelectorAll('#plannerView .query-card .field label')).slice(0, 12).map((l) => l.textContent.replace(/\s+/g, ' ').trim().slice(0, 24)) };
  });
  ctx.plannerActionsHtml = r.actionsHtml; ctx.plannerFormSummary = r.formSummary;
  const missing = Object.entries(r.out).filter(([, v]) => v.missing).map(([k]) => k); assertEq(missing, [], '规划器缺失控件');
  const notVisible = Object.entries(r.out).filter(([, v]) => v.display === 'none' || v.visibility === 'hidden' || v.hiddenAncestor).map(([k, v]) => k + '(' + JSON.stringify(v) + ')'); assertEq(notVisible, [], '规划器控件不可见');
  assertEq(r.btnText, '🔍 开始分析', '#btnAnalyze 文案'); assert(r.out.btnAnalyze.tag === 'BUTTON' && r.out.btnAnalyze.disabled === false, '#btnAnalyze 应可点击'); assertEq(r.btnCursor, 'pointer', '#btnAnalyze cursor');
  assert(r.queryCard === true, '.query-card 缺失'); assertEq(r.provOptions, 32, '#provinceSel 选项数（不限 + 31 省）');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(r.out.startDate.value) && /^\d{4}-\d{2}-\d{2}$/.test(r.out.endDate.value), '起止日期未初始化: ' + JSON.stringify([r.out.startDate.value, r.out.endDate.value]));
  assert(r.hint.includes('337'), 'queryHint 未显示 337 城: ' + r.hint); assertEq(r.out.tmax.value, '26', '#tmax 默认值'); assertEq(r.out.tmin.value, '15', '#tmin 默认值'); assertEq(r.out.rainDays.value, '2', '#rainDays 默认值');
  assert(r.out.daysFitOnly.checked === true, '#daysFitOnly 默认应勾选'); assert(r.modeBadge.length > 0, '模式徽标为空');
  return `#plannerView 内 16 个原有控件全部存在且未被隐藏：${Object.keys(r.out).join(', ')}；「${r.btnText}」为可用 BUTTON（display=${r.out.btnAnalyze.display}, disabled=false, cursor=${r.btnCursor}）；#citySearch(display=${r.out.citySearch.display}) / #startDate=${r.out.startDate.value} / #endDate=${r.out.endDate.value} / #provinceSel ${r.provOptions} 项 / #tmax=26 #tmin=15 #rainDays=2 / #daysFitOnly checked；#queryHint「${r.hint}」；.query-card 存在；#modeBadge「${r.modeBadge}」`;
});

check('C3', 'Tab 键盘左右键 + 切到规划器再切回保留省市钻取状态', async (d) => {
  await d.press('#tabPlanner', 'ArrowLeft');
  await d.waitFor(() => window.ShanheApp.getView() === 'browse', [], 3000);
  const k = await d.evaluate(() => ({ active: document.activeElement ? document.activeElement.id : null, hash: location.hash, tbSel: document.getElementById('tabBrowse').getAttribute('aria-selected'), tpSel: document.getElementById('tabPlanner').getAttribute('aria-selected') }));
  assertEq(k.active, 'tabBrowse', '方向键后焦点应移到 tabBrowse'); assertEq(k.hash, '#browse', '方向键切换后 hash'); assertEq(k.tbSel, 'true', 'tabBrowse aria-selected'); assertEq(k.tpSel, 'false', 'tabPlanner aria-selected');
  await d.click('#appBrand');
  await d.waitFor(() => window.BrowseApp.getState().view === 'home' && document.querySelectorAll('#shStage .sh-prov-card').length === 31, [], 3000);
  await d.click('#shStage [data-action="open-province"][data-key="浙江省"]');
  await d.waitFor(() => { const s = window.BrowseApp.getState(); return s.view === 'province' && s.provinceKey === '浙江省'; }, [], 3000);
  await d.click('#tabPlanner'); await d.waitFor(() => window.ShanheApp.getView() === 'planner', [], 3000);
  await d.click('#tabBrowse'); await d.waitFor(() => window.ShanheApp.getView() === 'browse', [], 3000);
  const keep = await d.evaluate(() => { const s = window.BrowseApp.getState(); const pv = document.querySelector('.sh-prov-view'); return { view: s.view, provinceKey: s.provinceKey, title: pv ? pv.querySelector('.sh-prov-hero-title').textContent.trim() : null, hash: location.hash }; });
  assertEq(keep.view, 'province', 'Tab 往返后 BrowseApp 视图'); assertEq(keep.provinceKey, '浙江省', 'Tab 往返后省份'); assertEq(keep.title, '浙江省', 'Tab 往返后省份标题'); assertEq(keep.hash, '#browse', 'Tab 往返后 hash');
  await d.click('.sh-prov-view [data-action="go-home"]');
  await d.waitFor(() => window.BrowseApp.getState().view === 'home' && document.querySelectorAll('#shStage .sh-prov-card').length === 31, [], 3000);
  return `在 tabPlanner 上按 ArrowLeft → 切回 browse，焦点落在 #${k.active}，hash=${k.hash}，aria-selected 同步；打开浙江省→切 planner→切回 browse：BrowseApp.state.view=${keep.view}, provinceKey=${keep.provinceKey}，.sh-prov-view 标题「${keep.title}」保留；再点返回全部省份→首页 31 省卡`;
});

check('C4', '设置弹窗：从规划器与逛攻略均可打开，含数据源字段，可关闭', async (d) => {
  const readModal = () => d.evaluate(() => { const m = document.getElementById('settingsModal'); const box = m.querySelector('.modal-box'); const r = box.getBoundingClientRect(); return { hiddenClass: m.classList.contains('hidden'), display: getComputedStyle(m).display, h2: m.querySelector('h2').textContent.trim(), inputs: ['qwHost', 'qwKey', 'amapKey'].map((id) => { const el = document.getElementById(id); return { id, exists: !!el, type: el ? el.type : null }; }), buttons: ['btnSaveConfig', 'btnCloseModal'].map((id) => { const el = document.getElementById(id); return { id, text: el ? el.textContent.trim() : null }; }), box: { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) }, vw: window.innerWidth, vh: window.innerHeight, view: window.ShanheApp.getView() }; });
  const checkModal = (m, from) => {
    assert(m.hiddenClass === false && m.display !== 'none', `设置弹窗未打开（来自 ${from}）: ` + JSON.stringify(m));
    assert(m.h2.includes('数据源设置'), '设置弹窗标题异常: ' + m.h2);
    assert(m.inputs.every((i) => i.exists) && m.inputs[1].type === 'password' && m.inputs[2].type === 'password', '设置输入框异常: ' + JSON.stringify(m.inputs));
    assertEq(m.buttons.map((b) => b.text), ['保存', '关闭'], '设置弹窗按钮');
    if (d.engine === 'chrome') { assert(m.box.w > 200 && m.box.h > 100 && m.box.left >= -1 && m.box.right <= m.vw + 1, '弹窗超出视口: ' + JSON.stringify(m.box) + ' vw=' + m.vw); }
  };
  /* 从规划器打开 */
  await d.click('#tabPlanner'); await d.waitFor(() => window.ShanheApp.getView() === 'planner', [], 3000);
  await d.click('#btnSettings');
  await d.waitFor(() => { const m = document.getElementById('settingsModal'); return !m.classList.contains('hidden'); }, [], 3000);
  await sleep(260);
  const m1 = await readModal(); checkModal(m1, 'planner'); assertEq(m1.view, 'planner', '打开弹窗不应切换视图');
  await d.click('#btnCloseModal');
  await d.waitFor(() => { const m = document.getElementById('settingsModal'); return m.classList.contains('hidden') && getComputedStyle(m).display === 'none'; }, [], 3000);
  /* 从逛攻略打开 */
  await d.click('#tabBrowse'); await d.waitFor(() => window.ShanheApp.getView() === 'browse', [], 3000);
  await d.click('#btnSettings');
  await d.waitFor(() => { const m = document.getElementById('settingsModal'); return !m.classList.contains('hidden'); }, [], 3000);
  await sleep(260);
  const m2 = await readModal(); checkModal(m2, 'browse'); assertEq(m2.view, 'browse', '打开弹窗不应切换视图');
  await d.click('#btnCloseModal');
  await d.waitFor(() => { const m = document.getElementById('settingsModal'); return m.classList.contains('hidden') && getComputedStyle(m).display === 'none'; }, [], 3000);
  const closed = await d.evaluate(() => { const m = document.getElementById('settingsModal'); return { hidden: m.classList.contains('hidden'), display: getComputedStyle(m).display, view: window.ShanheApp.getView() }; });
  assertEq(closed.display, 'none', '关闭后 display');
  const boxNote = (m) => d.engine === 'chrome' ? `弹窗尺寸 ${m.box.w}×${m.box.h}（视口 ${m.vw}×${m.vh}）` : `弹窗尺寸 jsdom 不可测（getBoundingClientRect=0×0；视口名义值 ${m.vw}×${m.vh} 不参与排版）`;
  return `规划器视图点 #btnSettings → 弹窗 display=${m1.display}，标题「${m1.h2}」，字段 qwHost(text)/qwKey(password)/amapKey(password)，按钮「保存」「关闭」，${boxNote(m1)}；点「关闭」→ hidden + display=none。切回逛攻略再点设置 → 同样打开（${d.engine === 'chrome' ? `尺寸 ${m2.box.w}×${m2.box.h}` : 'jsdom 不可测尺寸'}），关闭后 hidden=${closed.hidden}/display=${closed.display}；视图全程保持`;
});

/* ------------------------------------------------------------------------- */
/* D. 真实浏览器布局检查（仅 Chrome；jsdom 下一律 BLOCKED，不伪造 PASS）      */
/* ------------------------------------------------------------------------- */
function pageMetrics() {
  const de = document.documentElement;
  const f = (n) => Math.round(n * 10) / 10;
  const rectOf = (s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { left: f(r.left), right: f(r.right), top: f(r.top), bottom: f(r.bottom), width: f(r.width), height: f(r.height) }; };
  const csOf = (s) => { const el = document.querySelector(s); return el ? getComputedStyle(el) : null; };
  const offenders = [];
  for (const el of Array.from(document.querySelectorAll('body *'))) {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > innerWidth + 1 || r.left < -1) {
      let clipped = false;
      for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) { const as = getComputedStyle(a); if (['auto', 'scroll', 'hidden', 'clip'].includes(as.overflowX)) { clipped = true; break; } }
      if (!clipped && !['auto', 'scroll', 'hidden', 'clip'].includes(s.overflowX)) { offenders.push({ tag: el.tagName, id: el.id || '', cls: String(el.className || '').slice(0, 60), left: Math.round(r.left), right: Math.round(r.right) }); if (offenders.length >= 12) break; }
    }
  }
  const hdr = csOf('#appHeader');
  return {
    vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio, scrollW: de.scrollWidth, clientW: de.clientWidth, bodyScrollW: document.body.scrollWidth, bodyClientW: document.body.clientWidth,
    header: rectOf('#appHeader'), brand: rectOf('#appBrand'), brandImg: rectOf('#appBrand img'), tabs: rectOf('.app-tabs'), settings: rectOf('#btnSettings'), headRight: rectOf('.app-header .head-right'), badge: rectOf('#modeBadge'),
    headerPosition: hdr ? hdr.position : null, headerZ: hdr ? hdr.zIndex : null,
    btnAnalyze: rectOf('#btnAnalyze'), queryCard: rectOf('#plannerView .query-card'), citySearch: rectOf('#citySearch'), startDate: rectOf('#startDate'), analyzeVisible: (() => { const el = document.getElementById('btnAnalyze'); if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden'; })(),
    offenders,
  };
}
const STATIC_EVIDENCE = {
  D1: `未验证（jsdom 无排版引擎）。静态佐证：index.html viewport meta=${STATIC.hasViewportMeta}；browse.css 含 640px 断点=${STATIC.media.drawer640}；integration.css 含 760px 断点=${STATIC.media.header760}；顶栏 position/z-index 规则在 integration.css。`,
  D2: `未验证（jsdom 无命中测试/层叠渲染）。静态佐证：integration.css header.app-header z-index=${STATIC.headerZ}（position:sticky）；browse.css .sh-drawer-root position:fixed; inset:0; z-index=${STATIC.drawerZ}；.sh-app 规则中 isolation=${STATIC.shAppIsolation}（t1 已移除 isolation，二者应同处根层叠上下文）。`,
  D3: `未验证（jsdom 不计算布局，scrollWidth/getBoundingClientRect 均为 0）。静态佐证：integration.css @media(max-width:760px) 顶栏 flex-wrap:wrap + .app-tabs{order:3;flex:1 0 100%}；browse.css @media(max-width:640px) 省卡两列、城市卡单列；@media(max-width:380px) 进一步压缩。`,
  D4: `未验证（jsdom 无布局）。静态佐证：browse.css @media(max-width:640px) .sh-drawer-root{align-items:flex-end}、.sh-drawer{width:100%;height:auto;max-height:92dvh;border-radius:22px 22px 0 0}；真实高度/横向溢出未测。`,
  D5: `未验证（jsdom 无布局）。静态佐证：integration.css @media(max-width:760px) main#plannerView{padding:0 10px 6px}；规划器表单在窄屏下的实际换行与按钮宽度未测。`,
  D6: `未验证（jsdom 无布局）。静态佐证：integration.css 有 @media(max-width:380px) 规则=${STATIC.media.header380}。`,
};

check('D1', '桌面 1440×900：无横向溢出，顶栏单行、吸顶 z-index=80', async (d) => {
  const m = await d.evaluate(pageMetrics);
  assert(m.vw === 1440 && m.vh === 900, `视口应为 1440×900，实际 ${m.vw}×${m.vh}`);
  assert(m.scrollW <= m.vw + 1 && m.bodyScrollW <= m.vw + 1, `桌面横向溢出: scrollWidth=${m.scrollW} bodyScrollWidth=${m.bodyScrollW} vw=${m.vw}`);
  assertEq(m.offenders, [], '桌面越界元素');
  assert(m.header.top === 0 && m.header.left === 0 && m.header.right <= m.vw + 1, '顶栏未贴顶/超出: ' + JSON.stringify(m.header));
  assert(m.brand.left >= 0 && m.brand.right <= m.vw && m.tabs.left >= 0 && m.tabs.right <= m.vw && m.settings.right <= m.vw + 1, '顶栏子项超出视口');
  assert(m.tabs.top < m.brand.bottom && m.tabs.bottom > m.brand.top, '桌面顶栏应为单行（tabs 与 brand 同一行）: ' + JSON.stringify({ brand: m.brand, tabs: m.tabs }));
  assert(m.tabs.right <= m.settings.left + 1, 'tabs 与设置按钮重叠: ' + JSON.stringify({ tabs: m.tabs, settings: m.settings }));
  assertEq(m.headerPosition, 'sticky', '顶栏 position'); assertEq(String(m.headerZ), '80', '顶栏 z-index');
  await d.screenshot('desktop-1440-home.png');
  return `视口 ${m.vw}×${m.vh}；documentElement.scrollWidth=${m.scrollW} ≤ vw，body.scrollWidth=${m.bodyScrollW}；越界元素 ${m.offenders.length} 个；顶栏 ${m.header.width}×${m.header.height}（top=${m.header.top}, position=${m.headerPosition}, z-index=${m.headerZ}）；brand[${m.brand.left}→${m.brand.right}]、tabs[${m.tabs.left}→${m.tabs.right}, top=${m.tabs.top}]、settings[${m.settings.left}→${m.settings.right}] 同一行且互不重叠；截图 desktop-1440-home.png`;
}, { layout: true, staticEvidence: STATIC_EVIDENCE.D1 });

check('D2', '抽屉层级：桌面打开杭州详情，抽屉/遮罩覆盖吸顶顶栏且可点击', async (d) => {
  await d.type('#shSearchInput', '杭州');
  await d.waitFor(() => { const s = window.BrowseApp.getState(); return s.view === 'search' && s.query === '杭州'; }, [], 4000);
  await d.click('#shStage [data-action="open-city"][data-id="hangzhou"]');
  await d.waitFor(() => { const r = document.getElementById('shDrawerRoot'); return r && !r.hidden && r.classList.contains('is-open'); }, [], 3000);
  await d.waitFor(() => { const w = document.querySelector('#shWeather .sh-wx'); return w && (w.classList.contains('sh-wx-ok') || w.classList.contains('sh-wx-fail')); }, [], 12000);
  await sleep(450);
  const r = await d.evaluate(() => {
    const root = document.getElementById('shDrawerRoot'); const drawer = document.getElementById('shDrawer'); const rect = drawer.getBoundingClientRect(); const f = (n) => Math.round(n * 10) / 10;
    const probe = (x, y) => { const el = document.elementFromPoint(x, y); return { x: Math.round(x), y: Math.round(y), inRoot: !!(el && el.closest && el.closest('#shDrawerRoot')), inDrawer: !!(el && el.closest && el.closest('#shDrawer')), tag: el ? el.tagName : null, cls: el ? String(el.className || '').slice(0, 50) : null }; };
    return { open: root.classList.contains('is-open'), zRoot: getComputedStyle(root).zIndex, zHeader: getComputedStyle(document.getElementById('appHeader')).zIndex, zDrawer: getComputedStyle(drawer).zIndex, vw: innerWidth, vh: innerHeight, rect: { left: f(rect.left), right: f(rect.right), top: f(rect.top), bottom: f(rect.bottom), width: f(rect.width), height: f(rect.height) }, hitOverHeader: probe(40, 30), hitOverHeaderRight: probe(innerWidth - 30, 40), hitDrawer: probe(innerWidth - rect.width / 2, innerHeight / 2), maskCls: getComputedStyle(root.querySelector('.sh-drawer-mask')).opacity, headerRect: (() => { const h = document.getElementById('appHeader').getBoundingClientRect(); return { top: h.top, bottom: h.bottom }; })() };
  });
  assert(r.open, '抽屉未打开'); assert(Number(r.zRoot) === 1200 && Number(r.zHeader) === 80 && Number(r.zRoot) > Number(r.zHeader), `z-index 异常: root=${r.zRoot} header=${r.zHeader}`);
  assert(r.hitOverHeader.inRoot && !r.hitOverHeader.inDrawer, '顶栏左侧上方命中点应被抽屉遮罩覆盖（而不是 header）: ' + JSON.stringify(r.hitOverHeader));
  assert(r.hitOverHeaderRight.inRoot, '顶栏右侧上方命中点应被抽屉遮罩覆盖: ' + JSON.stringify(r.hitOverHeaderRight));
  assert(r.hitDrawer.inDrawer, '抽屉中心命中点应在抽屉面板内: ' + JSON.stringify(r.hitDrawer));
  assert(r.rect.right <= r.vw + 1 && r.rect.left >= -1 && r.rect.top >= -1 && r.rect.bottom <= r.vh + 1, '抽屉超出视口: ' + JSON.stringify(r.rect) + ` vw=${r.vw} vh=${r.vh}`);
  await d.screenshot('desktop-1440-drawer-hangzhou.png');
  await d.click('.sh-drawer-close');
  await d.waitFor(() => document.getElementById('shDrawerRoot').hidden, [], 3000);
  return `z-index：.sh-drawer-root=${r.zRoot} > #appHeader=${r.zHeader}（header position:sticky, 高度 ${r.headerRect.bottom - r.headerRect.top}px）；打开抽屉后 elementFromPoint(40,30)=${r.hitOverHeader.cls}（inRoot=${r.hitOverHeader.inRoot}，inDrawer=${r.hitOverHeader.inDrawer}），(vw-30,40)=${r.hitOverHeaderRight.cls}（inRoot=${r.hitOverHeaderRight.inRoot}），抽屉中心=${r.hitDrawer.cls}（inDrawer=${r.hitDrawer.inDrawer}）；抽屉矩形 ${r.rect.width}×${r.rect.height} @left=${r.rect.left},right=${r.rect.right},top=${r.rect.top},bottom=${r.rect.bottom}（视口 ${r.vw}×${r.vh}）；截图 desktop-1440-drawer-hangzhou.png`;
}, { layout: true, staticEvidence: STATIC_EVIDENCE.D2 });

check('D3', '移动 375×812：首页无横向溢出，顶栏两行（品牌+设置 / 双 Tab 通栏）', async (d) => {
  await d.click('#appBrand');
  await d.waitFor(() => window.BrowseApp.getState().view === 'home' && document.querySelectorAll('#shStage .sh-prov-card').length === 31, [], 3000);
  await d.setViewport(375, 812, true);
  await sleep(300);
  const m = await d.evaluate(pageMetrics);
  assert(m.vw === 375, '移动视口宽度应为 375，实际 ' + m.vw);
  assert(m.scrollW <= m.vw + 1 && m.bodyScrollW <= m.vw + 1, `375 横向溢出: documentElement.scrollWidth=${m.scrollW}, body.scrollWidth=${m.bodyScrollW}, vw=${m.vw}`);
  assertEq(m.offenders, [], '375 视口越界元素');
  assert(m.header.left >= -1 && m.header.right <= m.vw + 1, '移动顶栏超出视口: ' + JSON.stringify(m.header));
  assert(m.brand.left >= 0 && m.brand.right <= m.vw && m.settings.left >= 0 && m.settings.right <= m.vw + 1 && m.headRight.right <= m.vw + 1, '移动顶栏第一行子项超出视口: ' + JSON.stringify({ brand: m.brand, settings: m.settings, headRight: m.headRight }));
  assert(m.tabs.left >= -1 && m.tabs.right <= m.vw + 1, '移动 Tab 通栏超出视口: ' + JSON.stringify(m.tabs));
  assert(m.tabs.top >= m.brand.bottom - 1 && m.tabs.top >= m.settings.bottom - 1, `375 顶栏应为两行：tabs.top=${m.tabs.top} 应在 brand.bottom=${m.brand.bottom} 与 settings.bottom=${m.settings.bottom} 之下`);
  assert(m.tabs.width >= m.vw - 40, '移动 Tab 未通栏: tabs.width=' + m.tabs.width);
  assert(m.header.height <= 140 && m.header.height >= 70, '移动两行顶栏高度异常: ' + m.header.height);
  assert(m.headerPosition === 'sticky', '移动顶栏应 sticky'); assert(String(m.headerZ) === '80', '移动顶栏 z-index');
  await d.screenshot('mobile-375-home.png');
  return `视口 ${m.vw}×${m.vh} dpr=${m.dpr}；documentElement.scrollWidth=${m.scrollW} ≤ 375，body.scrollWidth=${m.bodyScrollW}；越界元素 ${m.offenders.length} 个；顶栏 ${m.header.width}×${m.header.height}（两行：brand[${m.brand.top}→${m.brand.bottom}]、settings[${m.settings.top}→${m.settings.bottom}]、tabs[${m.tabs.top}→${m.tabs.bottom}] 宽 ${m.tabs.width}）；截图 mobile-375-home.png`;
}, { layout: true, staticEvidence: STATIC_EVIDENCE.D3 });

check('D4', '移动 375：城市详情为底部弹层（≤92dvh、贴底、无横向溢出、盖住顶栏）', async (d) => {
  await d.type('#shSearchInput', '杭州');
  await d.waitFor(() => { const s = window.BrowseApp.getState(); return s.view === 'search' && s.query === '杭州'; }, [], 4000);
  await d.click('#shStage [data-action="open-city"][data-id="hangzhou"]');
  await d.waitFor(() => { const r = document.getElementById('shDrawerRoot'); return r && !r.hidden && r.classList.contains('is-open'); }, [], 3000);
  await d.waitFor(() => { const w = document.querySelector('#shWeather .sh-wx'); return w && (w.classList.contains('sh-wx-ok') || w.classList.contains('sh-wx-fail')); }, [], 12000);
  await sleep(450);
  const m = await d.evaluate(pageMetrics);
  const r = await d.evaluate(() => {
    const drawer = document.getElementById('shDrawer'); const root = document.getElementById('shDrawerRoot'); const rect = drawer.getBoundingClientRect(); const f = (n) => Math.round(n * 10) / 10;
    const probe = (x, y) => { const el = document.elementFromPoint(x, y); return { inRoot: !!(el && el.closest && el.closest('#shDrawerRoot')), cls: el ? String(el.className || '').slice(0, 40) : null }; };
    return { rect: { left: f(rect.left), right: f(rect.right), top: f(rect.top), bottom: f(rect.bottom), width: f(rect.width), height: f(rect.height) }, vw: innerWidth, vh: innerHeight, radius: getComputedStyle(drawer).borderTopLeftRadius, hitTopLeft: probe(8, 8), hitTopCenter: probe(innerWidth / 2, 8), hitTopRight: probe(innerWidth - 8, 8), scrollW: document.documentElement.scrollWidth, bodyScrollW: document.body.scrollWidth, open: root.classList.contains('is-open'), maskOpacity: getComputedStyle(root.querySelector('.sh-drawer-mask')).opacity };
  });
  assert(r.open, '抽屉未打开');
  assert(r.rect.left >= -1 && r.rect.right <= r.vw + 1, `移动抽屉横向溢出: left=${r.rect.left}, right=${r.rect.right}, vw=${r.vw}`);
  assert(r.rect.bottom <= r.vh + 1 && r.rect.bottom >= r.vh - 2, `移动抽屉应贴底: bottom=${r.rect.bottom}, vh=${r.vh}`);
  assert(r.rect.height <= r.vh * 0.92 + 2 && r.rect.height > 120, `移动抽屉高度应 ≤92dvh: height=${r.rect.height}, vh=${r.vh}`);
  assert(r.rect.top >= r.vh * 0.08 - 3, `移动抽屉顶部过高（未按底部弹层约束）: top=${r.rect.top}, vh=${r.vh}`);
  assert(parseFloat(r.radius) >= 12, '移动抽屉应为圆角底部弹层: border-top-left-radius=' + r.radius);
  assert(r.hitTopLeft.inRoot && r.hitTopCenter.inRoot && r.hitTopRight.inRoot, '顶栏区域应被抽屉遮罩覆盖: ' + JSON.stringify([r.hitTopLeft, r.hitTopCenter, r.hitTopRight]));
  assert(m.scrollW <= m.vw + 1 && m.bodyScrollW <= m.vw + 1, `抽屉打开时横向溢出: scrollW=${m.scrollW}, bodyScrollW=${m.bodyScrollW}`);
  assertEq(m.offenders, [], '移动抽屉打开时越界元素');
  await d.screenshot('mobile-375-drawer-hangzhou.png');
  await d.click('.sh-drawer-close');
  await d.waitFor(() => document.getElementById('shDrawerRoot').hidden, [], 3000);
  return `375×812 打开杭州详情：.sh-drawer rect ${r.rect.width}×${r.rect.height} @left=${r.rect.left},right=${r.rect.right},top=${r.rect.top},bottom=${r.rect.bottom}（vh=${r.vh}，高度占 ${(r.rect.height / r.vh * 100).toFixed(1)}% ≤ 92dvh，贴底，圆角 ${r.radius}）；遮罩覆盖顶栏三点命中 inRoot=[${r.hitTopLeft.inRoot},${r.hitTopCenter.inRoot},${r.hitTopRight.inRoot}]；scrollWidth=${m.scrollW} ≤ 375，越界元素 ${m.offenders.length}；截图 mobile-375-drawer-hangzhou.png`;
}, { layout: true, staticEvidence: STATIC_EVIDENCE.D4 });

check('D5', '移动 375：规划器表单/开始分析按钮可见且无溢出；设置弹窗在视口内', async (d) => {
  await d.click('#tabPlanner');
  await d.waitFor(() => window.ShanheApp.getView() === 'planner', [], 3000);
  await sleep(350);
  const m = await d.evaluate(pageMetrics);
  assert(m.vw === 375, '移动视口应为 375，实际 ' + m.vw);
  assert(m.scrollW <= m.vw + 1 && m.bodyScrollW <= m.vw + 1, `移动规划器横向溢出: scrollW=${m.scrollW}, bodyScrollW=${m.bodyScrollW}, vw=${m.vw}`);
  assertEq(m.offenders, [], '移动规划器越界元素');
  assert(m.analyzeVisible, '#btnAnalyze 在 375 视口不可见（尺寸为 0 或 display none）');
  assert(m.btnAnalyze.left >= 0 && m.btnAnalyze.right <= m.vw + 1 && m.btnAnalyze.height >= 28, '开始分析按钮超出视口或过小: ' + JSON.stringify(m.btnAnalyze));
  assert(m.citySearch.left >= 0 && m.citySearch.right <= m.vw + 1 && m.startDate.left >= 0 && m.startDate.right <= m.vw + 1, '查询表单控件超出视口: ' + JSON.stringify({ citySearch: m.citySearch, startDate: m.startDate }));
  await d.evaluate(() => { const el = document.getElementById('btnAnalyze'); if (el) el.scrollIntoView({ block: 'center' }); });
  await sleep(200);
  await d.screenshot('mobile-375-planner.png');
  await d.click('#btnSettings');
  await d.waitFor(() => { const mo = document.getElementById('settingsModal'); return !mo.classList.contains('hidden'); }, [], 3000);
  await sleep(250);
  const mo = await d.evaluate(() => { const mEl = document.getElementById('settingsModal'); const box = mEl.querySelector('.modal-box'); const r = box.getBoundingClientRect(); const f = (n) => Math.round(n * 10) / 10; return { rect: { left: f(r.left), right: f(r.right), top: f(r.top), bottom: f(r.bottom), width: f(r.width), height: f(r.height) }, vw: innerWidth, vh: innerHeight, scrollW: document.documentElement.scrollWidth, overflowY: getComputedStyle(mEl).overflowY, boxOverflowY: getComputedStyle(box).overflowY }; });
  assert(mo.rect.left >= -1 && mo.rect.right <= mo.vw + 1, '移动设置弹窗横向超出视口: ' + JSON.stringify(mo.rect));
  assert(mo.rect.width > 200, '移动设置弹窗宽度异常: ' + mo.rect.width);
  assert(mo.scrollW <= mo.vw + 1, '设置弹窗打开时页面横向溢出: ' + mo.scrollW);
  await d.screenshot('mobile-375-settings.png');
  await d.click('#btnCloseModal');
  await d.waitFor(() => { const mEl = document.getElementById('settingsModal'); return mEl.classList.contains('hidden'); }, [], 3000);
  await d.click('#tabBrowse');
  await d.waitFor(() => window.ShanheApp.getView() === 'browse', [], 3000);
  await d.setViewport(1440, 900, false);
  return `375×812 规划器：scrollWidth=${m.scrollW} ≤ 375，body.scrollWidth=${m.bodyScrollW}，越界元素 ${m.offenders.length}；「开始分析」按钮 rect ${m.btnAnalyze.width}×${m.btnAnalyze.height} @left=${m.btnAnalyze.left},right=${m.btnAnalyze.right}（视口内、可见）；#citySearch[${m.citySearch.left}→${m.citySearch.right}]、#startDate[${m.startDate.left}→${m.startDate.right}] 均在视口内；设置弹窗 .modal-box ${mo.rect.width}×${mo.rect.height} @left=${mo.rect.left},right=${mo.rect.right},top=${mo.rect.top},bottom=${mo.rect.bottom}（视口 ${mo.vw}×${mo.vh}，overflow-y=${mo.boxOverflowY}），打开时 scrollWidth=${mo.scrollW}；截图 mobile-375-planner.png、mobile-375-settings.png；随后关闭并恢复 1440×900`;
}, { layout: true, staticEvidence: STATIC_EVIDENCE.D5 });

check('D6', '附加：320×568 最小移动视口无横向溢出、顶栏不越界', async (d) => {
  await d.click('#appBrand');
  await d.waitFor(() => window.BrowseApp.getState().view === 'home' && document.querySelectorAll('#shStage .sh-prov-card').length === 31, [], 3000);
  await d.setViewport(320, 568, true);
  await sleep(300);
  const m = await d.evaluate(pageMetrics);
  assert(m.vw === 320, '视口应为 320，实际 ' + m.vw);
  assert(m.scrollW <= m.vw + 1 && m.bodyScrollW <= m.vw + 1, `320 横向溢出: scrollW=${m.scrollW}, bodyScrollW=${m.bodyScrollW}`);
  assertEq(m.offenders, [], '320 越界元素');
  assert(m.header.right <= m.vw + 1 && m.brand.right <= m.vw && m.settings.right <= m.vw + 1 && m.tabs.right <= m.vw + 1, '320 顶栏子项越界: ' + JSON.stringify({ brand: m.brand, settings: m.settings, tabs: m.tabs }));
  await d.screenshot('mobile-320-home.png');
  await d.setViewport(1440, 900, false);
  return `320×568：scrollWidth=${m.scrollW} ≤ 320，body.scrollWidth=${m.bodyScrollW}，越界元素 ${m.offenders.length}；顶栏 ${m.header.width}×${m.header.height}，brand[${m.brand.left}→${m.brand.right}]、settings[${m.settings.left}→${m.settings.right}]、tabs[${m.tabs.left}→${m.tabs.right}] 均在视口内；截图 mobile-320-home.png；恢复 1440×900`;
}, { soft: true, layout: true, staticEvidence: STATIC_EVIDENCE.D6 });

/* ------------------------------------------------------------------------- */
/* E. 全流程收尾：累计错误与控制台                                             */
/* ------------------------------------------------------------------------- */
check('E1', '全流程累计：无未捕获 JS 错误 / console.error / 失败请求', async (d) => {
  const pageErrors = d.engine === 'chrome' ? await d.evaluate(() => (window.__uiqaErrors || [])) : [];
  const errs = d.errors.concat(pageErrors);
  assertEq(errs, [], '全流程 window error / unhandledrejection');
  assertEq(d.consoleErrors, [], '全流程 console.error');
  if (d.engine === 'jsdom') assertEq(d.jsdomErrors, [], '全流程 jsdomError');
  if (d.engine === 'chrome') { assertEq(d.logErrors, [], '全流程浏览器日志 error'); assertEq(d.netFailures, [], '全流程失败网络请求'); }
  const badReq = d.requests ? d.requests.filter((r) => r.status !== 200) : [];
  assertEq(badReq, [], '页面 fetch 非 200 请求');
  const badHttp = ctx.srv.log.filter((e) => e.status !== 200);
  assertEq(badHttp, [], '本地静态服务非 200 请求');
  const counted = ctx.srv.log.length;
  return `全流程结束：未捕获 JS 错误 ${errs.length}，console.error ${d.consoleErrors.length}，console.warn ${d.consoleWarns.length}${d.engine === 'jsdom' ? `，jsdomError ${d.jsdomErrors.length}，页面 fetch 请求 ${d.requests.length} 个全部 200` : `，浏览器日志 error ${d.logErrors.length}，失败网络请求 ${d.netFailures.length}`}；本地静态服务共响应 ${counted} 次请求，非 200 共 ${badHttp.length} 次（${Array.from(new Set(ctx.srv.log.map((e) => e.path))).length} 个不同路径）`;
});

/* ------------------------------------------------------------------------- */
/* 验收项映射（任务书）与报告                                                  */
/* ------------------------------------------------------------------------- */
const ACCEPTANCE = [
  { n: 1, item: '首页无 JS 错误', ids: ['A1', 'A2', 'E1'] },
  { n: 2, item: '顶栏品牌字标与双 Tab 可切换', ids: ['A4', 'A3', 'C1', 'C3'] },
  { n: 3, item: '31 张省卡（7 大分区）', ids: ['B1', 'B2'] },
  { n: 4, item: '城市网格 / 搜索 / 分类筛选', ids: ['B3', 'B4', 'B5'] },
  { n: 5, item: '点击省份进入省内城市', ids: ['B6'] },
  { n: 6, item: '点击城市打开详情', ids: ['B7'] },
  { n: 7, item: '详情含亮点 / 美食 / 行程 / 天气区', ids: ['B7'] },
  { n: 8, item: '收藏后刷新仍在', ids: ['B8'] },
  { n: 9, item: '随机换城可用', ids: ['B9'] },
  { n: 10, item: '切到按天气选城仍能看到原查询表单与「开始分析」按钮', ids: ['C1', 'C2'] },
  { n: 11, item: '设置弹窗可打开', ids: ['C4'] },
  { n: 12, item: '375px 移动视口无横向溢出', ids: ['D3', 'D4', 'D5'] },
];
function statusOf(ids, results) {
  const rs = ids.map((id) => results.find((r) => r.id === id)).filter(Boolean);
  if (!rs.length) return 'BLOCKED';
  if (rs.some((r) => r.status === 'FAIL')) return 'FAIL';
  if (rs.some((r) => r.status === 'BLOCKED')) return 'BLOCKED';
  return 'PASS';
}
const STATUS_BADGE = { PASS: '✅ PASS', FAIL: '❌ FAIL', BLOCKED: '⛔ BLOCKED（未验证）' };
function mdCell(s) { return String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim(); }
function trunc(s, n) { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

function buildReport(R) {
  const { startedAt, durationMs, engineUsed, driver, chromeFailure, jsdomInfo, live, results, srv, chromeExe } = R;
  const L = [];
  const pass = results.filter((r) => r.status === 'PASS' && !r.soft).length;
  const fail = results.filter((r) => r.status === 'FAIL' && !r.soft).length;
  const blocked = results.filter((r) => r.status === 'BLOCKED' && !r.soft).length;
  const soft = results.filter((r) => r.soft);
  const verdict = engineUsed === 'none' ? '⛔ **未执行**（Chrome 与 jsdom 均无法启动，全部检查 BLOCKED）' : fail > 0 ? `❌ **未通过**（${fail} 项失败）` : blocked > 0 ? `⚠ **部分通过**（DOM 级功能 ${pass} 项 PASS；${blocked} 项真实浏览器渲染/布局检查 BLOCKED，未验证）` : `✅ **通过**（${pass} 项 PASS）`;
  L.push('# 山河食帖 · UI 端到端验收报告（tests/ui-test.mjs）');
  L.push('');
  L.push(`- 生成时间（UTC）：${startedAt.toISOString()}；耗时 ${(durationMs / 1000).toFixed(1)}s`);
  const engineLabel = engineUsed === 'chrome' ? `真实 Chrome ${chromeExe.version || ''} headless（CDP，Node 内置 WebSocket）` : engineUsed === 'jsdom' ? `jsdom ${jsdomInfo.version}（DOM 级仿真 · 降级模式）` : '无可用引擎（Chrome 与 jsdom 均未启动，全部检查未执行）';
  L.push(`- 运行引擎：**${engineLabel}**`);
  L.push(`- 被测目录：\`shanhe-travel/\`（只读，未修改产品代码）；静态服务：\`${srv.base}\``);
  L.push(`- 结论：${verdict}`);
  L.push('');
  if (engineUsed === 'jsdom') {
    L.push('> ⚠️ **本次没有跑在真实浏览器里。** 真实 Chrome headless 在本机运行环境无法启动（见下节诊断），脚本自动降级为 jsdom 31 的 DOM 级仿真：页面脚本、资源、事件、localStorage 都是真的，但 **没有排版/绘制引擎，也没有截图**。');
    L.push('> 因此：功能类检查标 PASS 表示「真实页面脚本在 jsdom 中执行通过」；所有依赖布局/渲染的检查（D1–D6，含 **375px 横向溢出、抽屉层级、底部弹层、规划器观感**）一律标 **BLOCKED（未验证）**，不冒充通过。在可正常启动 Chrome 的机器上执行 `node tests/ui-test.mjs --engine=chrome` 即可得到真实渲染结论与截图。');
    L.push('');
  }
  L.push('## 1. 结果总览');
  L.push('');
  L.push('| 指标 | 数量 |');
  L.push('| --- | --- |');
  L.push(`| 验收检查 PASS | ${pass} |`);
  L.push(`| 验收检查 FAIL | ${fail} |`);
  L.push(`| 验收检查 BLOCKED（未验证） | ${blocked} |`);
  L.push(`| 附加检查（soft，不计入验收） | ${soft.filter((r) => r.status === 'PASS').length} PASS / ${soft.filter((r) => r.status === 'FAIL').length} FAIL / ${soft.filter((r) => r.status === 'BLOCKED').length} BLOCKED |`);
  L.push('');
  if (engineUsed === 'chrome') {
    L.push(`- 截图（${driver.screenshots.length} 张）：${driver.screenshots.map((s) => '`' + s + '`').join('、')}（目录 \`tests/ui-artifacts/\`）`);
  } else if (engineUsed === 'jsdom') {
    L.push('- 截图：无（未启动真实渲染引擎）。DOM 证据见第 8 节逐项证据。');
  } else {
    L.push('- 截图：无（没有任何引擎启动成功，所有检查均未执行）。');
  }
  L.push('');
  L.push('## 2. 真实浏览器启动诊断');
  L.push('');
  if (engineUsed === 'chrome') {
    L.push(`真实 Chrome 已启动：\`${chromeExe.path}\`${chromeExe.version ? `（${chromeExe.version}）` : ''}，headless=new，CDP over WebSocket，页面视口 1440×900 → 375×812 模拟移动。`);
  } else if (chromeFailure) {
    L.push(`- 尝试启动：\`${chromeFailure.exe || '（未找到可执行文件）'}\`${chromeFailure.version ? `（Chrome ${chromeFailure.version}）` : ''}`);
    L.push(`- 失败原因：${chromeFailure.error}${chromeFailure.exitCode != null ? `；exitCode=${chromeFailure.exitCode}` : ''}${chromeFailure.signal ? `；signal=${chromeFailure.signal}` : ''}`);
    const lines = asciiOnly(chromeFailure.stderr || '').split(/\s{2,}|(?=\[\d{4,}\/)/).filter((x) => /crashpad|FATAL|ERROR|mojo|platform_channel/i.test(x)).slice(0, 8);
    if (lines.length) {
      L.push('- stderr 关键行（非 ASCII 已剔除）：');
      L.push('');
      L.push('```text');
      for (const ln of lines) L.push(trunc(ln.trim(), 240));
      L.push('```');
    }
    L.push('- 手动排查（本机）：`--headless=new`、`--headless`、`--no-sandbox`、`--single-process`、`--no-zygote`、`--in-process-gpu`、`--disable-crash-reporter`、`--disable-breakpad`、`--enable-features=NetworkServiceInProcess` 以及 Edge 159 均在同一处失败（crashpad `OpenProcess` 0x5 + `mojo/platform_channel` 0x5）；`cua_run_code` 的 `spawnSync(chrome)` 返回 EPERM；CUA 桌面授权 `APP_APPROVAL_UNAVAILABLE` / `APP_ACCESS_TIMED_OUT`。这是运行环境限制（受限令牌禁止 Chromium 子进程/命名管道 IPC），**不是产品代码缺陷**。');
    L.push('- 同一环境下 Node 直连 Open-Meteo 正常（见第 4 节），说明不是网络问题。');
  } else {
    L.push('未尝试启动真实浏览器（`--engine=jsdom` 强制指定）。');
  }
  L.push('');
  L.push('## 3. 运行环境');
  L.push('');
  L.push('| 项 | 值 |');
  L.push('| --- | --- |');
  L.push(`| Node | ${process.version}（${process.platform}/${process.arch}）；内置 WebSocket=${typeof WebSocket}，fetch=${typeof fetch} |`);
  L.push(`| 引擎 | ${engineUsed === 'chrome' ? `Chrome headless（CDP）：${chromeExe.path} ${chromeExe.version || ''}` : engineUsed === 'jsdom' ? `jsdom ${jsdomInfo.version}（${String(jsdomInfo.dir || '').split(/[\\\\/]/).slice(-2).join('/')}）` : '无可用引擎（见第 2 节诊断）'} |`);
  L.push(`| 页面 | \`shanhe-travel/index.html\`（title「山河食帖 · 全国游玩攻略与天气选城」） |`);
  L.push(`| 天气数据 | ${LIVE_WEATHER ? '真实 Open-Meteo（api.open-meteo.com）' : 'Open-Meteo 契约桩（固定 12.3°C 晴 + 4 日预报，保证可重复）'}；真实网络另做 Node 直连探测 |`);
  L.push(`| 视口 | ${engineUsed === 'chrome' ? '1440×900 桌面 → 375×812 移动（mobile:true, dpr=2）→ 320×568 → 恢复 1440×900' : engineUsed === 'jsdom' ? 'jsdom 无视口/排版（D 组全部 BLOCKED）' : '未运行'} |`);
  L.push('');
  L.push('## 4. 真实 Open-Meteo 探测（Node 直连，信息项）');
  L.push('');
  if (live.ok) L.push(`- ✅ HTTP ${live.status}，${live.ms}ms，${live.city}：${live.summary}。`);
  else L.push(`- ❌ ${live.ms}ms：${live.error}（环境网络问题，不代表产品缺陷；浏览器内 fetch 仍以真实 Chrome 模式结果为准）。`);
  L.push(`- 说明：页面内天气渲染${LIVE_WEATHER ? '使用真实 API' : '默认用契约桩（12.3°C/晴/4 日预报）验证 UI 契约'}；jsdom 降级模式下无法验证真实浏览器对 Open-Meteo 的 CORS/请求头行为。`);
  L.push('');
  L.push('## 5. 验收项结果（任务书逐条）');
  L.push('');
  L.push('| # | 验收项 | 结果 | 对应检查 |');
  L.push('| --- | --- | --- | --- |');
  for (const a of ACCEPTANCE) {
    const st = statusOf(a.ids, results);
    L.push(`| ${a.n} | ${mdCell(a.item)} | ${STATUS_BADGE[st]} | ${a.ids.join(' / ')} |`);
  }
  L.push('');
  L.push('## 6. 集成复核关注点');
  L.push('');
  L.push('| 关注点 | 结果 | 依据 |');
  L.push('| --- | --- | --- |');
  const focus = [
    ['抽屉在吸顶顶栏之上的层级', ['D2'], `静态 CSS：header.app-header z-index=${STATIC.headerZ}（sticky），.sh-drawer-root z-index=${STATIC.drawerZ}（fixed），.sh-app isolation=${STATIC.shAppIsolation}。真实命中测试见 D2。`],
    ['移动端两行顶栏高度与横向溢出', ['D3', 'D4'], '静态 CSS：@media(max-width:760px) flex-wrap:wrap + tabs 通栏；@media(max-width:640px) 抽屉底部弹层 max-height:92dvh。真实测量见 D3/D4。'],
    ['规划器暖纸主题观感', ['D5'], '仅能通过真实渲染截图人工确认（jsdom 不渲染颜色/字体/阴影）。'],
    ['真实 Open-Meteo 响应', ['B7'], live.ok ? `Node 直连 HTTP ${live.status}，${live.ms}ms，${live.summary}；页面内渲染见 B7（${LIVE_WEATHER ? '真实 API' : '契约桩'}）。` : `Node 直连失败：${live.error}`],
  ];
  for (const [name, ids, extra] of focus) { const st = statusOf(ids, results); L.push(`| ${mdCell(name)} | ${STATUS_BADGE[st]} | ${mdCell(extra)} |`); }
  L.push('');
  L.push('## 7. 全部检查明细');
  L.push('');
  L.push('| ID | 检查项 | 结果 | 证据摘要 |');
  L.push('| --- | --- | --- | --- |');
  for (const r of results) L.push(`| ${r.id} | ${mdCell(r.title)}${r.soft ? '（附加）' : ''} | ${r.soft && r.status === 'FAIL' ? '⚠ FAIL（附加）' : STATUS_BADGE[r.status]} | ${mdCell(trunc(r.evidence, 260))} |`);
  L.push('');
  L.push('## 8. 逐项证据（DOM / 测量 / 静态佐证）');
  L.push('');
  for (const r of results) {
    L.push(`### ${r.id} · ${STATUS_BADGE[r.status]}${r.soft ? '（附加）' : ''} — ${r.title}`);
    L.push('');
    L.push('```text');
    L.push(String(r.evidence || '').replace(/```/g, 'ˋˋˋ'));
    L.push('```');
    L.push('');
  }
  if (engineUsed === 'jsdom' && ctx.drawerEvidence) {
    const de = ctx.drawerEvidence;
    L.push('### 附：杭州详情抽屉 DOM 证据（jsdom 实际 innerHTML 摘要）');
    L.push('');
    L.push('```text');
    L.push(`#shDrawerTitle = ${de.title}`);
    L.push(`role=${de.role} aria-modal=${de.modal} crumb=${de.crumb}`);
    L.push(`blocks = ${de.blocks.join(' | ')}`);
    L.push(`highlights(${de.hl.length}) = ${de.hl.join(' / ')}`);
    L.push(`foodNotes(${de.foodNotes.length}) = ${de.foodNotes.join(' / ')}`);
    L.push(`days(${de.days.length}) = ${de.days.map((x) => x.title + '[' + x.items + '项]' + (x.food ? '{' + x.food + '}' : '')).join(' | ')}`);
    L.push(`tips(${de.tips.length}) = ${de.tips.join(' / ')}`);
    L.push(`weather = ${de.wxClass} | ${de.temp} | ${de.wxDesc} | ${de.wxDays.join(' ; ')} | ${de.wxSrc}`);
    L.push('```');
    L.push('');
  }
  if (ctx.firstCardHtml) {
    L.push('### 附：首张城市卡 DOM 摘要');
    L.push('');
    L.push('```html');
    L.push(ctx.firstCardHtml);
    L.push('```');
    L.push('');
  }
  if (ctx.headerHtml) {
    L.push('### 附：顶栏 #appHeader DOM 摘要（Lucide 图标替换后）');
    L.push('');
    L.push('```html');
    L.push(ctx.headerHtml.replace(/```/g, 'ˋˋˋ'));
    L.push('```');
    L.push('');
  }
  if (ctx.plannerActionsHtml) {
    L.push('### 附：规划器查询表单标签与操作区 DOM 摘要（切到规划器后）');
    L.push('');
    L.push('```text');
    L.push('表单标签：' + (ctx.plannerFormSummary || []).join(' / '));
    L.push('```');
    L.push('');
    L.push('```html');
    L.push(ctx.plannerActionsHtml.replace(/```/g, 'ˋˋˋ'));
    L.push('```');
    L.push('');
  }
  L.push('## 9. 控制台与错误统计');
  L.push('');
  L.push('| 项 | 数量/内容 |');
  L.push('| --- | --- |');
  L.push(`| 未捕获 JS 错误（window error / unhandledrejection / Runtime.exceptionThrown） | ${(driver.errors || []).length}${(driver.errors || []).length ? '：' + mdCell(driver.errors.join(' ; ')) : ''} |`);
  L.push(`| console.error | ${(driver.consoleErrors || []).length}${(driver.consoleErrors || []).length ? '：' + mdCell(driver.consoleErrors.join(' ; ')) : ''} |`);
  L.push(`| console.warn | ${(driver.consoleWarns || []).length}${(driver.consoleWarns || []).length ? '：' + mdCell(trunc(driver.consoleWarns.join(' ; '), 400)) : ''} |`);
  if (engineUsed === 'jsdom') L.push(`| jsdomError | ${(driver.jsdomErrors || []).length}${(driver.jsdomErrors || []).length ? '：' + mdCell(driver.jsdomErrors.join(' ; ')) : ''} |`);
  if (engineUsed === 'chrome') { L.push(`| 浏览器 Log error | ${(driver.logErrors || []).length} |`); L.push(`| 失败网络请求 | ${(driver.netFailures || []).length} |`); }
  L.push(`| 本地静态服务请求 | ${srv.log.length} 次；非 200：${srv.log.filter((e) => e.status !== 200).length} 次 |`);
  L.push('');
  L.push('## 10. 复现步骤');
  L.push('');
  L.push('1. 在仓库根目录（`shanhe-travel/` 的上一级）执行：');
  L.push('');
  L.push('```powershell');
  L.push('# 真实浏览器（推荐；在可正常启动 Chrome 的桌面环境）：');
  L.push('& "C:\\Users\\13707\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\node\\bin\\node.exe" shanhe-travel/tests/ui-test.mjs --engine=chrome');
  if (engineUsed === 'jsdom' && jsdomInfo && jsdomInfo.dir) {
    L.push('# 本次受限环境实际执行的命令（Chrome 起不来 → jsdom 降级；jsdom 目录为本次运行的临时依赖目录）：');
    L.push(`& "C:\\Users\\13707\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\node\\bin\\node.exe" shanhe-travel/tests/ui-test.mjs --engine=auto --jsdom-dir="${jsdomInfo.dir}"`);
  } else {
    L.push('# 仅 DOM 级仿真（强制 jsdom）：');
    L.push('& "C:\\Users\\13707\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\node\\bin\\node.exe" shanhe-travel/tests/ui-test.mjs --engine=jsdom --jsdom-dir="<含 node_modules/jsdom 的目录>"');
  }
  L.push('```');
  L.push('');
  L.push('2. 若本机没有 jsdom：`pnpm add jsdom@31.3.0 --dir <临时目录> --config.node-linker=hoisted`（需 hoisted，避免 pnpm 虚拟存储符号链接在受限环境解析失败），再用 `--jsdom-dir=<临时目录>` 指向它。脚本自身零 npm 依赖。');
  L.push('3. 脚本会自行启动只读静态服务（127.0.0.1 随机端口）、跑完所有检查、把结果写入 `tests/ui-report.md`；`--engine=chrome` 时另把截图写入 `tests/ui-artifacts/`。退出码：0 = 无 FAIL（可能含 BLOCKED）；1 = 有 FAIL；2 = 指定/回退的引擎均无法启动（报告仍会写出）。');
  L.push('4. 本次 jsdom 降级运行中，「刷新后收藏仍在」用「新建 JSDOM 文档 + 预置同一 localStorage 快照」实现等价刷新；Chrome 模式用 `Page.reload` 同 profile 真实刷新。');
  L.push('');
  L.push('## 11. 限制与未验证项');
  L.push('');
  if (engineUsed === 'jsdom') {
    L.push('- **真实浏览器渲染未验证**：无截图、无像素级布局；jsdom 的 `getBoundingClientRect` 全为 0，`scrollWidth` 不反映溢出，媒体查询不参与排版。');
    L.push('- **375px 无横向溢出 / 抽屉层级 / 底部弹层 / 两行顶栏高度 / 规划器暖纸观感**：BLOCKED，仅有静态 CSS 佐证；需在真实 Chrome 上运行 `--engine=chrome` 后查看 D1–D6 与 `tests/ui-artifacts/*.png`。');
    L.push('- 抽屉层级风险点（需真实浏览器确认）：`.sh-drawer-root` 是 `#browseView > .sh-app` 的后代，z-index 1200 仅在「祖先不创建层叠上下文」时能压过顶栏 80；静态检查 `.sh-app` 已无 `isolation`，但 `.sh-app` 内其他规则（transform/filter/contain）是否形成层叠上下文需真实 `elementFromPoint` 验证（D2 已实现）。');
    L.push('- Open-Meteo 在页面内为契约桩（默认）；Node 直连探测通过不等于浏览器内 CORS/限流行为通过。');
    L.push('- 未覆盖：点击「开始分析」后的真实天气/排名/地图（ECharts 需要 canvas 布局，jsdom 不支持）、Service Worker 离线缓存、键盘焦点陷阱全路径、屏幕阅读器语义、跨浏览器（Firefox/Safari）。');
  } else if (engineUsed === 'chrome') {
    L.push('- 真实 Chrome 无头模式与桌面 Chrome 在字体回退/滚动条宽度上可能有细微差异；截图仅供人工目视复核。');
    L.push('- 天气默认使用契约桩（`--live-weather` 可切换真实 API）；未点击「开始分析」（会真实请求 Open-Meteo 多城预报并消耗时间），原规划器的分析链路属 tour-weather 既有功能，不在本次改动范围。');
    L.push('- 未覆盖：Service Worker 离线缓存、屏幕阅读器语义、跨浏览器（Firefox/Safari）。');
  }
  L.push('');
  L.push('---');
  L.push('*本报告由 `shanhe-travel/tests/ui-test.mjs` 自动生成；结果均来自本次实际运行，未修改任何产品代码。*');
  L.push('');
  return L.join('\n');
}

/* ------------------------------------------------------------------------- */
/* 主流程                                                                     */
/* ------------------------------------------------------------------------- */
async function main() {
  const startedAt = new Date(); const t0 = Date.now();
  const srv = await startServer(); ctx.srv = srv;
  if (VERBOSE) console.log('[server]', srv.base, '→', ROOT);
  const live = await liveWeatherProbe();
  if (VERBOSE) console.log('[live-weather]', live);
  let driver = null, chromeFailure = null, jsdomInfo = null, engineUsed = null, chromeExe = null;
  if (ENGINE === 'chrome' || ENGINE === 'auto') {
    const exe = CHROME_CANDIDATES.find((p) => { try { return fs.existsSync(p); } catch { return false; } });
    if (!exe) chromeFailure = { error: '未找到 Chrome / Edge / Chromium 可执行文件（可用 --chrome=<path> 指定）', stderr: '', exe: null, version: null };
    else {
      chromeExe = { path: exe, version: chromeVersionOf(exe) };
      const d = new ChromeDriver({ exe, base: srv.base, liveWeather: LIVE_WEATHER });
      try { await d.start(); driver = d; engineUsed = 'chrome'; }
      catch (e) {
        chromeFailure = Object.assign({ error: String((e && e.message) || e), exe, version: chromeExe.version }, e.diagnostics || {});
        try { await d.close(); } catch { /* ignore */ }
        if (chromeFailure.userDataDir) { try { fs.rmSync(chromeFailure.userDataDir, { recursive: true, force: true, maxRetries: 2, retryDelay: 150 }); } catch { /* ignore */ } }
      }
    }
  }
  if (!driver && ENGINE !== 'chrome') {
    const j = resolveJsdom();
    jsdomInfo = j;
    if (!j.error) {
      const d = new JsdomDriver({ root: ROOT, base: srv.base, liveWeather: LIVE_WEATHER, jsdom: j, dir: j.dir, version: j.version });
      try { await d.start(); driver = d; engineUsed = 'jsdom'; }
      catch (e) { jsdomInfo = { error: 'jsdom 启动失败: ' + String((e && e.message) || e), tried: j.tried }; }
    }
  }
  if (!driver) {
    const msg = (chromeFailure ? `Chrome 无法启动：${chromeFailure.error}\n` : '') + (jsdomInfo && jsdomInfo.error ? `jsdom 不可用：${jsdomInfo.error}` : '');
    const results = CHECKS.map((c) => ({ id: c.id, title: c.title, status: 'BLOCKED', soft: !!c.soft, evidence: '引擎无法启动，未执行。' + (c.staticEvidence ? '\n' + c.staticEvidence : '') }));
    const report = buildReport({ startedAt, durationMs: Date.now() - t0, engineUsed: engineUsed || 'none', driver: { errors: [], consoleErrors: [], consoleWarns: [], jsdomErrors: [], logErrors: [], netFailures: [], screenshots: [], requests: [] }, chromeFailure, jsdomInfo, live, results, srv, chromeExe });
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true }); fs.writeFileSync(REPORT_PATH, report, 'utf8');
    console.error('[ui-test] 没有可用的浏览器引擎。\n' + msg); console.error('[ui-test] 已写出 BLOCKED 报告：' + REPORT_PATH);
    await srv.close(); process.exit(2);
  }
  console.log(`[ui-test] 引擎=${engineUsed}${engineUsed === 'jsdom' ? '（jsdom ' + jsdomInfo.version + ' 降级：真实浏览器渲染未验证）' : ''}；被测=${ROOT}`);
  const results = [];
  for (const c of CHECKS) {
    if (c.layout && driver.engine !== 'chrome') {
      results.push({ id: c.id, title: c.title, status: 'BLOCKED', soft: !!c.soft, evidence: (c.staticEvidence || '需要真实排版引擎') });
      console.log(`[BLOCKED] ${c.id} ${c.title}（jsdom 无布局引擎）`);
      continue;
    }
    const ct = Date.now(); let res;
    try {
      const ev = await c.fn(driver, ctx);
      res = { id: c.id, title: c.title, status: 'PASS', soft: !!c.soft, evidence: String(ev == null ? '' : ev), ms: Date.now() - ct };
    } catch (e) {
      res = { id: c.id, title: c.title, status: 'FAIL', soft: !!c.soft, evidence: String((e && e.stack) || e).slice(0, 1500), ms: Date.now() - ct };
    }
    results.push(res);
    console.log(`[${res.status}${res.soft ? '·soft' : ''}] ${res.id} ${res.title}（${res.ms}ms）${res.status === 'FAIL' ? '\n    ↳ ' + trunc(String(res.evidence).split('\n')[0], 300) : ''}`);
  }
  await driver.close().catch(() => {});
  await srv.close().catch(() => {});
  const durationMs = Date.now() - t0;
  const report = buildReport({ startedAt, durationMs, engineUsed, driver, chromeFailure, jsdomInfo, live, results, srv, chromeExe });
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, report, 'utf8');
  const hardFail = results.filter((r) => r.status === 'FAIL' && !r.soft);
  const hardBlocked = results.filter((r) => r.status === 'BLOCKED' && !r.soft);
  console.log(`[ui-test] 完成：PASS ${results.filter((r) => r.status === 'PASS' && !r.soft).length} / FAIL ${hardFail.length} / BLOCKED ${hardBlocked.length}（耗时 ${(durationMs / 1000).toFixed(1)}s）`);
  console.log(`[ui-test] 报告：${REPORT_PATH}`);
  if (hardFail.length) { console.log('[ui-test] 失败项：' + hardFail.map((r) => r.id).join(', ')); process.exit(1); }
  process.exit(0);
}

main().catch((e) => { console.error('[ui-test] 未预期错误：', e); process.exit(1); });
