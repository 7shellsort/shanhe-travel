# 山河食帖

> 一册能查天气的山河攻略：逛 31 省、翻 337 城，读行程与吃法，再按天气挑一座城出发。

**在线访问（GitHub Pages）：** <https://7shellsort.github.io/shanhe-travel/>　·　**GitHub 仓库：** <https://github.com/7shellsort/shanhe-travel>

「山河食帖」是一个纯前端、零构建的中文旅行攻略网页。它站在开源项目 [tour-weather（旅游天气助手）](https://github.com/Yuxiang-Fan/tour-weather) 的底座上二次创作：保留「按天气选城」的完整规划器，并新增「逛攻略」的浏览体验——按标签切换目的地、模糊搜索、看亮点与必吃、读逐日行程、收藏心愿城、随机换一座城。

没有后端、没有账号、没有埋点；不需要安装 Python、Node.js 或任何第三方依赖。Windows 上双击 `start.bat`，浏览器会自动打开 `http://127.0.0.1:8328/`。

> 说明：本项目是基于 tour-weather 的衍生作品，并非 tour-weather 官方发行版。

## 两个入口

顶栏有两个 Tab，随时切换：

| Tab | 做什么 |
|---|---|
| **逛攻略** | 按标签切换全国攻略：点选「当季 / 美食 / 山水 / 人文 / 古镇…」即可换一批城市；省份浏览收在底部折叠入口；支持搜索、标签筛选、收藏、随机换城，详情内可看实时天气 |
| **按天气选城** | 沿用 tour-weather 的天气规划器：按出行日期与温度 / 降雨偏好给城市打分排序，看地图、排行、逐日天气、气温骤变提醒与每月推荐 |

原底座的「设置」按钮保留在顶栏，用来填写可选的天气 / 景点 API Key。

地址栏 hash 会跟随当前视图（`#browse` / `#planner`），刷新页面或使用浏览器前进 / 后退后仍停留在原视图。

## 快速开始

### Windows 一键启动

1. 取得本目录（解压或克隆），确认 `start.bat`、`serve.ps1`、`index.html` 在同一层。
2. 双击 `start.bat`。
3. 脚本会用 Windows 自带的 PowerShell 启动本地静态服务器，并自动用默认浏览器打开 `http://127.0.0.1:8328/`。
4. 想停止时，在命令行窗口按 `Ctrl+C`，或直接关闭该窗口。

`start.bat` 不需要管理员权限；服务只监听本机回环地址 `127.0.0.1`，不会暴露到局域网。窗口里会实时打印访问日志，方便确认资源是否加载成功。

### 分享到手机（同一 Wi‑Fi）

1. 双击 `手机扫码打开.bat`（等同于 `start.bat -Lan`）。
2. 电脑浏览器会自动打开「手机扫码」页，页面中间是二维码和局域网地址。
3. 手机连接与电脑相同的 Wi‑Fi，用相机或浏览器扫码即可。
4. 首次启动若弹出 Windows 防火墙，请勾选「专用网络」并允许；否则手机可能打不开。

`-Lan` 会监听局域网地址并打印 `手机访问 : http://<电脑局域网IP>:8328/`。手机必须和电脑在同一 Wi‑Fi；电脑关机、关闭黑色服务窗口、或切换网络后，这个地址会失效。如果电脑有多张网卡（例如同时装了 Tailscale），服务会优先选 `192.168.*` / `10.*` / `172.16–31.*` 的地址；选错了就用 `ipconfig` 找到正确的 IPv4，手动在手机浏览器输入 `http://<IP>:8328/`。

**不在同一 Wi‑Fi 的人要访问**：这个局域网地址无效，需要把整个 `shanhe-travel` 目录部署到 GitHub Pages、Cloudflare Pages、Netlify 等静态托管，得到公网链接后再分享。项目没有后端，所有文件都是静态资源，直接上传即可。

### 换端口

默认端口是 `8328`。端口被占用时脚本会直接报错并提示换端口（不会自动改端口）。覆盖方式：

```bat
:: 方式一：参数（start.bat 会把参数原样传给 serve.ps1）
start.bat -Port 9000

:: 方式二：环境变量 PORT
set PORT=9000
start.bat
```

```powershell
# 方式二（PowerShell）
$env:PORT = 9000
.\start.bat

# 方式三：直接运行 serve.ps1（参数优先于环境变量）
powershell -NoProfile -ExecutionPolicy Bypass -File .\serve.ps1 -Port 9000
```

### 只启动服务、不弹浏览器

```powershell
.\start.bat -NoBrowser
# 或
.\serve.ps1 -NoBrowser
```

### macOS / Linux / 使用其他静态服务器

站点没有任何构建步骤，任意静态服务器都可以托管：

```bash
cd shanhe-travel
python3 -m http.server 8328
# 或
npx serve -l 8328 .
```

然后打开 `http://127.0.0.1:8328/`。

> **不要直接双击 `index.html`。** 页面用 `fetch()` 读取 `data/*.json` 与本地脚本，`file://` 协议会被浏览器拦截，必须通过 HTTP 访问。也可以把整个目录部署到任意静态托管（如 GitHub Pages），部署前请阅读下方的数据来源与免责声明。

### 需要 API Key 吗？

不需要。不填任何 Key 也能完整浏览攻略；天气默认走免费、无需 Key 的 Open-Meteo，预报范围之外的日期用本地气候平均数据估算。

想解锁中文天气文案、生活指数、预警或实时景点 POI，可在右上角「设置」里填写自己的和风天气 API Host + Key、高德开放平台 Key。Key 只保存在本机浏览器的 `localStorage`，不会上传到本仓库或任何自有服务器。**请勿把自己的 Key 写进代码后公开部署。**

### `start.bat` 与 `serve.ps1` 做了什么

- `start.bat`：定位同目录的 `serve.ps1`，优先调用系统自带的 `powershell.exe`（找不到时退回 `pwsh.exe`），以 `-ExecutionPolicy Bypass` 仅对本次进程放行脚本；服务异常退出时会暂停窗口，方便查看报错。
- `serve.ps1`：零依赖静态服务器。优先用 .NET 的 `HttpListener`；当系统不支持或无法启动时自动退回 `TcpListener` 兼容模式，两种模式共用同一套路由、MIME 与安全校验。
  - MIME 覆盖 `html / css / js / json / svg / png / webmanifest`，以及字体、图片、图标、文本等常见类型。
  - 只允许 `GET` / `HEAD`；目录请求自动寻找 `index.html`；不存在的路径返回中文 404 页面。
  - 拒绝 `..` 目录穿越与隐藏文件（`.git` 等），所有路径都限定在本目录内。
  - 响应带 `Cache-Control: no-cache`，改完文件刷新即可看到最新内容。

## 覆盖范围

- **31 个省级行政区**（不含港澳台），按七大地理分区组织：华北 5、东北 3、华东 7、华中 3、华南 3、西南 5、西北 5。
- **337 个城市 / 目的地**：覆盖各省的地级市、自治州、地区与盟等（如延边、阿坝、西双版纳、喀什、呼伦贝尔等）。每座城市含所属省份、经纬度、简介、最佳季节、建议游玩天数、必吃美食、亮点景点、标签与旅游分。
- **30 座城市的深度攻略**：在基础城市数据之上，为 30 座代表性目的地补充了开篇一句钩子、逐日行程（共 88 段）、美食注记（120 条）与实用贴士（90 条）；其余城市在详情中由亮点景点自动生成简易行程。

## 功能

### 逛攻略

- **首页 Hero**：品牌「山河食帖」、当前日期与季节、数据统计（省级行政区、城市目的地、地理分区、旅行灵感数）、搜索框与「换一座城」。
- **搜索**：输入城市名、省份、标签、美食、亮点或玩法等关键词即时筛选；使用 Fuse.js 对名称、省份、标签、美食、亮点、简介、最佳季节做加权模糊匹配，脚本缺失时自动降级为简单的包含匹配。
- **分类筛选**：全部 / 当季 / 美食 / 山水 / 人文 / 古镇 / 海岛 / 冰雪 / 避寒 / 亲子 / 自驾 / 慢游 / 摄影 / 徒步 / 高原 / 收藏，按城市标签与季节映射。
- **按标签切换首页**：首屏默认展示全部目的地；标签条提供当季 / 美食 / 山水 / 人文 / 古镇 / 海岛 / 冰雪 / 避寒 / 亲子 / 自驾 / 慢游 / 摄影 / 徒步 / 高原 / 收藏等切换，点一下即可换一批城市。
- **省份浏览降为辅助入口**：31 个省级行政区按七大分区收在首页底部的「按省份找城市」折叠面板里；展开后可按省份进入省内城市页。
- **城市卡片**：名称、省份、简介、最多 3 个标签、建议天数、旅游分、当季标记与收藏心形。
- **城市详情**：抽屉式详情，含亮点打卡、必吃风味（30 城为编辑食帖笔记，其余为当地风味清单）、逐日行程、实用贴士与实时天气。行程优先使用深度攻略，缺失时把亮点自动分配到建议游玩天数；天气展示当前温度、体感、湿度、风速与未来 4 天高低温，失败时显示「暂无实时天气」并可重试。
- **收藏**：点击心形收藏，写入本机 `localStorage`（key：`shanheFavoritesV1`），刷新不丢；可按「收藏」分类查看。
- **随机换城**：一键随机打开一座城市，解决「不知道去哪」。
- **复制行程**：在详情中把行程复制到剪贴板。
- **分页加载**：城市网格首屏显示 18 张卡片，可「展开更多目的地」；首页另提供热门搜索词（海岛、冰雪、古镇、火锅、亲子）。

### 按天气选城（继承自 tour-weather 底座）

- **目的地与日期**：可多选城市（不限数量，支持全选 / 清空），设置出发与返回日期；支持「固定日期」与「未来 15 天内灵活安排」两种模式，可勾选「只看建议游玩天数合适的城市」。
- **天气偏好**：期望最高温、期望最低温、期望最多下雨天数、天气偏好（不限 / 偏好晴多云 / 只要不下雨）。
  ```
  天气分 =（最高温达标率 + 最低温达标率 + 下雨达标分）/ 3
    最高温达标：当天最高温 ≤ 期望最高温
    最低温达标：当天最低温 ≥ 期望最低温
    下雨达标：实际下雨天数 ≤ 期望最多下雨天数，超 1 天扣 20
  总分 = 天气分 + 旅游含量 × 0.1 + 出行契合 × 0.1
  ```
  雨天判定：天气文案含「雨 / 雷 / 雪 / 雹」，或降水概率 ≥ 50%。
- **出发地与交通**：浙江德清 / 上海 / 自定义出发地；高铁或飞机；高铁时长来自 12306 车次快照（无直达时给出中转方案）。
- **省份模式**：选定省份后自动纳入该省全部候选城市，配 ECharts 省份示意地图，排行可「只看本省」。
- **结果视图**：匹配地图、城市匹配排行（综合分 / 旅游分）、按下雨天数与高铁时长硬筛、关键词筛选。
- **城市详情**：逐日天气、温度曲线、气温骤变提醒（日均温 24 小时变化 ≥5℃ 提示、≥8℃ 强烈提示；昼夜温差 ≥12℃ 也提示）、当地景点与美食。
- **每月推荐**：按出发月份给出 6 个当季城市，一键加入分析。
- **其他**：去过 / 没去过标记；结果与详情用 ECharts 绘制地图和温度曲线。

> 原 tour-weather 电脑版 `app.py` 的「演唱会提醒」需要 8327 端口的本地后端配合；本静态版不包含该脚本，因此不启用该功能。

### 通用

- **响应式**：手机、平板、桌面自适应；窄屏下城市详情变为底部弹层（样式层面的适配，实机观感见下方「开发与自检」说明）。
- **PWA**：已注册 Service Worker（网络优先，缓存名 `shanhe-travel-v7`）。首次完整加载后，静态页面、脚本与数据可离线打开，在线时自动获取最新资源；需要联网的实时天气与规划器天气接口除外。手机浏览器可「添加到主屏幕」。

## 技术栈与开源来源

本项目是「开源底座 + 高星组件」的拼装，全部资源本地化，不依赖外网 CDN：

| 项目 | 角色 | 版本 | 许可证 | GitHub Stars（截至 2026-12-28） |
|---|---|---|---|---|
| [Yuxiang-Fan/tour-weather](https://github.com/Yuxiang-Fan/tour-weather) | 底座：337 城数据、天气规划器、ECharts 地图与评分逻辑 | main @ `83e90f3` | MIT | 0（底座，非高星组件） |
| [krisk/Fuse](https://github.com/krisk/Fuse)（Fuse.js） | 模糊搜索 | 7.2.0 | Apache-2.0 | 约 2.06 万 |
| [lucide-icons/lucide](https://github.com/lucide-icons/lucide) | 图标（`lucide.createIcons()`） | 1.96.0 | ISC（部分图标含 Feather MIT 衍生条款） | 约 2.68 万 |
| [apache/echarts](https://github.com/apache/echarts) | 图表与地图可视化（底座已内置） | 5.5.0 | Apache-2.0 | 约 6.81 万 |
| [davidshimjs/qrcodejs](https://github.com/davidshimjs/qrcodejs) | 手机扫码页二维码 | 1.0.0 | MIT | 约 1.43 万 |

- 前端为原生 HTML / CSS / JavaScript，无打包、无框架；Fuse.js、Lucide 下载到 `vendor/`，ECharts 随底座放在根目录。
- 第三方许可证全文见 `vendor/LICENSE-fuse.txt`、`vendor/LICENSE-lucide.txt`、`echarts.min.js` 头部与根目录 `LICENSE`；更详细的来源记录见 `THIRD_PARTY.md`。
- 「逛攻略」模块（`browse.js` / `browse.css`）、集成层（`integration.js` / `integration.css`）、`data/provinces.json`、`data/guide-extra.json`、`assets/` 品牌资产与启动器为本项目新增；底座代码与数据的版权归原作者所有。
- Stars 数为查询当日 GitHub 公开数据，会随时间变化，仅用于说明组件热度。

## 数据来源

| 数据 | 位置 | 来源与说明 |
|---|---|---|
| 城市基础库（337 城） | `data/cities.json` | 继承自 tour-weather：行政区划与公开地理资料整理；景点经高德 POI 与人工筛选，美食 / 最佳季节 / 建议天数为人工整理 |
| 省份元数据（31 省） | `data/provinces.json` | 本项目整理：名称、简称、大区、主题色、简介、最佳季节 |
| 深度攻略（30 城） | `data/guide-extra.json` | 本项目整理：逐日行程、美食注记、贴士 |
| 浏览页实时天气 | 运行时请求 | Open-Meteo 免费接口（无需 Key）；网络不可用时详情内提示暂无 |
| 规划器天气 | 运行时请求 | 和风天气（需自填 Key）或 Open-Meteo；远期用 `data/climate.json`（NASA POWER 气候平均）估算 |
| 高铁时长 | `data/rail_times.json` | 12306 车次查询快照（继承自 tour-weather） |
| 每月推荐 | `data/monthly_picks.json` | 继承自 tour-weather：季节气候 + 公开旅行榜单人工整理 |
| 景点 POI（可选） | 运行时请求 | 高德开放平台 Web 服务 API（需自填 Key） |
| 中国地图轮廓 | `china.json` | 继承自 tour-weather，仅作示意 |

> 攻略、行程、美食与贴士为静态人工整理，不写易变票价与开放时间；出行前请以官方发布为准。

## 目录结构

```
shanhe-travel/
├── start.bat                  Windows 一键启动（双击，仅本机）
├── 手机扫码打开.bat           同一 Wi‑Fi 手机扫码启动（start.bat -Lan）
├── serve.ps1                  零依赖 PowerShell 静态服务器（默认 8328，支持 -Lan）
├── share.html                 手机扫码分享页（二维码 + 局域网地址 + 复制按钮）
├── index.html                 页面入口（顶栏 + 两个视图）
├── browse.js / browse.css     「逛攻略」模块（本项目新增）
├── integration.js / integration.css   Tab 切换与主题覆盖（本项目新增）
├── app.js / lib.js / style.css        底座「按天气选城」逻辑与样式（继承自 tour-weather）
├── echarts.min.js             ECharts 5.5.0（本地）
├── china.json                 中国地图轮廓（示意）
├── vendor/                    Fuse.js、Lucide、qrcodejs 及许可证文本
├── assets/                    品牌 SVG：logo.svg / logo-reverse.svg / logo-mark.svg / favicon.svg / hero-pattern.svg（附 README 与字体许可）
├── data/
│   ├── cities.json            337 城基础库
│   ├── provinces.json         31 省元数据（新增）
│   ├── guide-extra.json       30 城深度攻略（新增）
│   ├── climate.json           NASA POWER 气候平均（远期估算用）
│   ├── rail_times.json        高铁时长快照
│   ├── monthly_picks.json     每月推荐
│   └── concerts.json          底座遗留的演唱会快照（本静态版未启用）
├── icons/                     PWA 图标
├── manifest.webmanifest / sw.js   PWA 清单与 Service Worker（网络优先）
├── tests/                     数据校验 + 浏览器验收脚本与报告（validate-data.mjs / ui-test.mjs 及对应报告）
├── docs/                      底座原有截图（旅游天气助手，供对照参考）
├── THIRD_PARTY.md             第三方组件来源与许可证
├── LICENSE                    MIT
└── README.md
```

## 已知限制

- **纯静态、无后端**：没有账号与云同步。收藏、去过 / 没去过、API Key 都只存在本机浏览器的 `localStorage`；换设备、换浏览器、清缓存或使用无痕模式会丢失。
- **天气依赖外网**：实时天气需要联网访问 Open-Meteo（以及可选的第三方 API），可能因网络、限流或接口变更失败；失败时显示「暂无」或自动降级，不影响攻略浏览。远期天气是气候平均估算，不是预报。
- **攻略是静态内容**：景点开放时间、预约要求、票价、交通与营业状态随时可能变化，出行前请以景区和官方渠道为准。深度行程只覆盖 30 城，其余城市为亮点自动生成的基础版本。
- **高铁时长是快照**：不是实时车次查询，铁路调图后可能偏差。
- **评分是启发式**：权重按经验设定，适合快速缩小候选范围，不是行业标准，也不构成气象预报或出行建议。
- **数量口径**：337 城 / 31 个省级行政区（不含港澳台），以当前内置数据为准。
- **演唱会提醒未启用**：原底座需要 8327 端口的本地后端，本项目未包含该脚本。
- **地图仅作示意**：不作为测绘或行政边界依据。
- **本地服务器定位**：`serve.ps1` 只监听 `127.0.0.1`，不提供 HTTPS、访问控制、压缩或缓存优化，仅供本地预览，不适合直接当作公网服务器。
- **浏览器兼容**：建议使用较新版本的 Chrome / Edge / Firefox / Safari；过旧浏览器可能不支持部分 CSS 或 JavaScript 语法。

## 开发与自检（可选）

需要 Node.js（仅开发自检用，运行网页本身不需要）：

```bash
node tests/validate-data.mjs   # 校验 337 城 / 31 省 / 30 城攻略数据一致性，报告写入 tests/data-report.md
node tests/ui-test.mjs         # 浏览器验收：优先 Chrome headless，沙箱里自动降级 jsdom，报告写入 tests/ui-report.md
```

当前数据校验结果：**61 项全部通过**（337 城、31 个省级行政区、30 城深度攻略及跨文件一致性）。集成后的页面也在 jsdom 中加载真实脚本做过 DOM 级冒烟检查（双 Tab 切换、搜索、抽屉、收藏、规划器表单等 164 项通过，0 个未捕获 JS 错误）。

`tests/ui-test.mjs` 的 jsdom 路径结果为 **19 项 PASS / 0 FAIL / 5 项 BLOCKED**（详见 `tests/ui-report.md`）。BLOCKED 项不是产品失败，而是本次沙箱无法启动 Chrome / Edge，未能完成 375px 实机横向溢出、抽屉压顶栏命中层级、移动端底部弹层、规划器暖纸观感与截图级验收。在可启动 Chrome 的机器上运行 `node tests/ui-test.mjs --engine=chrome` 可补齐这 5 项与 `tests/ui-artifacts` 截图。首次启动后也建议人工过一遍这些点。

只检查本地服务是否正常：

```bash
curl -I http://127.0.0.1:8328/
```

## 许可证

- 本项目代码以 **MIT License** 发布，版权声明见 [`LICENSE`](LICENSE)；底座的原始版权归 tour-weather 作者所有。
- 第三方组件：Fuse.js（Apache-2.0）、Lucide（ISC，部分图标含 Feather MIT 衍生条款）、ECharts（Apache-2.0）；许可证文本保留在 `vendor/` 与 `echarts.min.js` 头部。品牌 SVG 中的字标取自 Noto Serif SC / Noto Sans SC 并已转曲，字体适用 SIL OFL 1.1，许可全文见 `assets/OFL-NotoFonts.txt`。
- 数据与内容（城市、攻略、榜单等）来自公开资料与人工整理，仅供个人学习与旅行参考；引用、转载或商用前请自行核实版权与各数据提供方的使用条款。和风天气、高德开放平台、Open-Meteo 等免费额度通常限非商业用途，商用请先取得相应授权。

## 免责声明

「山河食帖」是个人 / 学习性质的旅行信息整理工具，不提供任何形式的旅行服务。天气、评分、排行、行程、美食与贴士均为程序计算或人工整理的结果，可能存在错误、遗漏或过时，**不构成气象预报、医疗、安全或出行建议**。请以官方气象部门、景区、交通与文旅部门发布的信息为准，理性安排行程。因使用本工具产生的任何直接或间接损失，作者与贡献者不承担责任。

## 致谢

感谢 [Yuxiang-Fan/tour-weather](https://github.com/Yuxiang-Fan/tour-weather) 提供的开源底座，以及 [Fuse.js](https://github.com/krisk/Fuse)、[Lucide](https://github.com/lucide-icons/lucide)、[Apache ECharts](https://github.com/apache/echarts) 等开源项目。
