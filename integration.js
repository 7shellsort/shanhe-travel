/*!
 * 山河食帖 · 集成层 (integration.js)
 * ------------------------------------------------------------------
 * 把「逛攻略」浏览模块（browse.js → window.BrowseApp，挂载 #browseView）与
 * tour-weather 原规划器（app.js → #plannerView）拼到同一页：
 *
 *   · 顶栏双 Tab 切换（逛攻略 / 按天气选城），同步 .is-active 与 aria-selected；
 *   · 视图可见性：#browseView.hidden ↔ #plannerView.hidden（保留 app.js 依赖的全部 ID）；
 *   · 切回逛攻略时按需调用 BrowseApp.refresh()（仅在数据未就绪/上次加载失败时重试，
 *     不打断用户正在看的省市视图）；切到规划器时派发 resize，让 ECharts 按可见尺寸重算；
 *   · 地址栏 #browse / #planner 同步：支持刷新后停留在原视图、支持浏览器前进/后退；
 *   · 对外 window.ShanheApp = { switchView, getView, refreshBrowse, openCity, openProvince, goHome }；
 *   · 事件：document 上派发 CustomEvent('shanhe:viewchange', { detail: { view, previous } })。
 *
 * 不修改 app.js / lib.js / browse.js；只操作顶栏、两个视图容器与地址栏 hash。
 * 兼容 ES5（var / function），与底座脚本风格一致；所有 DOM 查询均带空值保护。
 */
(function () {
  'use strict';

  var VIEW_BROWSE = 'browse';
  var VIEW_PLANNER = 'planner';
  var VERSION = '1.0.0';

  var els = { header: null, brand: null, browse: null, planner: null, tabs: [] };
  var state = { view: null, inited: false, fallbackShown: false };

  function byId(id) { return document.getElementById(id); }

  /* 把任意写法归一化成 'browse' | 'planner'；无法识别返回 null */
  function normalizeView(view) {
    var v = String(view == null ? '' : view).replace(/^#\/?/, '').trim().toLowerCase();
    if (v === VIEW_PLANNER || v === 'weather' || v === 'plannerview' || v === 'tabplanner' || v === 'planner-view') return VIEW_PLANNER;
    if (v === VIEW_BROWSE || v === 'guide' || v === 'home' || v === 'browseview' || v === 'tabbrowse' || v === 'browse-view') return VIEW_BROWSE;
    return null;
  }

  function readHash() {
    var h = '';
    try { h = String(window.location.hash || ''); } catch (e) { h = ''; }
    return normalizeView(h) || VIEW_BROWSE;
  }

  function browseApp() { return window.BrowseApp || null; }

  function isBrowseMounted() {
    return !!(els.browse && els.browse.querySelector && els.browse.querySelector('.sh-app'));
  }

  function dispatch(name, detail) {
    try {
      var ev;
      if (typeof window.CustomEvent === 'function') ev = new window.CustomEvent(name, { detail: detail, bubbles: true });
      else {
        ev = document.createEvent('CustomEvent');
        ev.initCustomEvent(name, true, false, detail);
      }
      document.dispatchEvent(ev);
    } catch (e) { /* 老环境忽略 */ }
  }

  /* ------------------------------------------------------------------
   * 地址栏同步
   * ------------------------------------------------------------------ */
  function writeLocation(view, replace) {
    var target = '#' + view;
    try {
      if (window.location.hash === target) return;
      if (window.history && typeof window.history.replaceState === 'function' && typeof window.history.pushState === 'function') {
        if (replace) window.history.replaceState({ shanheView: view }, '', target);
        else window.history.pushState({ shanheView: view }, '', target);
        return;
      }
    } catch (e) { /* file:// 或受限环境：退回 hash 赋值 */ }
    try {
      // 会触发 hashchange → onLocationChange；那时 state.view 已更新，不会重复切换
      window.location.hash = view;
    } catch (e2) { /* 完全不可写时忽略，视图切换本身不受影响 */ }
  }

  function onLocationChange() {
    var next = readHash();
    if (next === state.view) return;
    // 浏览器前进/后退：不写历史、不强制滚顶（把滚动位置交还给浏览器恢复）
    applyView(next, { history: 'none', scroll: false });
  }

  /* ------------------------------------------------------------------
   * 浏览模块的按需刷新
   * ------------------------------------------------------------------ */
  function ensureBrowseReady() {
    var app = browseApp();
    if (!app || typeof app.refresh !== 'function') return false;
    if (!isBrowseMounted()) return false;              // 模块还没挂载/初始化未完成，不贸然 refresh
    var ready = true;
    if (typeof app.isReady === 'function') {
      try { ready = !!app.isReady(); } catch (e) { ready = true; }
    }
    if (ready) return false;                            // 数据已就绪：保留用户当前浏览位置，不重载
    try {
      var p = app.refresh();
      if (p && typeof p.then === 'function') {
        p.then(function (ok) { dispatch('shanhe:browserefresh', { ok: !!ok }); }, function () {});
      }
      return true;
    } catch (e) { return false; }
  }

  function showBrowseFallback() {
    if (state.fallbackShown || !els.browse) return;
    if (els.browse.children && els.browse.children.length) return;   // 已有模块内容或兜底面板
    state.fallbackShown = true;
    var box = document.createElement('div');
    box.className = 'app-fallback';
    box.setAttribute('role', 'alert');
    box.innerHTML =
      '<h2>攻略手册暂时没翻开</h2>' +
      '<p>浏览模块（browse.js）没有加载成功，可能是网络中断或离线缓存尚未就绪。<br>「按天气选城」仍然可用；也可以点下面按钮重新载入攻略。</p>' +
      '<button type="button" class="app-fallback-retry">重新加载攻略</button>';
    var btn = box.querySelector('.app-fallback-retry');
    if (btn) btn.addEventListener('click', function () { try { window.location.reload(); } catch (e) {} });
    els.browse.appendChild(box);
  }

  /* 规划器从隐藏变为可见时，让 ECharts 等按真实尺寸重算（app.js 监听 window resize） */
  function nudgePlannerLayout() {
    var fire = function () {
      try {
        var ev;
        if (typeof window.Event === 'function') ev = new window.Event('resize');
        else { ev = document.createEvent('Event'); ev.initEvent('resize', false, false); }
        window.dispatchEvent(ev);
      } catch (e) { /* ignore */ }
    };
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(function () { fire(); window.setTimeout(fire, 140); });
    } else {
      window.setTimeout(fire, 30);
      window.setTimeout(fire, 180);
    }
  }

  /* ------------------------------------------------------------------
   * 核心：应用某个视图
   *   opts.history: 'push' | 'replace' | 'none'（默认 'replace'）
   *   opts.scroll:  切换后是否回到页顶（默认 true；仅真实发生切换时生效）
   *   opts.focus:   是否把焦点移到激活的 Tab（键盘方向键用）
   *   opts.refresh: 切到逛攻略时是否按需刷新（默认 true）
   * ------------------------------------------------------------------ */
  function applyView(view, opts) {
    opts = opts || {};
    var next = normalizeView(view) || VIEW_BROWSE;
    var prev = state.view;
    var isPlanner = next === VIEW_PLANNER;

    if (!els.browse) els.browse = byId('browseView');
    if (!els.planner) els.planner = byId('plannerView');

    /* 1) 容器可见性 */
    if (els.browse) {
      els.browse.classList.toggle('hidden', isPlanner);
      els.browse.setAttribute('aria-hidden', isPlanner ? 'true' : 'false');
    }
    if (els.planner) {
      els.planner.classList.toggle('hidden', !isPlanner);
      els.planner.setAttribute('aria-hidden', isPlanner ? 'false' : 'true');
    }
    state.view = next;
    try { document.documentElement.setAttribute('data-shanhe-view', next); } catch (e) {}

    /* 2) 顶栏 Tab 状态（active 类 + 无障碍属性 + roving tabindex） */
    for (var i = 0; i < els.tabs.length; i++) {
      var tab = els.tabs[i];
      var on = tab.getAttribute('data-view') === next;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.setAttribute('tabindex', on ? '0' : '-1');
      if (on && opts.focus) {
        try { tab.focus({ preventScroll: true }); } catch (e1) { try { tab.focus(); } catch (e2) {} }
      }
    }

    /* 3) 地址栏（先写历史再滚顶，避免把上一个视图的滚动位置清零） */
    if (opts.history !== 'none') {
      writeLocation(next, opts.history !== 'push');
    }

    /* 4) 滚动 */
    if (opts.scroll !== false && prev !== null && prev !== next) {
      try { window.scrollTo(0, 0); } catch (e3) {}
    }

    /* 5) 进入逛攻略：数据未就绪/上次失败时重试；模块缺失时给兜底提示 */
    if (!isPlanner) {
      if (opts.refresh !== false) ensureBrowseReady();
      if (!browseApp()) showBrowseFallback();
    } else if (prev !== null && prev !== next) {
      /* 6) 进入规划器：隐藏期间渲染过的图表按可见尺寸重算 */
      nudgePlannerLayout();
    }

    /* 7) 通知外部 */
    if (prev !== next) dispatch('shanhe:viewchange', { view: next, previous: prev });
    return next;
  }

  /* ------------------------------------------------------------------
   * 顶栏交互
   * ------------------------------------------------------------------ */
  function onTabClick(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    var tab = e && e.currentTarget ? e.currentTarget : this;
    var v = normalizeView(tab && tab.getAttribute('data-view'));
    if (!v || v === state.view) return;
    applyView(v, { history: 'push', focus: false });
  }

  function onTabKeydown(e) {
    var key = e && e.key;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
    var n = els.tabs.length;
    if (!n) return;
    if (typeof e.preventDefault === 'function') e.preventDefault();
    var tab = e.currentTarget || this;
    var idx = els.tabs.indexOf(tab);
    if (idx < 0) idx = 0;
    var nextIdx = key === 'Home' ? 0 : key === 'End' ? n - 1 : (idx + (key === 'ArrowRight' ? 1 : -1) + n) % n;
    var target = els.tabs[nextIdx];
    var v = normalizeView(target.getAttribute('data-view'));
    if (!v) return;
    if (v === state.view) {
      try { target.focus({ preventScroll: true }); } catch (e1) { try { target.focus(); } catch (e2) {} }
      return;
    }
    applyView(v, { history: 'push', focus: true });
  }

  function onBrandClick(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    var app = browseApp();
    var wasPlanner = state.view === VIEW_PLANNER;
    if (wasPlanner) applyView(VIEW_BROWSE, { history: 'push', focus: false });
    else { try { window.scrollTo(0, 0); } catch (e1) {} }
    // 回到逛攻略首页：清空搜索/分类/省份钻取（BrowseApp.goHome 自带滚动到顶）
    if (app && typeof app.goHome === 'function') {
      var ready = true;
      if (typeof app.isReady === 'function') { try { ready = !!app.isReady(); } catch (e2) { ready = true; } }
      if (ready) { try { app.goHome(); } catch (e3) {} }
    }
  }

  function bindHeader() {
    Array.prototype.forEach.call(els.tabs, function (tab) {
      tab.addEventListener('click', onTabClick);
      tab.addEventListener('keydown', onTabKeydown);
    });
    if (els.brand) els.brand.addEventListener('click', onBrandClick);
  }

  /* ------------------------------------------------------------------
   * 对外接口
   * ------------------------------------------------------------------ */
  var ShanheApp = {
    version: VERSION,

    /* switchView('browse' | 'planner' | 'weather', options?) → 实际生效的视图名
       options: { history: 'push'|'replace'|'none', scroll: boolean, focus: boolean, refresh: boolean } */
    switchView: function (view, options) { return applyView(view, options || {}); },

    getView: function () { return state.view; },

    isView: function (view) { return normalizeView(view) === state.view; },

    /* 强制刷新攻略数据（等同 BrowseApp.refresh）；返回 Promise<boolean> 或 null */
    refreshBrowse: function () {
      var app = browseApp();
      if (!app || typeof app.refresh !== 'function') return null;
      try { return app.refresh(); } catch (e) { return null; }
    },

    /* 从规划器跳进攻略：切到逛攻略并打开指定城市/省份（数据未就绪时 BrowseApp 会排队） */
    openCity: function (idOrName) {
      applyView(VIEW_BROWSE, { history: 'push', scroll: false });
      var app = browseApp();
      if (app && typeof app.openCity === 'function') { try { return app.openCity(idOrName); } catch (e) {} }
      return false;
    },
    openProvince: function (idOrName) {
      applyView(VIEW_BROWSE, { history: 'push', scroll: false });
      var app = browseApp();
      if (app && typeof app.openProvince === 'function') { try { return app.openProvince(idOrName); } catch (e) {} }
      return false;
    },
    goHome: function () {
      applyView(VIEW_BROWSE, { history: 'push', scroll: true });
      var app = browseApp();
      if (app && typeof app.goHome === 'function') { try { return app.goHome(); } catch (e) {} }
      return false;
    }
  };

  /* ------------------------------------------------------------------
   * 初始化
   * ------------------------------------------------------------------ */
  function init() {
    els.header = byId('appHeader');
    els.brand = byId('appBrand');
    els.browse = byId('browseView');
    els.planner = byId('plannerView');
    els.tabs = Array.prototype.slice.call(document.querySelectorAll('.app-tab[data-view]'));

    bindHeader();
    window.addEventListener('popstate', onLocationChange);
    window.addEventListener('hashchange', onLocationChange);

    state.inited = true;
    // 初始视图：默认逛攻略；地址栏带 #planner 时直达规划器（replace 不污染历史）
    applyView(readHash(), { history: 'replace', scroll: false, focus: false, refresh: true });
    try { document.documentElement.classList.add('shanhe-ready'); } catch (e) {}
    dispatch('shanhe:ready', { view: state.view, version: VERSION });
  }

  window.ShanheApp = ShanheApp;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
