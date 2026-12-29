# 山河食帖 · SVG 品牌资产

一套可直接用于网页的矢量品牌资产：**宣纸米白、墨绿、朱砂、少量暖金**；以「朱砂印章 + 宋体字标」为核心，中式编辑感、现代、克制。

所有文件都是纯 SVG（内联形状、路径、渐变与轻量滤镜），**不依赖任何外链字体、图片、脚本或网络请求**；字标、拼音已全部转曲，离线、内联、作为 `<img>` 或 CSS `background-image` 均可直接使用。

![山河食帖字标](logo.svg)

## 设计概念

- **朱砂印章 · 一碗山河**：圆角方印微微倾斜 3°，像刚盖下的印记。印文是一碗盛着山、河与暖阳的山水——三峰、一弯碗形河水、一轮暖阳金日，取「山河入碗，风味成帖」之意。印面保留极淡的刻痕与墨点，远看利落，近看有手作温度。
- **字标**：墨绿宋体「山河食帖」，取自 Noto Serif SC Black（wght 900，SIL OFL 1.1）并转为路径；按 2+2 分组（山河 / 食帖）略微拉开字距，书卷气与版面清晰度兼顾。
- **拼音副标**：小号宽字距的 `SHANHE SHIPU`（Noto Sans SC，wght 600，已转曲），青铜色，右侧接一条暖金细线，形成杂志刊头式的编辑感。
- **山水背景**：宣纸底 + 纸纤维 + 细颗粒；四层淡墨青绿山峦由远及近，暖金泛朱的朝阳从右侧山脊后升起，四只飞鸟，一条暖金河流自山谷蜿蜒而下。左侧与上方留白，为 hero 文案留出高对比区域。

## 文件一览

| 文件 | 尺寸 / viewBox | 说明 |
| --- | --- | --- |
| [`logo.svg`](logo.svg) | 674×160，透明底 | **主字标（浅底版）**：朱砂印章 + 墨绿「山河食帖」+ 拼音 + 暖金细线。用于宣纸、米白等浅色背景。 |
| [`logo-reverse.svg`](logo-reverse.svg) | 674×160，透明底 | **深底反白版**（附加）：字标改为米白、拼音与金线改为暖金；用于墨绿等深色背景。 |
| [`logo-mark.svg`](logo-mark.svg) | 160×160，透明底 | **印章标**（附加）：仅朱砂印章，适合头像、分区印记、加载页、分享图角标。 |
| [`favicon.svg`](favicon.svg) | 64×64，圆角外透明 | **站点图标**：为 16px 极简重绘的朱砂印章——米白山形 + 碗、暖金小日，无文字、无细线、无描边环。 |
| [`hero-pattern.svg`](hero-pattern.svg) | 1600×720，不透明 | **淡墨山河 hero 背景**：可整幅铺底，也可横向无缝平铺（`repeat-x`）。 |
| [`OFL-NotoFonts.txt`](OFL-NotoFonts.txt) | — | 字标与拼音所用 Noto 字体的版权声明与 SIL OFL 1.1 许可全文。 |

`logo-reverse.svg`、`logo-mark.svg` 是由同一母版派生的附加变体，页面按需引用即可。

## 色彩

可直接复制到主题样式（与 `integration.css` 的暖纸 / 墨绿 / 朱砂方向一致）：

```css
:root {
  --sh-paper: #FBF4E4;        /* 宣纸米白：印章留白、深底上的反白文字 */
  --sh-paper-hi: #FCF8EF;     /* hero 底纸（上） */
  --sh-paper-mid: #F9F3E6;    /* hero 底纸（中） */
  --sh-paper-lo: #F3EAD8;     /* hero 底纸（下） */
  --sh-ink: #1B3A31;          /* 墨绿：字标、标题、正文强调 */
  --sh-ink-deep: #16332B;     /* 深墨绿：深色页头 / 页脚底色 */
  --sh-jade: #275346;         /* 山青：近山、次级图形 */
  --sh-jade-mid: #4F7C6B;     /* 中景山色 */
  --sh-jade-far: #7E9E90;     /* 淡墨：远山、辅助线 */
  --sh-cinnabar: #C4442C;     /* 朱砂：印章、重点强调 */
  --sh-cinnabar-hi: #D2553B;  /* 浅朱：印章高光 */
  --sh-cinnabar-lo: #A83522;  /* 深朱：印章暗部、按钮底色 */
  --sh-gold: #C89B5A;         /* 暖金：细线、装饰 */
  --sh-gold-bright: #F6D18A;  /* 亮金：印章里的暖阳 */
  --sh-bronze: #8A6533;       /* 青铜：浅底上的拼音 / 小号副标 */
  --sh-bronze-light: #D8B77C; /* 青铜：深底上的拼音 */
}
```

| 色组 | 色值 | 用法 |
| --- | --- | --- |
| 宣纸米白 | `#FBF4E4` | 印章留白、深底反白文字 |
| 纸底渐变 | `#FCF8EF → #F9F3E6 → #F3EAD8` | hero / 页面暖纸底 |
| 墨绿 | `#1B3A31`（字标）、`#16332B`（深底） | 字标、标题、正文；深色页头底色 |
| 山青 / 淡墨 | `#275346`、`#4F7C6B`、`#7E9E90` | 近山、中山、远山与辅助图形 |
| 朱砂 | `#C4442C`（主）、`#D2553B`（浅）、`#A83522`（深） | 印章、重点强调、CTA |
| 暖金 | `#C89B5A`、`#F6D18A`；日轮 `#F5D595 → #E9B468 → #D5855A` | 细线、装饰、印章暖阳 |
| 青铜 | `#8A6533`（浅底）、`#D8B77C`（深底） | 拼音与小号副标 |

**对比度（按 sRGB 相对亮度计算）**

| 前景 / 背景 | 对比度 | 建议 |
| --- | --- | --- |
| `#1B3A31` 墨绿 / `#FBF4E4` 宣纸 | 11.3 : 1 | 字标、标题、正文首选 |
| `#FBF4E4` 宣纸 / `#1B3A31` 墨绿 | 11.3 : 1 | 深绿底反白文字首选 |
| `#FBF4E4` / `#16332B` 深墨绿 | 12.0 : 1 | 页头、页脚反白 |
| `#C4442C` 朱砂 / `#FBF4E4` 宣纸 | 4.55 : 1 | 仅大字、图形、描边、标签；**不用于小号正文** |
| `#FBF4E4` / `#C4442C` 朱砂 | 4.55 : 1 | 大号粗体按钮文字可用；常规按钮建议用 `#B33A24`（5.40 : 1）或 `#A83522`（5.99 : 1） |
| `#8A6533` 青铜 / `#FBF4E4` 宣纸 | 4.80 : 1 | 拼音、说明性小标（装饰性质） |
| `#D8B77C` 青铜 / `#1B3A31` 墨绿 | 6.48 : 1 | 深底拼音 |
| `#1B3A31` 墨绿 / `#F9F3E6` 纸底 | 11.2 : 1 | hero 文案 |
| `#F6D18A` 暖阳金 / `#C4442C` 朱砂 | 3.42 : 1 | 仅作图形装饰，不承载信息 |

## 用法

### 1. 页头字标

```html
<a class="sh-brand" href="#/" aria-label="山河食帖 · 首页">
  <img src="assets/logo.svg" alt="山河食帖" width="202" height="48">
</a>
```

```css
.sh-brand { display: inline-flex; align-items: center; }
.sh-brand img { display: block; height: clamp(36px, 4.2vw, 52px); width: auto; }
```

- `logo.svg` 的固有比例是 **674 : 160 ≈ 4.21 : 1**。高度 36 → 宽 152，40 → 169，48 → 202，52 → 219，64 → 270。
- 字标最小建议高度 **32px**（约 135px 宽）；此时拼音已缩成细纹，属正常现象，四个汉字仍清晰。想要看清拼音，请用 ≥ 48px 的高度。
- 页头若为**墨绿深底**，请直接换用反白文件，不要用 `filter: invert()` 反色：

```html
<img src="assets/logo-reverse.svg" alt="山河食帖" width="202" height="48">
```

- 如需用 CSS 背景切换主题：

```css
.sh-brand--light { background: url("assets/logo.svg") center / contain no-repeat; }
.sh-brand--dark  { background: url("assets/logo-reverse.svg") center / contain no-repeat; }
```

- **留白**：字标四周至少保留「印章宽度 × 1/4」的净空（约 35 个 viewBox 单位，按显示高度 48px 计约 10px）；不要裁切、拉伸、描边、加投影或改变倾斜角度。
- 字标为纯路径，屏幕阅读器靠 `<title>` / `<desc>` 与 `alt` 识别；作为装饰重复出现时可把 `alt` 设为空字符串。

### 2. 内联 SVG

可以把文件内容直接粘进 HTML。所有 `id` 都带 `sh-` 前缀（`logo.svg` 为 `sh-seal-ink`、`sh-wordmark`、`sh-pinyin` 等；`hero-pattern.svg` 全部以 `sh-hero-` 开头；`favicon.svg` 以 `sh-fav-` 开头），不会与页面里的 ECharts / Lucide 图标冲突。

> 若在同一文档里同时内联 `logo.svg` 与 `logo-mark.svg`，两者会各有一份同名的 `sh-seal-ink` 渐变（色值相同，浏览器取第一份，显示无差异）；如要单独改色，请先重命名其中一份的渐变 id。

### 3. Favicon

```html
<link rel="icon" type="image/svg+xml" href="assets/favicon.svg">
```

- 若沿用底座模板，请移除原来的 `<link rel="icon" href="data:,">`，否则空图标会优先生效。
- 64×64 viewBox，圆角外透明；已针对 16px / 32px 重新简化造型，16px 下仍能分辨「朱砂印底 + 白山 + 白碗」。
- 如需 `apple-touch-icon` 或旧浏览器 PNG 回退，可从 `favicon.svg`（或 `logo-mark.svg`）导出 180×180、192×192、512×512 PNG；本目录只提供 SVG 源文件。

### 4. Hero 背景（推荐写法）

**A. 桌面整幅铺底**：以纸色兜底，图底对齐，宽屏下只裁掉顶部留白，山、水、朝阳仍完整。

```css
.sh-hero {
  position: relative;
  isolation: isolate;
  min-height: clamp(420px, 46vw, 620px);
  padding: clamp(28px, 5vw, 72px);
  color: #1B3A31;
  background-color: #F9F3E6;               /* 图未加载时的兜底纸色 */
  background-image: url("assets/hero-pattern.svg");
  background-repeat: no-repeat;
  background-position: center bottom;
  background-size: cover;
}
.sh-hero__content {
  position: relative;
  z-index: 1;
  max-width: min(56%, 720px);              /* 左侧留白安全区 */
}
```

**B. 移动端（≤ 720px）**：改用「纸色承载文字 + 底部山水收边」，避免 `cover` 把主峰裁掉，也避免文字压在深色山体上。

```css
@media (max-width: 720px) {
  .sh-hero {
    min-height: 0;
    padding-bottom: clamp(170px, 42vw, 320px);  /* 给底部山水留位置 */
    background-color: #F9F3E6;
    background-image: url("assets/hero-pattern.svg");
    background-repeat: no-repeat;
    background-position: center bottom;
    background-size: 100% auto;                  /* 图高 = 容器宽 × 0.45 */
  }
  .sh-hero__content { max-width: none; }
}
```

**C. 横向平铺 / 底部山水条**：每一层山脊在 x = 0 与 x = 1600 都回落到纸面基线，纸纤维小图块宽 320 可整除 1600，因此 `repeat-x` 水平方向无缝（实测左右边缘最大通道差 2/255）。

```css
.sh-hero--strip {
  background-color: #F9F3E6;
  background-image: url("assets/hero-pattern.svg");
  background-repeat: repeat-x;             /* 只横向平铺 */
  background-position: center bottom;
  background-size: auto 100%;              /* 或 1600px auto */
}
```

**D. 用 `<img>` 叠在内容后面**（不占 CSS 背景时）：

```html
<section class="sh-hero">
  <img class="sh-hero__art" src="assets/hero-pattern.svg" alt="" aria-hidden="true">
  <div class="sh-hero__content">…</div>
</section>
```

```css
.sh-hero { position: relative; overflow: hidden; background: #F9F3E6; }
.sh-hero__art {
  position: absolute; inset: 0; width: 100%; height: 100%;
  object-fit: cover; object-position: center bottom;
  pointer-events: none; user-select: none; z-index: 0;
}
.sh-hero__content { position: relative; z-index: 1; }
```

**构图与安全区**

- 画面右侧 35% 是主山群与朝阳（约 x 1080–1560、y 190–720），底部 40% 为层叠山体与河流；**左侧约 55% 宽、上方约 55% 高**是干净留白区，适合放墨绿标题与说明。
- 深色正文放在纸面或淡墨远山上没问题（`#1B3A31` 对纸底 11.2 : 1）；不要在没有纸色衬底的情况下把长段小字压在右侧深绿山体或河流上；若必须在深色山体上放字，请改用 `#FBF4E4`（对前景墨绿 11.7 : 1）。
- 若 hero 高度较矮（< 480px）又使用 `cover`，请保持 `background-position: center bottom`；朝阳与主峰已下移到画布中部，顶部裁切 200px 仍能看见完整的日轮主体与山脊。
- `hero-pattern.svg` 底部是山、顶部是纸，**只建议 `repeat-x` 或整幅使用，不建议 `repeat-y` / 双向 `repeat`**。
- 纸纹颗粒由 `feTurbulence` 生成，现代浏览器均支持；若目标环境不支持 SVG 滤镜，只会少一层细颗粒，纸纤维与山水不受影响。打印或导出 PDF 时建议直接栅格化该 SVG。

### 5. 印章标 `logo-mark.svg`

- 160×160 透明底，适合 40px 以上的头像、章节印记、空状态、加载动画（可直接加 `animation: spin 12s linear infinite` 做慢转罗盘感，但请尊重 `prefers-reduced-motion`）。
- 小于 24px 请改用 `favicon.svg`，细节更少、更清楚。

## 无障碍与动效

- 每个 SVG 根节点都带 `role="img"`、`<title>` 与 `<desc>`；作为 `<img>` 引用时请配 `alt="山河食帖"`（装饰用途可 `alt=""`）。
- 资产本身不含动画、脚本、事件或外链；需要 hover 动效时建议只动 `transform` / `opacity`（如字标轻微上浮、印章悬停转 3° 回正），并为 `prefers-reduced-motion: reduce` 关闭。

## 字体与许可

- **字标**：Noto Serif SC Black（wght 900），© 2017–2023 Adobe，SIL Open Font License 1.1。
- **拼音**：Noto Sans SC（wght 600），© 2017–2023 Adobe，SIL Open Font License 1.1。
- 仅取用了所需字形，并已全部转换为普通 SVG `<path>` 轮廓；本目录**不包含、不加载任何字体文件**，也不再有 `<text>` 元素。完整版权声明与 OFL 1.1 全文见 [`OFL-NotoFonts.txt`](OFL-NotoFonts.txt)。
- 朱砂印章（「一碗山河」）、山水场景、纸张纤维纹理、版式与配色为本项目原创的程序化矢量绘制；可随本项目一并使用、修改。

## 自检记录

- 5 个 SVG 均通过 XML 解析；`id` 无重复；无 `<text>`、`<image>`、`href`、`@font-face` 或任何外部 URL（仅 `xmlns` 命名空间）。
- 使用 resvg 0.6.0 栅格化验证：`logo.svg` 渲染于 `#F7F1E5`、`logo-reverse.svg` 渲染于 `#17382F` 时透明边距正常（2× 渲染下左/右 35px、上 15px、下 24px 净空）；字标在 135×33、168×40、202×48、270×65 下均正常输出，其中 135×33 与 202×48 已逐字核对可读；`favicon.svg` 在 16 / 32 / 48 / 64 / 180 / 256px 下均正常输出且四角透明；`hero-pattern.svg` 在 400 / 800 / 1600px 宽下正常输出、完全不透明，左右边缘列最大通道差 2/255（均值 0.64），可横向无缝平铺。
- 纸纹颗粒为细微叠加：在纯纸区域 100×100 采样，红色通道标准差约 1.2/255，不会干扰前景文字。
- 以上为离线自检；不同浏览器/DPI 下的观感请以实际页面为准。
