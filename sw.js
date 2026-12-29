/* sw.js — 网络优先策略：在线时始终获取最新内容并更新缓存；离线时回退到缓存。
   （v1 的"缓存优先"导致更新数据后仍显示旧内容，v2 已修正）

   山河食帖集成版（shanhe-travel-v7）：
   · 预缓存新增 浏览模块 browse.js / browse.css、集成层 integration.js / integration.css、
     高星组件 vendor/fuse.min.js（Fuse.js 7.2.0）、vendor/lucide.min.js（Lucide 1.96.0）、
     攻略数据 data/provinces.json / data/guide-extra.json、品牌资产 assets/*.svg。
   · 缓存名升级后，activate 会清掉旧的 tour-weather-v* 缓存，避免旧 index.html 与新脚本混用。
   · 清单里的文件仍逐个 cache.add 并各自 catch：任一可选文件缺失不会让整个 SW 安装失败。 */
var CACHE = "shanhe-travel-v7";

var ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./browse.css",
  "./integration.css",
  "./app.js",
  "./lib.js",
  "./browse.js",
  "./integration.js",
  "./echarts.min.js",
  "./vendor/fuse.min.js",
  "./vendor/lucide.min.js",
  "./china.json",
  "./data/cities.json",
  "./data/provinces.json",
  "./data/guide-extra.json",
  "./data/climate.json",
  "./data/rail_times.json",
  "./data/concerts.json",
  "./data/monthly_picks.json",
  "./manifest.webmanifest",
  "./assets/logo.svg",
  "./assets/logo-reverse.svg",
  "./assets/logo-mark.svg",
  "./assets/favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png"
];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // 逐个加入：某个可选文件缺失时不至于让整个 Service Worker 安装失败
      return Promise.all(ASSETS.map(function (url) {
        return cache.add(url).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var url = e.request.url;
  // 外部天气/POI API：不拦截（走网络）
  if (/api\.open-meteo|qweatherapi|restapi\.amap|geocoding-api/.test(url)) return;
  // 非同源的不处理
  try {
    if (new URL(url).origin !== self.location.origin) return;
  } catch (err) { return; }
  // 同源资源：网络优先，失败回退缓存
  e.respondWith(
    fetch(e.request).then(function (resp) {
      if (resp && resp.status === 200) {
        var copy = resp.clone();
        caches.open(CACHE).then(function (cache) { cache.put(e.request, copy); });
      }
      return resp;
    }).catch(function () {
      return caches.match(e.request);
    })
  );
});
