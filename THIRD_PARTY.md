# 第三方组件与来源说明

「山河食帖」建立在开源底座 **tour-weather（MIT）** 之上，并使用下列开源组件。本文件记录各组件的上游仓库、Star 数、许可证、锁定版本、本地文件与验证结果，便于审计与后续升级。

> Star 数通过 GitHub REST API `GET /repos/{owner}/{repo}` 查询，查询时间为 **2026-12-28（Asia/Shanghai）**，会随时间变化。版本号与发布时间来自 npm registry。

## 总览

| 组件 | 上游仓库 | Stars（查询时） | 许可证 | 版本 | 本地位置 |
| --- | --- | ---: | --- | --- | --- |
| Fuse.js | [krisk/Fuse](https://github.com/krisk/Fuse) | 20,570 | Apache-2.0 | 7.2.0 | [vendor/fuse.min.js](vendor/fuse.min.js) |
| Lucide | [lucide-icons/lucide](https://github.com/lucide-icons/lucide) | 26,818 | ISC（含 Feather 衍生图标 MIT） | 1.96.0 | [vendor/lucide.min.js](vendor/lucide.min.js) |
| Apache ECharts（底座已内置） | [apache/echarts](https://github.com/apache/echarts) | 68,069 | Apache-2.0 | 5.5.0 | [echarts.min.js](echarts.min.js) |
| qrcodejs（手机扫码页） | [davidshimjs/qrcodejs](https://github.com/davidshimjs/qrcodejs) | 14,311 | MIT | 1.0.0 | [vendor/qrcode.min.js](vendor/qrcode.min.js) |
| tour-weather（开源底座） | [Yuxiang-Fan/tour-weather](https://github.com/Yuxiang-Fan/tour-weather) | 0 | MIT | main @ `83e90f3` | 本目录 |

## 1. Fuse.js — 模糊搜索

- **用途**：为攻略、城市、美食等条目提供纯前端的模糊搜索与排序；支持多字段权重、阈值、匹配高亮与分数。使用完整版（非 `basic` 精简版）。
- **上游仓库**：<https://github.com/krisk/Fuse>
- **npm 包**：`fuse.js@7.2.0`，发布于 2026-04-02，许可证 **Apache-2.0**（仓库 GitHub 许可证标识同为 Apache-2.0）。
- **为什么锁定 7.2.0**：查询时 npm `latest` 为 7.5.0，但 7.3.0–7.5.0 的发布包已不再提供可直接以 `<script>` 引入的 UMD 构建。7.2.0 是最后一个仍随包发布 `dist/fuse.min.js`（挂载全局 `Fuse`）的稳定版，满足本项目的零构建、离线静态部署约束。未使用任何 alpha/beta 版本。
- **下载来源**：官方 npm registry 发布包 <https://registry.npmjs.org/fuse.js/-/fuse.js-7.2.0.tgz>。
  - 发布包 `integrity`：`sha512-zf4vdcIGpjNKTuXwug33Hm2okqX6a0t2ZEbez+o9oBJQSNhVJ5AqERfeiRD3r8HcLqP66MrjdkmzxrncbAOTUQ==`
  - 发布包 `shasum`：`53f0cd2655f20aae811f6c081bdf90c94517d7b4`
- **落地文件**：从发布包原样提取，未修改字节。

| 本地文件 | 发布包内路径 | 大小 | SHA-256 |
| --- | --- | ---: | --- |
| `vendor/fuse.min.js` | `package/dist/fuse.min.js` | 28,141 bytes | `8935c1dddfc94cef83a1cb94a5e8a20e45b4740bb536138b5c85b178d8885b17` |
| `vendor/LICENSE-fuse.txt` | `package/LICENSE` | 11,343 bytes | — |

压缩文件头部保留了 `Fuse.js v7.2.0`、Copyright (c) 2026 Kiro Risk 与 Apache Software License 2.0 声明；许可证全文见 [vendor/LICENSE-fuse.txt](vendor/LICENSE-fuse.txt)。

## 2. Lucide — 图标库

- **用途**：为搜索、收藏、地图定位、美食、天气、随机换城、行程与评分等界面提供统一的 SVG 线性图标。通过 `data-lucide="<icon-name>"` 占位，调用 `lucide.createIcons()` 批量替换为内联 SVG，颜色继承 `currentColor`。
- **上游仓库**：<https://github.com/lucide-icons/lucide>
- **npm 包**：`lucide@1.96.0`（浏览器 UMD 包），发布于 2026-12-23。
- **许可证**：**ISC**（npm 包元数据及 `package/LICENSE` 正文）；另有部分图标衍生自 Feather，按同文件所附 **MIT** 许可（Copyright (c) 2013-present Cole Bemis）。完整 ISC 与 Feather MIT 条款见 [vendor/LICENSE-lucide.txt](vendor/LICENSE-lucide.txt)。GitHub API 因许可证正文包含多段声明而返回 `NOASSERTION`，不代表无许可证。
- **下载来源**：官方 npm registry 发布包 <https://registry.npmjs.org/lucide/-/lucide-1.96.0.tgz>。
  - 发布包 `integrity`：`sha512-ghqF7plsmPz9v5I7i6bk26/y+wuv79yc6k0/0ZVj8rk+GcKYEvRbmXFHKzg9323yULu1BUudS5wBtZVJJ5yfQQ==`
  - 发布包 `shasum`：`02f72dc33f96b8cf91c243842e41daf9e811cacd`
- **落地文件**：从发布包原样提取，未修改字节。

| 本地文件 | 发布包内路径 | 大小 | SHA-256 |
| --- | --- | ---: | --- |
| `vendor/lucide.min.js` | `package/dist/umd/lucide.min.js` | 531,336 bytes | `a8f75b9b5ef0a841c96d71fb911d4bc25030b7d722fee562966278a4d4fd9ba2` |
| `vendor/LICENSE-lucide.txt` | `package/LICENSE` | 3,208 bytes | — |

压缩文件头部保留了 `@license lucide v1.96.0 - ISC` 声明。该 UMD 包导出约 2,533 个图标，包括本项目界面常用的 `search`、`heart`、`map-pin`、`utensils`、`cloud-sun`、`shuffle`、`calendar-days`、`star` 等。

## 3. 底座已内置：Apache ECharts

- **用途**：底座原有的中国地图、温度曲线等图表渲染，本次未替换、未改动。
- **上游仓库**：<https://github.com/apache/echarts>（Stars 68,069，Apache-2.0）。
- **本地版本**：**5.5.0**。本地 [echarts.min.js](echarts.min.js) 为 1,029,203 bytes，其 SHA-256 为 `42f8329d989b6f6539dd2b15bbdf0d82025762ac112fbb60dc57b27d7bcf3946`，与官方 npm `echarts@5.5.0` 发布包中的 `package/dist/echarts.min.js` **逐字节一致**。
- **现有引用**：`index.html` 的 `<script src="echarts.min.js">`、`app.js` 中的 `echarts.init/registerMap`，以及 `sw.js` 预缓存清单。文件头部保留 Apache License 2.0 版权与许可声明。

## 4. 开源底座：tour-weather

- **上游仓库**：<https://github.com/Yuxiang-Fan/tour-weather>（查询时 Stars 0，GitHub 许可证标识 **MIT**）。
- **核对依据**：上游 `main` 分支提交 `83e90f3efee6d2abbf51c470bdb894266b66a7e3`（2026-12-27）中的 `LICENSE` 与本目录 [LICENSE](LICENSE) 逐字节一致（1,068 bytes），版权行为 `Copyright (c) 2026 Yuxiang Fan`。本目录 README 亦注明「代码 MIT」。
- **说明**：底座提供原有旅游天气助手的数据层、页面与交互基础；本文件仅核对来源与许可。本任务未修改底座代码，新增组件统一隔离在 `vendor/` 中。

## 5. qrcodejs — 手机扫码分享

- **用途**：`share.html` 把当前局域网访问地址生成二维码，手机扫码即可打开；只在局域网分享页加载，不影响攻略首页。
- **上游仓库**：<https://github.com/davidshimjs/qrcodejs>（Stars 14,311，MIT）。
- **本地文件**：`vendor/qrcode.min.js`（19,927 bytes，unpkg 的 `qrcodejs@1.0.0/qrcode.min.js`）与 `vendor/LICENSE-qrcodejs.txt`。页面用 `new QRCode(el, {text,width,height,...})` 生成二维码。
- **隐私**：二维码内容仅为 `http://<电脑局域网IP>:<端口>/`，不携带账号、位置或任何个人信息；服务只在 `-Lan` 模式下监听局域网，退出黑色窗口即停止。

## 6. 验证记录

验证时间：2026-12-28。环境：Node.js v24.22.3、jsdom 31.3.0（在干净的浏览器 DOM 全局中依次加载两个 vendor 文件；加载前 `module`、`exports`、`define` 均不存在，确保走的是浏览器全局分支而非 CommonJS/AMD）。

| 检查项 | 结果 |
| --- | --- |
| 发布包完整性 | 两个 npm 发布包均重新计算 SHA-512 与 registry `integrity` 一致，SHA-1 与 `shasum` 一致，随后才解包落盘 |
| Fuse 全局 | 加载后 `typeof window.Fuse === "function"`，`Fuse.createIndex`、`Fuse.parseIndex` 均为 function |
| Fuse 搜索功能 | 在示例城市数组上以 `keys: ["name","province","foods"]` 搜索：「杭州」→ 杭州（score 0）、「西湖」→ 杭州（score 0.001）、「火锅」→ 成都（score 0）、「西安」→ 西安（score 0） |
| Lucide 全局 | 加载后 `typeof window.lucide === "object"`，`typeof lucide.createIcons === "function"`，`lucide.icons` 含 2,533 个图标 |
| Lucide 渲染 | 页面放入 8 个 `<i data-lucide="…">` 占位（search、map-pin、utensils、heart、cloud-sun、shuffle、calendar-days、star），调用 `lucide.createIcons()` 后全部替换为 8 个带 `lucide lucide-<name>` class 的内联 `<svg>`，原占位剩余 0 个，按钮内文字「搜攻略」保留 |

## 7. 接入提示

在业务脚本之前按顺序引入（路径相对 `index.html`）：

```html
<script src="vendor/fuse.min.js"></script>
<script src="vendor/lucide.min.js"></script>
```

```js
// 搜索：为城市 / 攻略建立索引（keys 与权重按业务数据调整）
var fuse = new Fuse(items, {
  keys: ["name", "province", "foods"],
  includeScore: true,
  threshold: 0.35,
  ignoreLocation: true
});
var hits = fuse.search(keyword);

// 图标：首次渲染及每次动态插入 [data-lucide] 占位后调用
lucide.createIcons();
```

本次组件交付只写入 `vendor/` 与本文件，**没有改动** `index.html`、`app.js`、`sw.js`。集成方需自行在 `index.html` 加入上述脚本标签；若希望离线也能使用，还应把 `vendor/fuse.min.js`、`vendor/lucide.min.js` 加入 `sw.js` 的预缓存清单并升级缓存版本号。Lucide 的 `createIcons()` 会替换占位节点，重绘局部 DOM 后需再次调用。
