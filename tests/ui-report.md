# 山河食帖 · UI 端到端验收报告（tests/ui-test.mjs）

- 生成时间（UTC）：2026-12-28T14:50:49.192Z；耗时 7.8s
- 运行引擎：**jsdom unknown（DOM 级仿真 · 降级模式）**
- 被测目录：`shanhe-travel/`（只读，未修改产品代码）；静态服务：`http://127.0.0.1:51451/`
- 结论：⚠ **部分通过**（DOM 级功能 19 项 PASS；5 项真实浏览器渲染/布局检查 BLOCKED，未验证）

> ⚠️ **本次没有跑在真实浏览器里。** 真实 Chrome headless 在本机运行环境无法启动（见下节诊断），脚本自动降级为 jsdom 31 的 DOM 级仿真：页面脚本、资源、事件、localStorage 都是真的，但 **没有排版/绘制引擎，也没有截图**。
> 因此：功能类检查标 PASS 表示「真实页面脚本在 jsdom 中执行通过」；所有依赖布局/渲染的检查（D1–D6，含 **375px 横向溢出、抽屉层级、底部弹层、规划器观感**）一律标 **BLOCKED（未验证）**，不冒充通过。在可正常启动 Chrome 的机器上执行 `node tests/ui-test.mjs --engine=chrome` 即可得到真实渲染结论与截图。

## 1. 结果总览

| 指标 | 数量 |
| --- | --- |
| 验收检查 PASS | 19 |
| 验收检查 FAIL | 0 |
| 验收检查 BLOCKED（未验证） | 5 |
| 附加检查（soft，不计入验收） | 1 PASS / 0 FAIL / 1 BLOCKED |

- 截图：无（未启动真实渲染引擎）。DOM 证据见第 8 节逐项证据。

## 2. 真实浏览器启动诊断

未尝试启动真实浏览器（`--engine=jsdom` 强制指定）。

## 3. 运行环境

| 项 | 值 |
| --- | --- |
| Node | v24.22.3（win32/x64）；内置 WebSocket=function，fetch=function |
| 引擎 | jsdom unknown（tests/node_modules） |
| 页面 | `shanhe-travel/index.html`（title「山河食帖 · 全国游玩攻略与天气选城」） |
| 天气数据 | Open-Meteo 契约桩（固定 12.3°C 晴 + 4 日预报，保证可重复）；真实网络另做 Node 直连探测 |
| 视口 | jsdom 无视口/排版（D 组全部 BLOCKED） |

## 4. 真实 Open-Meteo 探测（Node 直连，信息项）

- ✅ HTTP 200，1065ms，杭州：杭州 当前 2.3°C（体感 -0.5°C，weather_code 0），未来 4 天最高/最低 15.4/-1.5°C。
- 说明：页面内天气渲染默认用契约桩（12.3°C/晴/4 日预报）验证 UI 契约；jsdom 降级模式下无法验证真实浏览器对 Open-Meteo 的 CORS/请求头行为。

## 5. 验收项结果（任务书逐条）

| # | 验收项 | 结果 | 对应检查 |
| --- | --- | --- | --- |
| 1 | 首页无 JS 错误 | ✅ PASS | A1 / A2 / E1 |
| 2 | 顶栏品牌字标与双 Tab 可切换 | ✅ PASS | A4 / A3 / C1 / C3 |
| 3 | 31 张省卡（7 大分区） | ✅ PASS | B1 / B2 |
| 4 | 城市网格 / 搜索 / 分类筛选 | ✅ PASS | B3 / B4 / B5 |
| 5 | 点击省份进入省内城市 | ✅ PASS | B6 |
| 6 | 点击城市打开详情 | ✅ PASS | B7 |
| 7 | 详情含亮点 / 美食 / 行程 / 天气区 | ✅ PASS | B7 |
| 8 | 收藏后刷新仍在 | ✅ PASS | B8 |
| 9 | 随机换城可用 | ✅ PASS | B9 |
| 10 | 切到按天气选城仍能看到原查询表单与「开始分析」按钮 | ✅ PASS | C1 / C2 |
| 11 | 设置弹窗可打开 | ✅ PASS | C4 |
| 12 | 375px 移动视口无横向溢出 | ⛔ BLOCKED（未验证） | D3 / D4 / D5 |

## 6. 集成复核关注点

| 关注点 | 结果 | 依据 |
| --- | --- | --- |
| 抽屉在吸顶顶栏之上的层级 | ⛔ BLOCKED（未验证） | 静态 CSS：header.app-header z-index=80（sticky），.sh-drawer-root z-index=1200（fixed），.sh-app isolation=false。真实命中测试见 D2。 |
| 移动端两行顶栏高度与横向溢出 | ⛔ BLOCKED（未验证） | 静态 CSS：@media(max-width:760px) flex-wrap:wrap + tabs 通栏；@media(max-width:640px) 抽屉底部弹层 max-height:92dvh。真实测量见 D3/D4。 |
| 规划器暖纸主题观感 | ⛔ BLOCKED（未验证） | 仅能通过真实渲染截图人工确认（jsdom 不渲染颜色/字体/阴影）。 |
| 真实 Open-Meteo 响应 | ✅ PASS | Node 直连 HTTP 200，1065ms，杭州 当前 2.3°C（体感 -0.5°C，weather_code 0），未来 4 天最高/最低 15.4/-1.5°C；页面内渲染见 B7（契约桩）。 |

## 7. 全部检查明细

| ID | 检查项 | 结果 | 证据摘要 |
| --- | --- | --- | --- |
| A1 | 首页与静态资源加载（HTTP 200、全局依赖就位） | ✅ PASS | title=「山河食帖 · 全国游玩攻略与天气选城」；16 个关键资源 GET 均 200 且非空；全局 BrowseApp/ShanheApp=object、Fuse=function、lucide.createIcons=function、echarts=object；样式表 style.css → browse.css → integration.css |
| A2 | 首屏加载无 JS 错误 / console.error | ✅ PASS | 加载完成时：window error/unhandledrejection=0，console.error=0，console.warn=0，jsdomError=0 |
| A3 | 初始视图为「逛攻略」：双容器/双 Tab/地址栏同步 | ✅ PASS | getView=browse；hash=#browse；#browseView display=block/aria-hidden=false；#plannerView hidden=true/display=none/aria-hidden=true；tabBrowse aria-selected=true/tabindex=0；tabPlanner aria-selected=false/tabindex=-1 |
| A4 | 顶栏：品牌字标 + 双 Tab + 设置 + 模式徽标 | ✅ PASS | #appHeader <header> position=sticky top=0px z-index=80；品牌 <img src="assets/logo-reverse.svg" alt="山河食帖">；Tab=[逛攻略(role=tab,svg) \| 按天气选城(role=tab,svg)]；设置按钮「⚙ 设置」；#modeBadge「预览模式」 |
| A5 | 高星组件生效：Lucide 图标替换 / Fuse 可用 | ✅ PASS | #browseView 内 <i data-lucide> 残留 0 个，已替换为 <svg class="sh-ico"> 108 个；window.Fuse=function；BrowseApp 就绪=true |
| B1 | 数据规模：31 省 / 337 城 / 7 大分区 | ✅ PASS | #shStats：31 省级行政区 · 337 城市目的地 · 7 大地理分区 · 14 种旅行灵感；getState: cityCount=337, provinceCount=31 |
| B2 | 31 张省卡 · 7 大分区（5/3/7/3/3/5/5）· 合计 337 城 | ✅ PASS | 31 张 .sh-prov-card，7 个 .sh-region：华北 5 / 东北 3 / 华东 7 / 华中 3 / 华南 3 / 西南 5 / 西北 5；各省副标题「分区 · N 城」全部与数据一致，合计 337 城；标题栏「31 个省级行政区」 |
| B3 | 城市网格首屏 18 卡（字段完整）+ 展开更多 + 品牌回首页 | ✅ PASS | 首屏 18 张 .sh-city-card（字段：名称/简介/tags/建议天数/旅游分/收藏心形 全部完整）；首卡「北京」旅游分 98；区计数「共 337 城 · 已显示 18」；「展开更多」→ 42 张（18+24）；点击品牌字标 → goHome 回到 18 张（limit 重置） |
| B4 | 分类筛选：16 主题、计数一致、美食 56 城全展开、海岛/收藏空态、回到全部 | ✅ PASS | 16 个 .sh-chip 全部渲染：全部 337 / 当季 70 / 美食 56 / 山水 116 / 人文 99 / 古镇 17 / 海岛 32 / 冰雪 28 / 避寒 42 / 亲子 28 / 自驾 61 / 慢游 33 / 摄影 75 / 徒步 31 / 高原 31 / 收藏 0；美食→「食帖精选 · 美食之城」显示 18/56，展开后 56 张且去重 56；海岛→「海岛与海滨」共 32 城 · 已显示 18，前 18 含三亚且不含北京/西安；收藏空态「还没有收藏的城市」；回到全部→31 省卡 + 18… |
| B5 | 搜索：精确（杭州）/ Fuse 模糊（火锅）/ 分类词口径（海岛）/ 无结果 / 清空 | ✅ PASS | 杭州→「搜索「杭州」」共 1 城 · 已显示 1，首卡「杭州」；火锅→共 36 城 · 已显示 18，前 18 含 成都/重庆（Fuse 命中）；海岛→共 32 城 · 已显示 18（与分类计数 32 一致）；zzzzzz→「没有找到与「zzzzzz」相关的城市」；点击清除→input 为空、回到 31 省卡+18 城市卡 |
| B6 | 点击省份卡片进入省内城市（浙江省 11 城）并可返回 | ✅ PASS | 点击「浙江省」→ .sh-prov-view 标题「浙江省」，pills=[最佳时节：3-5月、9-11月 \| 收录 11 个目的地]，城市卡 11 张（杭州、绍兴、丽水、台州、嘉兴、温州、湖州、舟山、衢州、金华、宁波）全部带「浙 · 浙江」；首页 31 省卡隐藏；点「返回全部省份」→ 恢复 31 省卡 |
| B7 | 点击城市打开详情抽屉：亮点/必吃/逐日行程/贴士/天气区 | ✅ PASS | 点击杭州卡→抽屉 is-open，title=「杭州」，role=dialog aria-modal=true，面包屑「浙江 · 华东」；区块：亮点打卡5 处推荐 / 必吃风味食帖编辑笔记 / 逐日行程精选 3 日路线 / 实用贴士编辑贴士；亮点 5（含西湖）、美食笔记 4 条（西湖醋鱼、龙井虾仁、东坡肉、片儿川）、行程 3 天（4项/3项/3项）、贴士 3 条；天气区 .sh-wx-ok：12°C 晴 · 体感 11°C（Open-Meteo 契约桩 12.3°C/晴），4 日预报：今天13° / 3°晴 \| … |
| B8 | 收藏杭州 → localStorage → 刷新（新文档）后仍在，收藏视图可见 | ✅ PASS | 点击抽屉「收藏」→ localStorage shanheFavoritesV1=["hangzhou"]；按钮 aria-pressed=true、文案「已收藏」、卡片心形同步 .is-on；toast「已收藏「杭州」，收进你的食帖」。新建 JSDOM 文档并预置同一 localStorage 快照（等价刷新）后：getState().favorites=["hangzhou"]，收藏 chip 计数=1，localStorage=["hangzhou"]；点收藏分类→「我的收藏」共 1 城 · 已显示 1，卡… |
| B9 | 随机换城：两次结果不同；关闭按钮 / 遮罩点击 / Esc 均可关闭 | ✅ PASS | 点击「换一座城」→ 抽屉打开「宿迁」(p321300)；关闭按钮 → 抽屉 hidden、sh-modal-open 移除、detailCityId=null；再次随机 →「徐州」(p320300)，与上次不同；点击遮罩 → 关闭；第三次 →「忻州」，Esc → 关闭 |
| B10 | 附加：复制行程（剪贴板/降级 toast）（附加） | ✅ PASS | 点击「复制行程」→ toast「已复制「杭州」行程，去粘贴到备忘录吧」；剪贴板 mock 收到 845 字符，含【山河食帖】杭州 / ◆ 亮点打卡 / ◆ 逐日行程 / ◆ 实用贴士 |
| C1 | 点击「按天气选城」Tab：切到原规划器，双 Tab/容器/地址栏同步 | ✅ PASS | 点击 #tabPlanner → getView=planner，hash=#planner；#plannerView hidden=false/display=block/aria-hidden=false；#browseView hidden=true/display=none；tabPlanner aria-selected=true/tabindex=0，tabBrowse=false/-1 |
| C2 | 规划器原有查询表单与「开始分析」按钮仍在且可用 | ✅ PASS | #plannerView 内 16 个原有控件全部存在且未被隐藏：citySearch, startDate, endDate, dateMode, tripDays, daysFitOnly, provinceSel, tmax, tmin, rainDays, pref, originSel, modeSel, btnAnalyze, btnAll, queryHint；「🔍 开始分析」为可用 BUTTON（display=block, disabled=false, cursor=pointer）；#ci… |
| C3 | Tab 键盘左右键 + 切到规划器再切回保留省市钻取状态 | ✅ PASS | 在 tabPlanner 上按 ArrowLeft → 切回 browse，焦点落在 #tabBrowse，hash=#browse，aria-selected 同步；打开浙江省→切 planner→切回 browse：BrowseApp.state.view=province, provinceKey=浙江省，.sh-prov-view 标题「浙江省」保留；再点返回全部省份→首页 31 省卡 |
| C4 | 设置弹窗：从规划器与逛攻略均可打开，含数据源字段，可关闭 | ✅ PASS | 规划器视图点 #btnSettings → 弹窗 display=flex，标题「⚙ 数据源设置」，字段 qwHost(text)/qwKey(password)/amapKey(password)，按钮「保存」「关闭」，弹窗尺寸 jsdom 不可测（getBoundingClientRect=0×0；视口名义值 1024×768 不参与排版）；点「关闭」→ hidden + display=none。切回逛攻略再点设置 → 同样打开（jsdom 不可测尺寸），关闭后 hidden=true/display=no… |
| D1 | 桌面 1440×900：无横向溢出，顶栏单行、吸顶 z-index=80 | ⛔ BLOCKED（未验证） | 未验证（jsdom 无排版引擎）。静态佐证：index.html viewport meta=true；browse.css 含 640px 断点=true；integration.css 含 760px 断点=true；顶栏 position/z-index 规则在 integration.css。 |
| D2 | 抽屉层级：桌面打开杭州详情，抽屉/遮罩覆盖吸顶顶栏且可点击 | ⛔ BLOCKED（未验证） | 未验证（jsdom 无命中测试/层叠渲染）。静态佐证：integration.css header.app-header z-index=80（position:sticky）；browse.css .sh-drawer-root position:fixed; inset:0; z-index=1200；.sh-app 规则中 isolation=false（t1 已移除 isolation，二者应同处根层叠上下文）。 |
| D3 | 移动 375×812：首页无横向溢出，顶栏两行（品牌+设置 / 双 Tab 通栏） | ⛔ BLOCKED（未验证） | 未验证（jsdom 不计算布局，scrollWidth/getBoundingClientRect 均为 0）。静态佐证：integration.css @media(max-width:760px) 顶栏 flex-wrap:wrap + .app-tabs{order:3;flex:1 0 100%}；browse.css @media(max-width:640px) 省卡两列、城市卡单列；@media(max-width:380px) 进一步压缩。 |
| D4 | 移动 375：城市详情为底部弹层（≤92dvh、贴底、无横向溢出、盖住顶栏） | ⛔ BLOCKED（未验证） | 未验证（jsdom 无布局）。静态佐证：browse.css @media(max-width:640px) .sh-drawer-root{align-items:flex-end}、.sh-drawer{width:100%;height:auto;max-height:92dvh;border-radius:22px 22px 0 0}；真实高度/横向溢出未测。 |
| D5 | 移动 375：规划器表单/开始分析按钮可见且无溢出；设置弹窗在视口内 | ⛔ BLOCKED（未验证） | 未验证（jsdom 无布局）。静态佐证：integration.css @media(max-width:760px) main#plannerView{padding:0 10px 6px}；规划器表单在窄屏下的实际换行与按钮宽度未测。 |
| D6 | 附加：320×568 最小移动视口无横向溢出、顶栏不越界（附加） | ⛔ BLOCKED（未验证） | 未验证（jsdom 无布局）。静态佐证：integration.css 有 @media(max-width:380px) 规则=true。 |
| E1 | 全流程累计：无未捕获 JS 错误 / console.error / 失败请求 | ✅ PASS | 全流程结束：未捕获 JS 错误 0，console.error 0，console.warn 0，jsdomError 0，页面 fetch 请求 17 个全部 200；本地静态服务共响应 48 次请求，非 200 共 0 次（17 个不同路径） |

## 8. 逐项证据（DOM / 测量 / 静态佐证）

### A1 · ✅ PASS — 首页与静态资源加载（HTTP 200、全局依赖就位）

```text
title=「山河食帖 · 全国游玩攻略与天气选城」；16 个关键资源 GET 均 200 且非空；全局 BrowseApp/ShanheApp=object、Fuse=function、lucide.createIcons=function、echarts=object；样式表 style.css → browse.css → integration.css
```

### A2 · ✅ PASS — 首屏加载无 JS 错误 / console.error

```text
加载完成时：window error/unhandledrejection=0，console.error=0，console.warn=0，jsdomError=0
```

### A3 · ✅ PASS — 初始视图为「逛攻略」：双容器/双 Tab/地址栏同步

```text
getView=browse；hash=#browse；#browseView display=block/aria-hidden=false；#plannerView hidden=true/display=none/aria-hidden=true；tabBrowse aria-selected=true/tabindex=0；tabPlanner aria-selected=false/tabindex=-1
```

### A4 · ✅ PASS — 顶栏：品牌字标 + 双 Tab + 设置 + 模式徽标

```text
#appHeader <header> position=sticky top=0px z-index=80；品牌 <img src="assets/logo-reverse.svg" alt="山河食帖">；Tab=[逛攻略(role=tab,svg) | 按天气选城(role=tab,svg)]；设置按钮「⚙ 设置」；#modeBadge「预览模式」
```

### A5 · ✅ PASS — 高星组件生效：Lucide 图标替换 / Fuse 可用

```text
#browseView 内 <i data-lucide> 残留 0 个，已替换为 <svg class="sh-ico"> 108 个；window.Fuse=function；BrowseApp 就绪=true
```

### B1 · ✅ PASS — 数据规模：31 省 / 337 城 / 7 大分区

```text
#shStats：31 省级行政区 · 337 城市目的地 · 7 大地理分区 · 14 种旅行灵感；getState: cityCount=337, provinceCount=31
```

### B2 · ✅ PASS — 31 张省卡 · 7 大分区（5/3/7/3/3/5/5）· 合计 337 城

```text
31 张 .sh-prov-card，7 个 .sh-region：华北 5 / 东北 3 / 华东 7 / 华中 3 / 华南 3 / 西南 5 / 西北 5；各省副标题「分区 · N 城」全部与数据一致，合计 337 城；标题栏「31 个省级行政区」
```

### B3 · ✅ PASS — 城市网格首屏 18 卡（字段完整）+ 展开更多 + 品牌回首页

```text
首屏 18 张 .sh-city-card（字段：名称/简介/tags/建议天数/旅游分/收藏心形 全部完整）；首卡「北京」旅游分 98；区计数「共 337 城 · 已显示 18」；「展开更多」→ 42 张（18+24）；点击品牌字标 → goHome 回到 18 张（limit 重置）
```

### B4 · ✅ PASS — 分类筛选：16 主题、计数一致、美食 56 城全展开、海岛/收藏空态、回到全部

```text
16 个 .sh-chip 全部渲染：全部 337 / 当季 70 / 美食 56 / 山水 116 / 人文 99 / 古镇 17 / 海岛 32 / 冰雪 28 / 避寒 42 / 亲子 28 / 自驾 61 / 慢游 33 / 摄影 75 / 徒步 31 / 高原 31 / 收藏 0；美食→「食帖精选 · 美食之城」显示 18/56，展开后 56 张且去重 56；海岛→「海岛与海滨」共 32 城 · 已显示 18，前 18 含三亚且不含北京/西安；收藏空态「还没有收藏的城市」；回到全部→31 省卡 + 18 城市卡
```

### B5 · ✅ PASS — 搜索：精确（杭州）/ Fuse 模糊（火锅）/ 分类词口径（海岛）/ 无结果 / 清空

```text
杭州→「搜索「杭州」」共 1 城 · 已显示 1，首卡「杭州」；火锅→共 36 城 · 已显示 18，前 18 含 成都/重庆（Fuse 命中）；海岛→共 32 城 · 已显示 18（与分类计数 32 一致）；zzzzzz→「没有找到与「zzzzzz」相关的城市」；点击清除→input 为空、回到 31 省卡+18 城市卡
```

### B6 · ✅ PASS — 点击省份卡片进入省内城市（浙江省 11 城）并可返回

```text
点击「浙江省」→ .sh-prov-view 标题「浙江省」，pills=[最佳时节：3-5月、9-11月 | 收录 11 个目的地]，城市卡 11 张（杭州、绍兴、丽水、台州、嘉兴、温州、湖州、舟山、衢州、金华、宁波）全部带「浙 · 浙江」；首页 31 省卡隐藏；点「返回全部省份」→ 恢复 31 省卡
```

### B7 · ✅ PASS — 点击城市打开详情抽屉：亮点/必吃/逐日行程/贴士/天气区

```text
点击杭州卡→抽屉 is-open，title=「杭州」，role=dialog aria-modal=true，面包屑「浙江 · 华东」；区块：亮点打卡5 处推荐 / 必吃风味食帖编辑笔记 / 逐日行程精选 3 日路线 / 实用贴士编辑贴士；亮点 5（含西湖）、美食笔记 4 条（西湖醋鱼、龙井虾仁、东坡肉、片儿川）、行程 3 天（4项/3项/3项）、贴士 3 条；天气区 .sh-wx-ok：12°C 晴 · 体感 11°C（Open-Meteo 契约桩 12.3°C/晴），4 日预报：今天13° / 3°晴 | 明天14° / 4°大致晴朗 | 周三12° / 3°多云 | 周四10° / 1°小雨；来源「实时天气 · Open-Meteo · 22:50 获取」；焦点在 #shDrawer，html.sh-modal-open=true
```

### B8 · ✅ PASS — 收藏杭州 → localStorage → 刷新（新文档）后仍在，收藏视图可见

```text
点击抽屉「收藏」→ localStorage shanheFavoritesV1=["hangzhou"]；按钮 aria-pressed=true、文案「已收藏」、卡片心形同步 .is-on；toast「已收藏「杭州」，收进你的食帖」。新建 JSDOM 文档并预置同一 localStorage 快照（等价刷新）后：getState().favorites=["hangzhou"]，收藏 chip 计数=1，localStorage=["hangzhou"]；点收藏分类→「我的收藏」共 1 城 · 已显示 1，卡片 杭州 .is-fav=true 心形 .is-on=true aria-pressed=true
```

### B9 · ✅ PASS — 随机换城：两次结果不同；关闭按钮 / 遮罩点击 / Esc 均可关闭

```text
点击「换一座城」→ 抽屉打开「宿迁」(p321300)；关闭按钮 → 抽屉 hidden、sh-modal-open 移除、detailCityId=null；再次随机 →「徐州」(p320300)，与上次不同；点击遮罩 → 关闭；第三次 →「忻州」，Esc → 关闭
```

### B10 · ✅ PASS（附加） — 附加：复制行程（剪贴板/降级 toast）

```text
点击「复制行程」→ toast「已复制「杭州」行程，去粘贴到备忘录吧」；剪贴板 mock 收到 845 字符，含【山河食帖】杭州 / ◆ 亮点打卡 / ◆ 逐日行程 / ◆ 实用贴士
```

### C1 · ✅ PASS — 点击「按天气选城」Tab：切到原规划器，双 Tab/容器/地址栏同步

```text
点击 #tabPlanner → getView=planner，hash=#planner；#plannerView hidden=false/display=block/aria-hidden=false；#browseView hidden=true/display=none；tabPlanner aria-selected=true/tabindex=0，tabBrowse=false/-1
```

### C2 · ✅ PASS — 规划器原有查询表单与「开始分析」按钮仍在且可用

```text
#plannerView 内 16 个原有控件全部存在且未被隐藏：citySearch, startDate, endDate, dateMode, tripDays, daysFitOnly, provinceSel, tmax, tmin, rainDays, pref, originSel, modeSel, btnAnalyze, btnAll, queryHint；「🔍 开始分析」为可用 BUTTON（display=block, disabled=false, cursor=pointer）；#citySearch(display=inline-block) / #startDate=2026-12-28 / #endDate=2027-01-03 / #provinceSel 32 项 / #tmax=26 #tmin=15 #rainDays=2 / #daysFitOnly checked；#queryHint「共收录 337 个精选旅游城市（手机版）」；.query-card 存在；#modeBadge「预览模式」
```

### C3 · ✅ PASS — Tab 键盘左右键 + 切到规划器再切回保留省市钻取状态

```text
在 tabPlanner 上按 ArrowLeft → 切回 browse，焦点落在 #tabBrowse，hash=#browse，aria-selected 同步；打开浙江省→切 planner→切回 browse：BrowseApp.state.view=province, provinceKey=浙江省，.sh-prov-view 标题「浙江省」保留；再点返回全部省份→首页 31 省卡
```

### C4 · ✅ PASS — 设置弹窗：从规划器与逛攻略均可打开，含数据源字段，可关闭

```text
规划器视图点 #btnSettings → 弹窗 display=flex，标题「⚙ 数据源设置」，字段 qwHost(text)/qwKey(password)/amapKey(password)，按钮「保存」「关闭」，弹窗尺寸 jsdom 不可测（getBoundingClientRect=0×0；视口名义值 1024×768 不参与排版）；点「关闭」→ hidden + display=none。切回逛攻略再点设置 → 同样打开（jsdom 不可测尺寸），关闭后 hidden=true/display=none；视图全程保持
```

### D1 · ⛔ BLOCKED（未验证） — 桌面 1440×900：无横向溢出，顶栏单行、吸顶 z-index=80

```text
未验证（jsdom 无排版引擎）。静态佐证：index.html viewport meta=true；browse.css 含 640px 断点=true；integration.css 含 760px 断点=true；顶栏 position/z-index 规则在 integration.css。
```

### D2 · ⛔ BLOCKED（未验证） — 抽屉层级：桌面打开杭州详情，抽屉/遮罩覆盖吸顶顶栏且可点击

```text
未验证（jsdom 无命中测试/层叠渲染）。静态佐证：integration.css header.app-header z-index=80（position:sticky）；browse.css .sh-drawer-root position:fixed; inset:0; z-index=1200；.sh-app 规则中 isolation=false（t1 已移除 isolation，二者应同处根层叠上下文）。
```

### D3 · ⛔ BLOCKED（未验证） — 移动 375×812：首页无横向溢出，顶栏两行（品牌+设置 / 双 Tab 通栏）

```text
未验证（jsdom 不计算布局，scrollWidth/getBoundingClientRect 均为 0）。静态佐证：integration.css @media(max-width:760px) 顶栏 flex-wrap:wrap + .app-tabs{order:3;flex:1 0 100%}；browse.css @media(max-width:640px) 省卡两列、城市卡单列；@media(max-width:380px) 进一步压缩。
```

### D4 · ⛔ BLOCKED（未验证） — 移动 375：城市详情为底部弹层（≤92dvh、贴底、无横向溢出、盖住顶栏）

```text
未验证（jsdom 无布局）。静态佐证：browse.css @media(max-width:640px) .sh-drawer-root{align-items:flex-end}、.sh-drawer{width:100%;height:auto;max-height:92dvh;border-radius:22px 22px 0 0}；真实高度/横向溢出未测。
```

### D5 · ⛔ BLOCKED（未验证） — 移动 375：规划器表单/开始分析按钮可见且无溢出；设置弹窗在视口内

```text
未验证（jsdom 无布局）。静态佐证：integration.css @media(max-width:760px) main#plannerView{padding:0 10px 6px}；规划器表单在窄屏下的实际换行与按钮宽度未测。
```

### D6 · ⛔ BLOCKED（未验证）（附加） — 附加：320×568 最小移动视口无横向溢出、顶栏不越界

```text
未验证（jsdom 无布局）。静态佐证：integration.css 有 @media(max-width:380px) 规则=true。
```

### E1 · ✅ PASS — 全流程累计：无未捕获 JS 错误 / console.error / 失败请求

```text
全流程结束：未捕获 JS 错误 0，console.error 0，console.warn 0，jsdomError 0，页面 fetch 请求 17 个全部 200；本地静态服务共响应 48 次请求，非 200 共 0 次（17 个不同路径）
```

### 附：杭州详情抽屉 DOM 证据（jsdom 实际 innerHTML 摘要）

```text
#shDrawerTitle = 杭州
role=dialog aria-modal=true crumb=浙江 · 华东
blocks = 亮点打卡5 处推荐 | 必吃风味食帖编辑笔记 | 逐日行程精选 3 日路线 | 实用贴士编辑贴士
highlights(5) = 01西湖 / 02灵隐寺 / 03西溪湿地 / 04宋城 / 05河坊街
foodNotes(4) = 西湖醋鱼 / 龙井虾仁 / 东坡肉 / 片儿川
days(3) = 西湖十景慢慢走[4项] | 灵隐禅意与龙井茶香[3项] | 西溪湿地与运河夜色[3项]
tips(3) = 西湖周边周末与节假日人流大，建议早出晚归，多利用环湖公交与地铁，景区内步行加共享单车最灵活。 / 灵隐寺、西溪湿地等需购票或预约，具体以官方渠道为准；进寺礼佛着装得体。 / 杭州梅雨季（6月前后）多雨潮湿，夏季闷热，随身带伞；春季赏花、秋季桂香是最佳时节。
weather = sh-wx sh-wx-ok | 12°C | 晴 · 体感 11°C | 今天13° / 3°晴 ; 明天14° / 4°大致晴朗 ; 周三12° / 3°多云 ; 周四10° / 1°小雨 | 实时天气 · Open-Meteo · 22:50 获取
```

### 附：首张城市卡 DOM 摘要

```html
<article class="sh-city-card" style="--sh-pc:#A8322D;--sh-pc-06:rgba(168,50,45,0.06);--sh-pc-12:rgba(168,50,45,0.12);--sh-pc-20:rgba(168,50,45,0.2);--sh-pc-30:rgba(168,50,45,0.32);--sh-pc-60:rgba(168,50,45,0.62)"><button type="button" class="sh-city-open" data-action="open-city" data-id="beijing" aria-label="查看北京的游玩攻略"><span class="sh-city-seal" aria-hidden="true">北</span><span class="sh-city-body"><span class="sh-ci
```

### 附：顶栏 #appHeader DOM 摘要（Lucide 图标替换后）

```html
<header id="appHeader" class="app-header"> <div class="app-header-inner"> <a class="app-brand" id="appBrand" href="#browse" aria-label="山河食帖 · 回到逛攻略首页"> <img src="assets/logo-reverse.svg" alt="山河食帖" width="202" height="48"> </a> <nav class="app-tabs" role="tablist" aria-label="主导航"> <button type="button" class="app-tab is-active" id="tabBrowse" role="tab" aria-selected="true" aria-controls="browseView" data-view="browse" tabindex="0"> <svg class="app-tab-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg> <span>逛攻略</
```

### 附：规划器查询表单标签与操作区 DOM 摘要（切到规划器后）

```text
表单标签：目的城市（可多选，不限数量） / 出发日期 / 返回日期 / 日期安排 / 行程天数 n / 旅游天数匹配 / 只看建议游玩天数合适的城市 / 省份（可选） / 本省概览 / 期望最高温度 26°C / 期望最低温度 15°C / 期望最多下雨天数 2 天
```

```html
<div class="q-actions"> <button id="btnAnalyze" class="btn-primary">🔍 开始分析</button> <button id="btnAll" class="btn-ghost">🏙 分析全部城市</button> <span id="queryHint" class="hint">共收录 337 个精选旅游城市（手机版）</span> </div>
```

## 9. 控制台与错误统计

| 项 | 数量/内容 |
| --- | --- |
| 未捕获 JS 错误（window error / unhandledrejection / Runtime.exceptionThrown） | 0 |
| console.error | 0 |
| console.warn | 0 |
| jsdomError | 0 |
| 本地静态服务请求 | 48 次；非 200：0 次 |

## 10. 复现步骤

1. 在仓库根目录（`shanhe-travel/` 的上一级）执行：

```powershell
# 真实浏览器（推荐；在可正常启动 Chrome 的桌面环境）：
& "C:\Users\13707\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" shanhe-travel/tests/ui-test.mjs --engine=chrome
# 本次受限环境实际执行的命令（Chrome 起不来 → jsdom 降级；jsdom 目录为本次运行的临时依赖目录）：
& "C:\Users\13707\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe" shanhe-travel/tests/ui-test.mjs --engine=auto --jsdom-dir="C:\Users\13707\Documents\deepseek-harness\default-workspace\shanhe-travel\tests\node_modules"
```

2. 若本机没有 jsdom：`pnpm add jsdom@31.3.0 --dir <临时目录> --config.node-linker=hoisted`（需 hoisted，避免 pnpm 虚拟存储符号链接在受限环境解析失败），再用 `--jsdom-dir=<临时目录>` 指向它。脚本自身零 npm 依赖。
3. 脚本会自行启动只读静态服务（127.0.0.1 随机端口）、跑完所有检查、把结果写入 `tests/ui-report.md`；`--engine=chrome` 时另把截图写入 `tests/ui-artifacts/`。退出码：0 = 无 FAIL（可能含 BLOCKED）；1 = 有 FAIL；2 = 指定/回退的引擎均无法启动（报告仍会写出）。
4. 本次 jsdom 降级运行中，「刷新后收藏仍在」用「新建 JSDOM 文档 + 预置同一 localStorage 快照」实现等价刷新；Chrome 模式用 `Page.reload` 同 profile 真实刷新。

## 11. 限制与未验证项

- **真实浏览器渲染未验证**：无截图、无像素级布局；jsdom 的 `getBoundingClientRect` 全为 0，`scrollWidth` 不反映溢出，媒体查询不参与排版。
- **375px 无横向溢出 / 抽屉层级 / 底部弹层 / 两行顶栏高度 / 规划器暖纸观感**：BLOCKED，仅有静态 CSS 佐证；需在真实 Chrome 上运行 `--engine=chrome` 后查看 D1–D6 与 `tests/ui-artifacts/*.png`。
- 抽屉层级风险点（需真实浏览器确认）：`.sh-drawer-root` 是 `#browseView > .sh-app` 的后代，z-index 1200 仅在「祖先不创建层叠上下文」时能压过顶栏 80；静态检查 `.sh-app` 已无 `isolation`，但 `.sh-app` 内其他规则（transform/filter/contain）是否形成层叠上下文需真实 `elementFromPoint` 验证（D2 已实现）。
- Open-Meteo 在页面内为契约桩（默认）；Node 直连探测通过不等于浏览器内 CORS/限流行为通过。
- 未覆盖：点击「开始分析」后的真实天气/排名/地图（ECharts 需要 canvas 布局，jsdom 不支持）、Service Worker 离线缓存、键盘焦点陷阱全路径、屏幕阅读器语义、跨浏览器（Firefox/Safari）。

---
*本报告由 `shanhe-travel/tests/ui-test.mjs` 自动生成；结果均来自本次实际运行，未修改任何产品代码。*
