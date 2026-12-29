#!/usr/bin/env node
/**
 * 「山河食帖」数据校验脚本（零依赖）
 * ------------------------------------------------------------------
 * 只使用 Node 内置模块（node:fs / node:path / node:url），只读取
 * data/cities.json、data/provinces.json、data/guide-extra.json，
 * 并把校验结果写入 tests/data-report.md，不修改任何数据文件。
 *
 * 用法（在任意目录均可）：
 *   node tests/validate-data.mjs
 *
 * 退出码：0 = 全部检查通过；1 = 存在失败项（报告仍会写出）。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DATA_DIR = path.join(ROOT, 'data');
const REPORT_FILE = path.join(HERE, 'data-report.md');

// ------------------------------ 校验契约常量 ------------------------------

const EXPECT = Object.freeze({ cities: 337, provinces: 31, guides: 30 });
const REGIONS = Object.freeze(['华北', '东北', '华东', '华中', '华南', '西南', '西北']);
const CITY_FIELDS = Object.freeze([
  'id', 'name', 'province', 'lat', 'lon', 'intro', 'best_season', 'suggested_days',
  'cuisine', 'highlights', 'tags', 'poi_keywords', 'tourism', 'full_name', 'adcode',
]);
const CITY_TEXT_FIELDS = Object.freeze([
  'id', 'name', 'province', 'intro', 'best_season', 'full_name', 'adcode',
]);
const PROVINCE_FIELDS = Object.freeze([
  'id', 'name', 'fullName', 'short', 'region', 'color', 'intro', 'best',
]);
const GUIDE_FIELDS = Object.freeze(['hook', 'itinerary', 'foodNotes', 'tips']);
const GUIDE_FOOD_COUNT = 4; // t2 契约：每城 4 条美食注记
const GUIDE_TIP_COUNT = 3; // t2 契约：每城 3 条贴士
const GUIDE_MIN_DAYS = 2; // t2 契约：每城 2–3 天
const GUIDE_MAX_DAYS = 3;
const GUIDE_MIN_ITEMS = 3; // t2 契约：每日 3–4 项
const GUIDE_MAX_ITEMS = 4;
const WHITE_TEXT_MIN_CONTRAST = 4.5; // WCAG AA 正文对比度

const GROUP = Object.freeze({
  FILE: '文件与解析',
  CITY: '城市数据 cities.json',
  PROVINCE: '省份数据 provinces.json',
  GUIDE: '深度攻略 guide-extra.json',
  CROSS: '跨文件一致性',
  EXTRA: '附加质量检查',
});

// ------------------------------ 基础设施 ------------------------------

const startedAt = new Date();
const startedMs = Date.now();
const checks = [];

/** 记录一项检查；返回是否通过。 */
function check(group, name, ok, detail = '') {
  checks.push({ group, name, ok: ok === true, detail: String(detail) });
  return ok === true;
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNonEmptyStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** 找出重复值，返回 "值×次数" 列表。 */
function duplicates(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  const out = [];
  for (const [v, n] of counts) if (n > 1) out.push(`${String(v)}×${n}`);
  return out;
}

/** 失败清单转成一句话；样本过多时截断，避免报告失控。 */
function listDetail(items, limit = 8, maxLen = 120) {
  if (!items.length) return '0 项';
  const shown = items.slice(0, limit).map((s) => {
    const t = String(s).replace(/\s+/g, ' ');
    return t.length > maxLen ? `${t.slice(0, maxLen)}…` : t;
  });
  const more = items.length > limit ? `；…其余 ${items.length - limit} 项` : '';
  return `${items.length} 项：${shown.join('；')}${more}`;
}

function rangeText(values) {
  if (!values.length) return '无有效数值';
  return `${Math.min(...values)} ~ ${Math.max(...values)}`;
}

/** Map 分布 → "1 天 × 28、2 天 × 2"（按数值升序）。 */
function distText(map, unit = '') {
  return [...map.entries()]
    .sort((a, b) => (a[0] > b[0] ? 1 : a[0] < b[0] ? -1 : 0))
    .map(([k, n]) => `${k}${unit} × ${n}`)
    .join('、');
}

function countBy(items, keyFn) {
  const m = new Map();
  for (const it of items) {
    const k = keyFn(it);
    m.set(k, (m.get(k) || 0) + 1);
  }
  return m;
}

/** WCAG 相对亮度。 */
function relativeLuminance(hex) {
  const channels = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** 以 #FFFFFF 为前景时的对比度。 */
function contrastWithWhite(hex) {
  return 1.05 / (relativeLuminance(hex) + 0.05);
}

function loadJson(fileName) {
  const full = path.join(DATA_DIR, fileName);
  try {
    const raw = fs.readFileSync(full, 'utf8');
    return { ok: true, value: JSON.parse(raw), bytes: Buffer.byteLength(raw, 'utf8') };
  } catch (err) {
    return { ok: false, error: `${fileName}: ${err.message}` };
  }
}

// ------------------------------ 读取文件 ------------------------------

const citiesFile = loadJson('cities.json');
const provincesFile = loadJson('provinces.json');
const guideFile = loadJson('guide-extra.json');

check(GROUP.FILE, 'data/cities.json 可读取并解析为 JSON', citiesFile.ok,
  citiesFile.ok ? `JSON.parse 成功，文件 ${citiesFile.bytes} 字节` : citiesFile.error);
check(GROUP.FILE, 'data/provinces.json 可读取并解析为 JSON', provincesFile.ok,
  provincesFile.ok ? `JSON.parse 成功，文件 ${provincesFile.bytes} 字节` : provincesFile.error);
check(GROUP.FILE, 'data/guide-extra.json 可读取并解析为 JSON', guideFile.ok,
  guideFile.ok ? `JSON.parse 成功，文件 ${guideFile.bytes} 字节` : guideFile.error);

const citiesRootOk = citiesFile.ok && isObj(citiesFile.value) && Array.isArray(citiesFile.value.cities);
const cities = citiesRootOk ? citiesFile.value.cities : null;
const provincesRootOk = provincesFile.ok && isObj(provincesFile.value) && Array.isArray(provincesFile.value.provinces);
const provinces = provincesRootOk ? provincesFile.value.provinces : null;
const guideRootOk = guideFile.ok && isObj(guideFile.value) && isObj(guideFile.value.cities);
const guideCities = guideRootOk ? guideFile.value.cities : null;

const cityRows = cities ? cities.filter(isObj) : [];
const provRows = provinces ? provinces.filter(isObj) : [];
const guideRows = guideCities ? Object.entries(guideCities).filter(([, v]) => isObj(v)) : [];

// ============================== 一、城市数据 ==============================

check(GROUP.CITY, '根结构为 { cities: [...] }', citiesRootOk,
  citiesRootOk ? 'cities 为数组' : '根节点缺少 cities 数组或文件不可用');

if (!cities) {
  check(GROUP.CITY, '城市明细校验', false, 'cities.json 不可用，后续城市检查未执行');
} else {
  check(GROUP.CITY, `城市数量 = ${EXPECT.cities}`, cities.length === EXPECT.cities,
    `实际 ${cities.length} 条`);

  const badCityRows = cities.map((c, i) => (isObj(c) ? null : `#${i}`)).filter(Boolean);
  check(GROUP.CITY, '每条城市记录均为对象', badCityRows.length === 0,
    badCityRows.length ? listDetail(badCityRows) : `${cities.length} 条记录全部为对象`);

  // 必填字段齐全（存在且非 null/undefined；空字符串由下一项文本检查兜底）
  const missingCityFields = [];
  for (const c of cityRows) {
    for (const f of CITY_FIELDS) {
      if (!hasOwn(c, f) || c[f] === undefined || c[f] === null) {
        missingCityFields.push(`${c.id ?? '(无 id)'} 缺 ${f}`);
      }
    }
  }
  check(GROUP.CITY, `必填字段齐全（${CITY_FIELDS.length} 个字段）`, missingCityFields.length === 0,
    missingCityFields.length
      ? listDetail(missingCityFields)
      : `${cityRows.length}/${cityRows.length} 城均含 ${CITY_FIELDS.join('、')}`);

  // 文本字段非空
  const badCityText = [];
  for (const c of cityRows) {
    for (const f of CITY_TEXT_FIELDS) {
      if (!isNonEmptyStr(c[f])) badCityText.push(`${c.id ?? '?'}.${f}=${JSON.stringify(c[f])}`);
    }
  }
  check(GROUP.CITY, '文本字段均为非空字符串（id/name/province/intro/best_season/full_name/adcode）',
    badCityText.length === 0,
    badCityText.length ? listDetail(badCityText) : `${cityRows.length}/${cityRows.length} 城通过`);

  // 经纬度
  const badCoordType = cityRows
    .filter((c) => !isFiniteNum(c.lat) || !isFiniteNum(c.lon))
    .map((c) => `${c.id}: lat=${JSON.stringify(c.lat)}, lon=${JSON.stringify(c.lon)}`);
  check(GROUP.CITY, 'lat / lon 均为有限数值', badCoordType.length === 0,
    badCoordType.length ? listDetail(badCoordType) : `${cityRows.length}/${cityRows.length} 城通过`);

  const lats = cityRows.map((c) => c.lat).filter(isFiniteNum);
  const lons = cityRows.map((c) => c.lon).filter(isFiniteNum);

  const badLat = cityRows
    .filter((c) => !(isFiniteNum(c.lat) && c.lat >= -90 && c.lat <= 90))
    .map((c) => `${c.id}: lat=${JSON.stringify(c.lat)}`);
  check(GROUP.CITY, '纬度 lat ∈ [-90, 90]', badLat.length === 0,
    badLat.length ? listDetail(badLat) : `实际范围 ${rangeText(lats)}`);

  const badLon = cityRows
    .filter((c) => !(isFiniteNum(c.lon) && c.lon >= -180 && c.lon <= 180))
    .map((c) => `${c.id}: lon=${JSON.stringify(c.lon)}`);
  check(GROUP.CITY, '经度 lon ∈ [-180, 180]', badLon.length === 0,
    badLon.length ? listDetail(badLon) : `实际范围 ${rangeText(lons)}`);

  // 中国大致地理范围（纬度 3.5–54，经度 73–136），用于发现经纬度写反/串行等异常
  const badChinaBox = cityRows
    .filter((c) => !(isFiniteNum(c.lat) && isFiniteNum(c.lon)
      && c.lat >= 3.5 && c.lat <= 54 && c.lon >= 73 && c.lon <= 136))
    .map((c) => `${c.id}: (${JSON.stringify(c.lat)}, ${JSON.stringify(c.lon)})`);
  check(GROUP.CITY, '经纬度落在中国大致范围（lat 3.5–54，lon 73–136）', badChinaBox.length === 0,
    badChinaBox.length ? listDetail(badChinaBox) : '全部落在中国范围内（附加防呆检查）');

  // suggested_days / tourism
  const badDays = cityRows
    .filter((c) => !(Number.isInteger(c.suggested_days) && c.suggested_days >= 1 && c.suggested_days <= 30))
    .map((c) => `${c.id}: suggested_days=${JSON.stringify(c.suggested_days)}`);
  const daysValues = cityRows.map((c) => c.suggested_days).filter(Number.isFinite);
  check(GROUP.CITY, 'suggested_days 为 1–30 的整数', badDays.length === 0,
    badDays.length ? listDetail(badDays) : `实际范围 ${rangeText(daysValues)}`);

  const badTourism = cityRows
    .filter((c) => !(isFiniteNum(c.tourism) && c.tourism >= 0 && c.tourism <= 100))
    .map((c) => `${c.id}: tourism=${JSON.stringify(c.tourism)}`);
  const tourismValues = cityRows.map((c) => c.tourism).filter(isFiniteNum);
  check(GROUP.CITY, 'tourism 为 0–100 的数值', badTourism.length === 0,
    badTourism.length ? listDetail(badTourism) : `实际范围 ${rangeText(tourismValues)}`);

  // 数组字段
  const ARRAY_FIELDS = [
    ['cuisine', 'cuisine 美食', true],
    ['highlights', 'highlights 亮点', true],
    ['tags', 'tags 标签', false],
    ['poi_keywords', 'poi_keywords 检索词', false],
  ];
  for (const [field, label, checkDup] of ARRAY_FIELDS) {
    const badShape = [];
    const badItems = [];
    const dupItems = [];
    let total = 0;
    let minLen = Infinity;
    let maxLen = 0;
    for (const c of cityRows) {
      const v = c[field];
      if (!Array.isArray(v) || v.length === 0) {
        badShape.push(`${c.id ?? '?'}: ${JSON.stringify(v)}`);
        continue;
      }
      total += v.length;
      minLen = Math.min(minLen, v.length);
      maxLen = Math.max(maxLen, v.length);
      v.forEach((s, i) => {
        if (!isNonEmptyStr(s)) badItems.push(`${c.id}[${i}]=${JSON.stringify(s)}`);
      });
      if (checkDup) {
        const d = duplicates(v);
        if (d.length) dupItems.push(`${c.id}: ${d.join('、')}`);
      }
    }
    const problems = [...badShape, ...badItems];
    check(GROUP.CITY, `${label} 为非空字符串数组`, problems.length === 0,
      problems.length
        ? listDetail(problems)
        : `${cityRows.length}/${cityRows.length} 城均为非空数组，共 ${total} 条，每城 ${minLen}–${maxLen} 条`);
    if (checkDup) {
      check(GROUP.CITY, `${field} 城内无重复项`, dupItems.length === 0,
        dupItems.length ? listDetail(dupItems) : '所有城市的该字段均无重复项');
    }
  }

  // ID / 名称 / adcode
  const dupCityIds = duplicates(cityRows.map((c) => c.id));
  check(GROUP.CITY, '城市 id 全局唯一', dupCityIds.length === 0,
    dupCityIds.length ? listDetail(dupCityIds) : `${cityRows.length} 个 id 互不重复`);

  const badCityIdFormat = cityRows
    .filter((c) => !isNonEmptyStr(c.id) || !/^[a-z][a-z0-9-]*$/.test(c.id))
    .map((c) => JSON.stringify(c.id));
  check(GROUP.CITY, '城市 id 为小写字母/数字/连字符格式', badCityIdFormat.length === 0,
    badCityIdFormat.length ? listDetail(badCityIdFormat) : '全部符合 ^[a-z][a-z0-9-]*$');

  const dupCityNames = duplicates(cityRows.map((c) => c.name));
  check(GROUP.CITY, '城市 name 全局唯一', dupCityNames.length === 0,
    dupCityNames.length ? listDetail(dupCityNames) : `${cityRows.length} 个名称互不重复`);

  const badAdcode = cityRows
    .filter((c) => !isNonEmptyStr(c.adcode) || !/^\d{6}$/.test(c.adcode))
    .map((c) => `${c.id}: ${JSON.stringify(c.adcode)}`);
  check(GROUP.CITY, 'adcode 为 6 位数字', badAdcode.length === 0,
    badAdcode.length ? listDetail(badAdcode) : `${cityRows.length}/${cityRows.length} 城通过`);

  const dupAdcode = duplicates(cityRows.map((c) => c.adcode));
  check(GROUP.CITY, 'adcode 全局唯一', dupAdcode.length === 0,
    dupAdcode.length ? listDetail(dupAdcode) : `${cityRows.length} 个 adcode 互不重复`);
}

// ============================== 二、省份数据 ==============================

check(GROUP.PROVINCE, '根结构为 { provinces: [...] }', provincesRootOk,
  provincesRootOk ? 'provinces 为数组' : '根节点缺少 provinces 数组或文件不可用');

if (!provinces) {
  check(GROUP.PROVINCE, '省份明细校验', false, 'provinces.json 不可用，后续省份检查未执行');
} else {
  check(GROUP.PROVINCE, `省份数量 = ${EXPECT.provinces}`, provinces.length === EXPECT.provinces,
    `实际 ${provinces.length} 条`);

  const badProvRows = provinces.map((p, i) => (isObj(p) ? null : `#${i}`)).filter(Boolean);
  check(GROUP.PROVINCE, '每条省份记录均为对象', badProvRows.length === 0,
    badProvRows.length ? listDetail(badProvRows) : `${provinces.length} 条记录全部为对象`);

  const missingProvFields = [];
  for (const p of provRows) {
    for (const f of PROVINCE_FIELDS) {
      if (!hasOwn(p, f) || p[f] === undefined || p[f] === null) {
        missingProvFields.push(`${p.id ?? '(无 id)'} 缺 ${f}`);
      }
    }
  }
  check(GROUP.PROVINCE, `必填字段齐全（${PROVINCE_FIELDS.length} 个字段）`, missingProvFields.length === 0,
    missingProvFields.length
      ? listDetail(missingProvFields)
      : `${provRows.length}/${provRows.length} 省均含 ${PROVINCE_FIELDS.join('、')}`);

  const badProvText = [];
  for (const p of provRows) {
    for (const f of PROVINCE_FIELDS) {
      if (!isNonEmptyStr(p[f])) badProvText.push(`${p.id ?? '?'}.${f}=${JSON.stringify(p[f])}`);
    }
  }
  check(GROUP.PROVINCE, '8 个字段均为非空字符串', badProvText.length === 0,
    badProvText.length ? listDetail(badProvText) : `${provRows.length}/${provRows.length} 省通过`);

  for (const f of ['id', 'name', 'fullName']) {
    const d = duplicates(provRows.map((p) => p[f]));
    check(GROUP.PROVINCE, `省份 ${f} 唯一`, d.length === 0,
      d.length ? listDetail(d) : `${provRows.length} 个 ${f} 互不重复`);
  }

  const badRegion = provRows
    .filter((p) => !REGIONS.includes(p.region))
    .map((p) => `${p.id}: ${JSON.stringify(p.region)}`);
  check(GROUP.PROVINCE, `region 属于合法集合（${REGIONS.join('/')}）`, badRegion.length === 0,
    badRegion.length
      ? listDetail(badRegion)
      : `全部合法；分布：${REGIONS.map((r) => `${r} ${provRows.filter((p) => p.region === r).length}`).join('、')}`);

  const badColor = provRows
    .filter((p) => !isNonEmptyStr(p.color) || !/^#[0-9A-Fa-f]{6}$/.test(p.color))
    .map((p) => `${p.id}: ${JSON.stringify(p.color)}`);
  check(GROUP.PROVINCE, 'color 为 #RRGGBB 十六进制色值', badColor.length === 0,
    badColor.length ? listDetail(badColor) : `${provRows.length}/${provRows.length} 省通过`);

  // 每省至少 1 城
  if (cities) {
    const cityCountByProvince = countBy(cityRows, (c) => c.province);
    const emptyProvinces = provRows
      .filter((p) => !(cityCountByProvince.get(p.fullName) > 0))
      .map((p) => `${p.id}(${p.fullName})`);
    const counts = provRows.map((p) => cityCountByProvince.get(p.fullName) || 0);
    check(GROUP.PROVINCE, '每省至少 1 城', emptyProvinces.length === 0,
      emptyProvinces.length
        ? `无城市归属的省份：${listDetail(emptyProvinces)}`
        : `${provRows.filter((p) => cityCountByProvince.get(p.fullName) > 0).length}/${provRows.length} 省均有城市；每省 ${Math.min(...counts)}–${Math.max(...counts)} 城`);
  } else {
    check(GROUP.PROVINCE, '每省至少 1 城', false, 'cities.json 不可用，无法统计每省城市数');
  }
}

// ============================== 三、深度攻略 ==============================

check(GROUP.GUIDE, '根结构为 { cities: { [id]: {...} } }', guideRootOk,
  guideRootOk ? 'cities 为以城市 id 为键的对象' : '根节点缺少 cities 对象或文件不可用');

if (!guideCities) {
  check(GROUP.GUIDE, '深度攻略明细校验', false, 'guide-extra.json 不可用，后续攻略检查未执行');
} else {
  const guideEntries = Object.entries(guideCities);
  check(GROUP.GUIDE, `深度攻略数量 = ${EXPECT.guides}`, guideEntries.length === EXPECT.guides,
    `实际 ${guideEntries.length} 城：${guideEntries.map(([id]) => id).join('、')}`);

  const badGuideValues = guideEntries.filter(([, v]) => !isObj(v)).map(([id]) => id);
  check(GROUP.GUIDE, '每条攻略均为对象', badGuideValues.length === 0,
    badGuideValues.length ? listDetail(badGuideValues) : `${guideRows.length}/${guideEntries.length} 条通过`);

  const missingGuideFields = [];
  for (const [id, v] of guideRows) {
    for (const f of GUIDE_FIELDS) {
      if (!hasOwn(v, f) || v[f] === undefined || v[f] === null) missingGuideFields.push(`${id} 缺 ${f}`);
    }
  }
  check(GROUP.GUIDE, `必填字段齐全（${GUIDE_FIELDS.join('/')}）`, missingGuideFields.length === 0,
    missingGuideFields.length
      ? listDetail(missingGuideFields)
      : `${guideRows.length} 城均含 ${GUIDE_FIELDS.join('、')}`);

  const badHooks = guideRows.filter(([, v]) => !isNonEmptyStr(v.hook)).map(([id]) => id);
  check(GROUP.GUIDE, 'hook 为非空字符串', badHooks.length === 0,
    badHooks.length ? listDetail(badHooks) : `${guideRows.length}/${guideRows.length} 城通过`);

  // itinerary
  const badItinerary = [];
  const badDay = [];
  const badItem = [];
  let totalDays = 0;
  let totalItems = 0;
  let minItems = Infinity;
  let maxItems = 0;
  for (const [id, v] of guideRows) {
    if (!Array.isArray(v.itinerary) || v.itinerary.length === 0) {
      badItinerary.push(`${id}: ${JSON.stringify(v.itinerary)}`);
      continue;
    }
    totalDays += v.itinerary.length;
    v.itinerary.forEach((day, i) => {
      if (!isObj(day)) {
        badDay.push(`${id} 第${i + 1}天不是对象`);
        return;
      }
      if (!isNonEmptyStr(day.title)) badDay.push(`${id} 第${i + 1}天 title 为空`);
      if (!Array.isArray(day.items) || day.items.length === 0) {
        badDay.push(`${id} 第${i + 1}天 items 为空`);
        return;
      }
      totalItems += day.items.length;
      minItems = Math.min(minItems, day.items.length);
      maxItems = Math.max(maxItems, day.items.length);
      day.items.forEach((s, j) => {
        if (!isNonEmptyStr(s)) badItem.push(`${id} 第${i + 1}天第${j + 1}项为空`);
      });
    });
  }
  check(GROUP.GUIDE, 'itinerary 为非空数组', badItinerary.length === 0,
    badItinerary.length ? listDetail(badItinerary) : `${guideRows.length}/${guideRows.length} 城非空，共 ${totalDays} 天`);
  check(GROUP.GUIDE, '每日行程含非空 title 与非空 items 数组', badDay.length === 0,
    badDay.length ? listDetail(badDay) : `${totalDays} 天全部合规`);
  check(GROUP.GUIDE, '每日 items 均为非空字符串', badItem.length === 0,
    badItem.length ? listDetail(badItem) : `共 ${totalItems} 项；每日 ${minItems}–${maxItems} 项`);

  // foodNotes
  const badFoodNotes = [];
  const badFoodItem = [];
  let totalFoodNotes = 0;
  for (const [id, v] of guideRows) {
    if (!Array.isArray(v.foodNotes) || v.foodNotes.length === 0) {
      badFoodNotes.push(`${id}: ${JSON.stringify(v.foodNotes)}`);
      continue;
    }
    totalFoodNotes += v.foodNotes.length;
    v.foodNotes.forEach((f, i) => {
      if (!isObj(f)) {
        badFoodItem.push(`${id}[${i}] 不是对象`);
        return;
      }
      if (!isNonEmptyStr(f.name)) badFoodItem.push(`${id}[${i}].name 为空`);
      if (!isNonEmptyStr(f.note)) badFoodItem.push(`${id}[${i}].note 为空`);
    });
  }
  check(GROUP.GUIDE, 'foodNotes 为非空数组', badFoodNotes.length === 0,
    badFoodNotes.length ? listDetail(badFoodNotes) : `${guideRows.length}/${guideRows.length} 城非空，共 ${totalFoodNotes} 条`);
  check(GROUP.GUIDE, '每条美食注记含非空 name 与 note', badFoodItem.length === 0,
    badFoodItem.length ? listDetail(badFoodItem) : `${totalFoodNotes} 条全部合规`);

  // tips
  const badTipsArr = [];
  const badTipItem = [];
  let totalTips = 0;
  for (const [id, v] of guideRows) {
    if (!Array.isArray(v.tips) || v.tips.length === 0) {
      badTipsArr.push(`${id}: ${JSON.stringify(v.tips)}`);
      continue;
    }
    totalTips += v.tips.length;
    v.tips.forEach((s, i) => {
      if (!isNonEmptyStr(s)) badTipItem.push(`${id}[${i}]`);
    });
  }
  check(GROUP.GUIDE, 'tips 为非空字符串数组', badTipsArr.length === 0 && badTipItem.length === 0,
    badTipsArr.length || badTipItem.length
      ? listDetail([...badTipsArr, ...badTipItem])
      : `${guideRows.length}/${guideRows.length} 城非空，共 ${totalTips} 条`);

  // id 引用有效性 + tourism 前 30 覆盖
  if (cities) {
    const cityIdSet = new Set(cityRows.map((c) => c.id));
    const guideIds = Object.keys(guideCities);
    const unknownGuideIds = guideIds.filter((id) => !cityIdSet.has(id));
    check(GROUP.GUIDE, 'guide-extra 的 id 均存在于 cities.json', unknownGuideIds.length === 0,
      unknownGuideIds.length
        ? `无对应城市：${listDetail(unknownGuideIds)}`
        : `${guideIds.length}/${guideIds.length} 个 id 全部命中 cities.json`);

    const ranked = [...cityRows].sort((a, b) => (b.tourism - a.tourism) || String(a.id).localeCompare(String(b.id)));
    const top = ranked.slice(0, EXPECT.guides);
    const topIds = new Set(top.map((c) => c.id));
    const missingTop = top.filter((c) => !guideIds.includes(c.id)).map((c) => `${c.id}(${c.tourism})`);
    const extraIds = guideIds.filter((id) => !topIds.has(id));
    const boundary = ranked.length > EXPECT.guides ? ranked[EXPECT.guides] : null;
    const last = top[top.length - 1];
    const boundaryNoTie = Boolean(boundary && last && last.tourism > boundary.tourism);
    check(GROUP.GUIDE, `攻略覆盖 tourism 前 ${EXPECT.guides} 城（边界无并列）`,
      missingTop.length === 0 && extraIds.length === 0 && boundaryNoTie,
      missingTop.length || extraIds.length
        ? `缺少：${listDetail(missingTop)}；多出：${listDetail(extraIds)}`
        : `第 ${EXPECT.guides} 名 ${last.id} ${last.tourism} 分，第 ${EXPECT.guides + 1} 名 ${boundary ? `${boundary.id} ${boundary.tourism} 分` : '—'}，${boundaryNoTie ? '边界无并列' : '边界存在并列'}`);
  } else {
    check(GROUP.GUIDE, 'guide-extra 的 id 均存在于 cities.json', false, 'cities.json 不可用，无法校验引用');
    check(GROUP.GUIDE, `攻略覆盖 tourism 前 ${EXPECT.guides} 城（边界无并列）`, false, 'cities.json 不可用，无法计算排名');
  }
}

// ============================== 四、跨文件一致性 ==============================

if (cities && provinces) {
  // 城市 → 省份（按 fullName 精确匹配）
  const provinceByFullName = new Map(provRows.map((p) => [p.fullName, p]));
  const orphanCities = cityRows
    .filter((c) => !provinceByFullName.has(c.province))
    .map((c) => `${c.id}: ${JSON.stringify(c.province)}`);
  check(GROUP.CROSS, 'city.province 均能在 provinces.json 的 fullName 中找到', orphanCities.length === 0,
    orphanCities.length
      ? `无法映射：${listDetail(orphanCities)}`
      : `${cityRows.length}/${cityRows.length} 城全部映射成功（按 fullName 精确匹配）`);

  // 省份 → 城市（双向覆盖）
  const cityProvinceSet = new Set(cityRows.map((c) => c.province));
  const unusedProvinces = provRows
    .filter((p) => !cityProvinceSet.has(p.fullName))
    .map((p) => `${p.id}(${p.fullName})`);
  const extraCityProvinces = [...cityProvinceSet].filter((name) => !provinceByFullName.has(name));
  check(GROUP.CROSS, '省份集合与城市 province 集合完全一致（双向覆盖）',
    unusedProvinces.length === 0 && extraCityProvinces.length === 0,
    unusedProvinces.length || extraCityProvinces.length
      ? `无城市引用的省：${listDetail(unusedProvinces)}；无对应省份的城市归属：${listDetail(extraCityProvinces)}`
      : `${provRows.length}/${provRows.length} 省均被城市引用，且无未知省份`);

  // adcode 前两位与省份归属
  const prefixByProvince = new Map();
  for (const c of cityRows) {
    if (!isNonEmptyStr(c.adcode) || c.adcode.length < 2) continue;
    if (!prefixByProvince.has(c.province)) prefixByProvince.set(c.province, new Set());
    prefixByProvince.get(c.province).add(c.adcode.slice(0, 2));
  }
  const multiPrefix = [...prefixByProvince.entries()]
    .filter(([, set]) => set.size !== 1)
    .map(([province, set]) => `${province}: ${[...set].join('/')}`);
  const prefixOwners = new Map();
  for (const [province, set] of prefixByProvince) {
    for (const prefix of set) {
      if (!prefixOwners.has(prefix)) prefixOwners.set(prefix, new Set());
      prefixOwners.get(prefix).add(province);
    }
  }
  const sharedPrefix = [...prefixOwners.entries()]
    .filter(([, set]) => set.size > 1)
    .map(([prefix, set]) => `${prefix}: ${[...set].join('/')}`);
  const missingPrefix = provRows.filter((p) => !prefixByProvince.has(p.fullName)).map((p) => p.id);
  check(GROUP.CROSS, 'adcode 前两位与省份归属一致（同省同前缀、各省前缀互不相同）',
    multiPrefix.length === 0 && sharedPrefix.length === 0 && missingPrefix.length === 0,
    multiPrefix.length || sharedPrefix.length || missingPrefix.length
      ? listDetail([...multiPrefix, ...sharedPrefix, ...missingPrefix.map((id) => `缺少省份 ${id}`)])
      : `${prefixByProvince.size} 个省级行政区各占一个唯一的 2 位前缀`);
} else {
  check(GROUP.CROSS, 'city.province → provinces.fullName 映射', false, 'cities.json 或 provinces.json 不可用，无法校验');
  check(GROUP.CROSS, '省份集合与城市 province 集合双向覆盖', false, 'cities.json 或 provinces.json 不可用，无法校验');
  check(GROUP.CROSS, 'adcode 前两位与省份归属一致', false, 'cities.json 或 provinces.json 不可用，无法校验');
}

// ============================== 五、附加质量检查 ==============================

if (provinces) {
  const dupShort = duplicates(provRows.map((p) => p.short));
  check(GROUP.EXTRA, '省份简称 short 唯一', dupShort.length === 0,
    dupShort.length ? listDetail(dupShort) : `${provRows.length} 个简称互不重复`);

  const dupColor = duplicates(provRows.map((p) => p.color));
  check(GROUP.EXTRA, '省份主题色 color 唯一', dupColor.length === 0,
    dupColor.length ? listDetail(dupColor) : `${provRows.length} 个色值互不重复`);

  const missingRegions = REGIONS.filter((r) => !provRows.some((p) => p.region === r));
  check(GROUP.EXTRA, '七大地理分区齐全', missingRegions.length === 0,
    missingRegions.length ? `缺少分区：${missingRegions.join('、')}` : REGIONS.join('、'));

  const contrastList = provRows
    .filter((p) => isNonEmptyStr(p.color) && /^#[0-9A-Fa-f]{6}$/.test(p.color))
    .map((p) => ({ id: p.id, name: p.name, color: p.color, ratio: contrastWithWhite(p.color) }));
  const lowContrast = contrastList
    .filter((x) => x.ratio < WHITE_TEXT_MIN_CONTRAST)
    .map((x) => `${x.name}(${x.color}) ${x.ratio.toFixed(2)}:1`);
  if (contrastList.length) {
    const sorted = [...contrastList].sort((a, b) => a.ratio - b.ratio);
    const lo = sorted[0];
    const hi = sorted[sorted.length - 1];
    check(GROUP.EXTRA, `省份主题色配白字对比度 ≥ ${WHITE_TEXT_MIN_CONTRAST}:1（WCAG AA）`,
      lowContrast.length === 0,
      lowContrast.length
        ? `不达标：${listDetail(lowContrast)}`
        : `最低 ${lo.name} ${lo.ratio.toFixed(2)}:1，最高 ${hi.name} ${hi.ratio.toFixed(2)}:1，${contrastList.length}/${contrastList.length} 省达标`);
  } else {
    check(GROUP.EXTRA, `省份主题色配白字对比度 ≥ ${WHITE_TEXT_MIN_CONTRAST}:1（WCAG AA）`, false, '没有可计算的有效色值');
  }
}

if (guideCities) {
  const badFoodCount = guideRows
    .filter(([, v]) => !Array.isArray(v.foodNotes) || v.foodNotes.length !== GUIDE_FOOD_COUNT)
    .map(([id, v]) => `${id}: ${Array.isArray(v.foodNotes) ? `${v.foodNotes.length} 条` : '非数组'}`);
  check(GROUP.EXTRA, `每城 foodNotes 恰好 ${GUIDE_FOOD_COUNT} 条（t2 契约）`, badFoodCount.length === 0,
    badFoodCount.length ? listDetail(badFoodCount) : `${guideRows.length}/${guideRows.length} 城均为 ${GUIDE_FOOD_COUNT} 条`);

  const dupFoodNames = [];
  for (const [id, v] of guideRows) {
    if (!Array.isArray(v.foodNotes)) continue;
    const d = duplicates(v.foodNotes.filter(isObj).map((f) => f.name));
    if (d.length) dupFoodNames.push(`${id}: ${d.join('、')}`);
  }
  check(GROUP.EXTRA, 'foodNotes 名称城内唯一', dupFoodNames.length === 0,
    dupFoodNames.length ? listDetail(dupFoodNames) : '所有城市的美食注记名称均无重复');

  const badTipsCount = guideRows
    .filter(([, v]) => !Array.isArray(v.tips) || v.tips.length !== GUIDE_TIP_COUNT)
    .map(([id, v]) => `${id}: ${Array.isArray(v.tips) ? `${v.tips.length} 条` : '非数组'}`);
  check(GROUP.EXTRA, `每城 tips 恰好 ${GUIDE_TIP_COUNT} 条（t2 契约）`, badTipsCount.length === 0,
    badTipsCount.length ? listDetail(badTipsCount) : `${guideRows.length}/${guideRows.length} 城均为 ${GUIDE_TIP_COUNT} 条`);

  const badRhythm = [];
  const dayCountDist = new Map();
  const itemCountDist = new Map();
  for (const [id, v] of guideRows) {
    if (!Array.isArray(v.itinerary) || v.itinerary.length === 0) {
      badRhythm.push(`${id}: 行程为空`);
      continue;
    }
    dayCountDist.set(v.itinerary.length, (dayCountDist.get(v.itinerary.length) || 0) + 1);
    if (v.itinerary.length < GUIDE_MIN_DAYS || v.itinerary.length > GUIDE_MAX_DAYS) {
      badRhythm.push(`${id}: ${v.itinerary.length} 天`);
    }
    v.itinerary.forEach((day, i) => {
      if (!isObj(day) || !Array.isArray(day.items) || day.items.length === 0) {
        badRhythm.push(`${id} 第${i + 1}天: items 为空`);
        return;
      }
      itemCountDist.set(day.items.length, (itemCountDist.get(day.items.length) || 0) + 1);
      if (day.items.length < GUIDE_MIN_ITEMS || day.items.length > GUIDE_MAX_ITEMS) {
        badRhythm.push(`${id} 第${i + 1}天: ${day.items.length} 项`);
      }
    });
  }
  check(GROUP.EXTRA, `每城行程 ${GUIDE_MIN_DAYS}–${GUIDE_MAX_DAYS} 天、每日 ${GUIDE_MIN_ITEMS}–${GUIDE_MAX_ITEMS} 项（t2 契约）`,
    badRhythm.length === 0,
    badRhythm.length
      ? listDetail(badRhythm)
      : `天数分布 ${distText(dayCountDist, ' 天')}；每日项数分布 ${distText(itemCountDist, ' 项')}`);

  if (cities) {
    const uncovered = [];
    let coveredCities = 0;
    for (const [id, v] of guideRows) {
      const city = cityRows.find((c) => c.id === id);
      if (!city || !Array.isArray(city.cuisine) || !Array.isArray(v.foodNotes)) continue;
      const names = v.foodNotes.filter(isObj).map((f) => f.name).filter(isNonEmptyStr);
      const missing = city.cuisine.filter(
        (dish) => isNonEmptyStr(dish) && !names.some((n) => n === dish || n.includes(dish) || dish.includes(n)),
      );
      if (missing.length) uncovered.push(`${id}: ${missing.join('、')}`);
      else coveredCities += 1;
    }
    check(GROUP.EXTRA, 'foodNotes 覆盖各城 cuisine 基础菜名（精确或包含）', uncovered.length === 0,
      uncovered.length ? listDetail(uncovered) : `${coveredCities}/${guideRows.length} 城全部覆盖`);
  }
}

// ============================== 六、输出报告 ==============================

const elapsedMs = Date.now() - startedMs;
const failedChecks = checks.filter((c) => !c.ok);
const passedCount = checks.length - failedChecks.length;
const groups = [...new Set(checks.map((c) => c.group))];

const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const timeText = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
}).format(startedAt);

const md = [];
md.push('# 「山河食帖」数据校验报告', '');
md.push('> 本报告由 `tests/validate-data.mjs` 自动生成。脚本零第三方依赖（仅用 Node 内置模块），只读 `data/` 下三个 JSON 并写出本报告，不修改任何数据文件。', '');
md.push('| 项目 | 内容 |', '| --- | --- |');
md.push(`| 生成时间 | ${cell(timeText)}（Asia/Shanghai） |`);
md.push(`| 运行环境 | Node ${process.version} · ${process.platform}/${process.arch} |`);
md.push('| 校验对象 | `data/cities.json`、`data/provinces.json`、`data/guide-extra.json` |');
md.push(`| 检查项 | ${checks.length} 项（通过 ${passedCount}，失败 ${failedChecks.length}） |`);
md.push(`| 校验耗时 | ${elapsedMs} ms |`, '');

md.push('## 结论', '');
if (failedChecks.length === 0) {
  md.push(`**✅ 通过** — ${checks.length} 项检查全部通过：337 城、31 个省级行政区与 30 城深度攻略数据完整且相互一致，可供下游页面与构建脚本使用。`);
} else {
  md.push(`**❌ 未通过** — 共 ${checks.length} 项检查，**${failedChecks.length} 项失败**。下游工作不应基于当前数据继续；请数据负责人修复后复跑本脚本（本次校验未修改任何数据）。`);
}
md.push('');

if (failedChecks.length) {
  md.push('### 失败明细', '', '| 分组 | 检查项 | 问题 |', '| --- | --- | --- |');
  for (const f of failedChecks) md.push(`| ${cell(f.group)} | ${cell(f.name)} | ${cell(f.detail)} |`);
  md.push('');
}

md.push('## 分组结果', '', '| 分组 | 通过 | 失败 | 状态 |', '| --- | ---: | ---: | :---: |');
for (const g of groups) {
  const gs = checks.filter((c) => c.group === g);
  const gf = gs.filter((c) => !c.ok).length;
  md.push(`| ${cell(g)} | ${gs.length - gf} | ${gf} | ${gf ? '❌ 失败' : '✅ 通过'} |`);
}
md.push('');

md.push('## 检查明细', '');
for (const g of groups) {
  md.push(`### ${g}`, '', '| # | 检查项 | 结果 | 证据 / 说明 |', '| ---: | --- | :---: | --- |');
  checks.filter((c) => c.group === g).forEach((c, i) => {
    md.push(`| ${i + 1} | ${cell(c.name)} | ${c.ok ? '✅ 通过' : '❌ 失败'} | ${cell(c.detail)} |`);
  });
  md.push('');
}

// ------------------------------ 数据概览 ------------------------------

md.push('## 数据概览', '');

if (cityRows.length) {
  const lats = cityRows.map((c) => c.lat).filter(isFiniteNum);
  const lons = cityRows.map((c) => c.lon).filter(isFiniteNum);
  const tours = cityRows.map((c) => c.tourism).filter(isFiniteNum);
  const avgTour = tours.length ? (tours.reduce((a, b) => a + b, 0) / tours.length).toFixed(1) : '—';
  const dayDist = countBy(cityRows, (c) => c.suggested_days);
  const cuisineLens = cityRows.map((c) => (Array.isArray(c.cuisine) ? c.cuisine.length : 0));
  const highlightLens = cityRows.map((c) => (Array.isArray(c.highlights) ? c.highlights.length : 0));
  const sum = (arr) => arr.reduce((a, b) => a + b, 0);
  md.push('### 城市数据', '');
  md.push(`- 城市总数：**${cityRows.length}**；覆盖省级行政区：**${new Set(cityRows.map((c) => c.province)).size}** 个。`);
  md.push(`- 纬度范围：${rangeText(lats)}；经度范围：${rangeText(lons)}，全部落在合法区间内。`);
  md.push(`- tourism 分值：${rangeText(tours)}，均值 ${avgTour}。`);
  md.push(`- suggested_days 分布：${distText(dayDist, ' 天')}。`);
  md.push(`- cuisine：共 ${sum(cuisineLens)} 条，每城 ${Math.min(...cuisineLens)}–${Math.max(...cuisineLens)} 条；highlights：共 ${sum(highlightLens)} 条，每城 ${Math.min(...highlightLens)}–${Math.max(...highlightLens)} 条。`);
  md.push('');
}

if (provRows.length) {
  const cityCountByProvince = countBy(cityRows, (c) => c.province);
  md.push('### 省份数据', '');
  md.push('| 分区 | 省份数 | 省份（城市数） | 小计城市数 |', '| --- | ---: | --- | ---: |');
  for (const r of REGIONS) {
    const ps = provRows.filter((p) => p.region === r);
    const total = ps.reduce((a, p) => a + (cityCountByProvince.get(p.fullName) || 0), 0);
    md.push(`| ${r} | ${ps.length} | ${cell(ps.map((p) => `${p.name}(${cityCountByProvince.get(p.fullName) || 0})`).join('、'))} | ${total} |`);
  }
  md.push('');
  const ratios = provRows
    .filter((p) => isNonEmptyStr(p.color) && /^#[0-9A-Fa-f]{6}$/.test(p.color))
    .map((p) => ({ name: p.name, ratio: contrastWithWhite(p.color) }))
    .sort((a, b) => a.ratio - b.ratio);
  if (ratios.length) {
    md.push(`- 白字对比度：最低 ${ratios[0].name} ${ratios[0].ratio.toFixed(2)}:1，最高 ${ratios[ratios.length - 1].name} ${ratios[ratios.length - 1].ratio.toFixed(2)}:1（要求 ≥ ${WHITE_TEXT_MIN_CONTRAST}:1）。`);
    md.push('');
  }
}

if (guideRows.length) {
  const coveredProvinces = new Set(
    guideRows
      .map(([id]) => (cityRows.find((c) => c.id === id) || {}).province)
      .filter(Boolean),
  );
  let totalDays = 0;
  let totalItems = 0;
  let totalFood = 0;
  let totalTips = 0;
  const dayCountDist = new Map();
  const itemCountDist = new Map();
  for (const [, v] of guideRows) {
    if (Array.isArray(v.itinerary)) {
      totalDays += v.itinerary.length;
      dayCountDist.set(v.itinerary.length, (dayCountDist.get(v.itinerary.length) || 0) + 1);
      for (const d of v.itinerary) {
        if (isObj(d) && Array.isArray(d.items)) {
          totalItems += d.items.length;
          itemCountDist.set(d.items.length, (itemCountDist.get(d.items.length) || 0) + 1);
        }
      }
    }
    if (Array.isArray(v.foodNotes)) totalFood += v.foodNotes.length;
    if (Array.isArray(v.tips)) totalTips += v.tips.length;
  }
  md.push('### 深度攻略数据', '');
  md.push(`- 覆盖城市：**${guideRows.length}** 城，占全部城市的 ${((guideRows.length / Math.max(cityRows.length, 1)) * 100).toFixed(1)}%；覆盖省级行政区：**${coveredProvinces.size}** 个。`);
  md.push(`- 行程：共 ${totalDays} 天（${distText(dayCountDist, ' 天')}），每日条目共 ${totalItems} 项（${distText(itemCountDist, ' 项')}）。`);
  md.push(`- 美食注记：${totalFood} 条（每城 ${GUIDE_FOOD_COUNT} 条）；贴士：${totalTips} 条（每城 ${GUIDE_TIP_COUNT} 条）。`);
  if (cityRows.length > EXPECT.guides) {
    const ranked = [...cityRows].sort((a, b) => (b.tourism - a.tourism) || String(a.id).localeCompare(String(b.id)));
    const last = ranked[EXPECT.guides - 1];
    const next = ranked[EXPECT.guides];
    const tieText = next.tourism < last.tourism ? '边界无并列' : '边界存在并列';
    md.push(`- tourism 排名：覆盖前 ${EXPECT.guides} 名（分值 ${last.tourism}–${ranked[0].tourism} 分；第 ${EXPECT.guides} 名 ${last.id} ${last.tourism} 分，第 ${EXPECT.guides + 1} 名 ${next.id} ${next.tourism} 分，${tieText}）。`);
  }
  md.push('');
}

md.push('## 校验口径说明', '');
md.push('- **城市**：`cities.json` 的 `cities` 必须为 337 条对象；15 个必填字段齐全且类型正确；`id` 全局唯一；`lat ∈ [-90, 90]`、`lon ∈ [-180, 180]`（并附加中国大致范围防呆）；`cuisine`、`highlights`、`tags`、`poi_keywords` 均为非空字符串数组；`suggested_days` 为正整数；`tourism` 为 0–100 的数值；`adcode` 为 6 位数字。');
md.push('- **省份**：`provinces.json` 的 `provinces` 必须为 31 条对象；8 个字段齐全且为非空字符串；`id`、`name`、`fullName` 唯一；`region ∈ {华北, 东北, 华东, 华中, 华南, 西南, 西北}`；`color` 为 `#RRGGBB`；每个省至少被 1 个城市的 `province` 字段引用。');
md.push('- **省份映射**：以 `provinces.json` 的 `fullName`（官方全称，如「北京市」）与 `cities.json` 的 `province` 精确匹配；要求城市→省份、省份→城市两个方向均无遗漏、无多余。');
md.push('- **深度攻略**：`guide-extra.json` 的 `cities` 必须为 30 个键的对象；每个键都能在 `cities.json` 找到；`hook` 非空；`itinerary`、`foodNotes`、`tips` 均为非空数组，行程每日含非空 `title` 与非空字符串 `items`，美食注记含非空 `name` 与 `note`。');
md.push('- **附加质量检查**（t2 依赖契约）：30 城恰为 `tourism` 前 30 名且边界无并列；每城行程 2–3 天、每日 3–4 项；每城 4 条美食注记、3 条贴士；美食注记覆盖该城 `cuisine` 基础菜名（精确或包含）；省份简称与主题色唯一、七大分区齐全、主题色配白字对比度 ≥ 4.5:1；`adcode` 前两位与省份归属一致。');
md.push('- 任一检查失败即整体失败（退出码 1）；所有失败项都会在「失败明细」中列出（样本过多时截断显示）。');
md.push('');

md.push('## 复跑方式', '');
md.push('在 `shanhe-travel` 目录下执行（任意工作目录均可，脚本按自身位置解析路径）：', '');
md.push('```powershell', 'node tests/validate-data.mjs', '```', '');
md.push('退出码 `0` 表示全部通过，`1` 表示存在失败项；无论通过与否都会重新生成本报告 `tests/data-report.md`。', '');

fs.writeFileSync(REPORT_FILE, `${md.join('\n')}`, 'utf8');

// ------------------------------ 控制台摘要 ------------------------------

console.log('山河食帖 · 数据校验');
for (const g of groups) {
  const gs = checks.filter((c) => c.group === g);
  const gf = gs.filter((c) => !c.ok).length;
  console.log(`  [${gf ? 'FAIL' : 'PASS'}] ${g}：${gs.length - gf}/${gs.length}`);
}
console.log(`结果：${failedChecks.length ? '未通过' : '全部通过'}（通过 ${passedCount}/${checks.length}，失败 ${failedChecks.length}）`);
for (const f of failedChecks) console.error(`  ✗ [${f.group}] ${f.name} — ${f.detail}`);
console.log(`报告已写出：${REPORT_FILE}`);
process.exitCode = failedChecks.length ? 1 : 0;
