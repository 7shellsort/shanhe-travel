/*!
 * 山河食帖 · 省市攻略浏览模块 (browse.js)
 * ------------------------------------------------------------------
 * 独立挂载到 #browseView，不修改、不依赖 tour-weather 底座的 app.js / style.css。
 * 可选全局依赖：window.Fuse（模糊搜索）、window.lucide（图标）；缺失时自动降级。
 * 数据：data/cities.json（必需）、data/provinces.json（可选，缺省用内置 31 省元数据）、
 *       data/guide-extra.json（可选，缺省时按城市亮点自动生成行程）。
 * 对外接口：window.BrowseApp = { openCity, openProvince, goHome, refresh }
 * 收藏：localStorage key = shanheFavoritesV1（城市 id 字符串数组）
 */
(function () {
  'use strict';

  /* ======================================================================
   * 1. 常量与内置降级数据
   * ==================================================================== */
  var MOUNT_ID = 'browseView';
  var FAV_KEY = 'shanheFavoritesV1';
  var WEATHER_TTL = 10 * 60 * 1000;   // 实时天气内存缓存 10 分钟
  var WEATHER_TIMEOUT = 9000;         // Open-Meteo 请求超时
  var PAGE_SIZE = 18;                 // 首屏卡片数
  var MORE_SIZE = 24;                 // 每次「展开更多」追加的卡片数

  var REGIONS = ['华北', '东北', '华东', '华中', '华南', '西南', '西北'];
  var REGION_BLURBS = {
    '华北': '长城内外，古都风华',
    '东北': '林海雪原，关东风情',
    '华东': '江南烟雨，山海相逢',
    '华中': '中原腹地，江湖交汇',
    '华南': '岭南海风，四季常青',
    '西南': '雪山秘境，烟火人间',
    '西北': '大漠长河，丝路千年'
  };
  var WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  var HOT_SEARCHES = ['海岛', '冰雪', '古镇', '火锅', '亲子'];

  /* 内置 31 省元数据：provinces.json 缺失或不完整时兜底（顺序即卡片展示顺序） */
  var PROVINCE_FALLBACK = [
    { name: '北京市', short: '京', region: '华北', color: '#A8322D' },
    { name: '天津市', short: '津', region: '华北', color: '#8C5A3C' },
    { name: '河北省', short: '冀', region: '华北', color: '#A0672F' },
    { name: '山西省', short: '晋', region: '华北', color: '#9A6B2F' },
    { name: '内蒙古自治区', short: '蒙', region: '华北', color: '#4E7C59' },
    { name: '辽宁省', short: '辽', region: '东北', color: '#3E6F82' },
    { name: '吉林省', short: '吉', region: '东北', color: '#4C6E86' },
    { name: '黑龙江省', short: '黑', region: '东北', color: '#3A5A7A' },
    { name: '上海市', short: '沪', region: '华东', color: '#A64B5E' },
    { name: '江苏省', short: '苏', region: '华东', color: '#567A5A' },
    { name: '浙江省', short: '浙', region: '华东', color: '#2E6E5B' },
    { name: '安徽省', short: '皖', region: '华东', color: '#6A7A46' },
    { name: '福建省', short: '闽', region: '华东', color: '#B26A3A' },
    { name: '江西省', short: '赣', region: '华东', color: '#765A8A' },
    { name: '山东省', short: '鲁', region: '华东', color: '#3C6A88' },
    { name: '河南省', short: '豫', region: '华中', color: '#9A5A34' },
    { name: '湖北省', short: '鄂', region: '华中', color: '#4B7A68' },
    { name: '湖南省', short: '湘', region: '华中', color: '#B0543E' },
    { name: '广东省', short: '粤', region: '华南', color: '#AE6A2E' },
    { name: '广西壮族自治区', short: '桂', region: '华南', color: '#4F8A6B' },
    { name: '海南省', short: '琼', region: '华南', color: '#2C7E8C' },
    { name: '重庆市', short: '渝', region: '西南', color: '#A84A3A' },
    { name: '四川省', short: '川', region: '西南', color: '#7C5A3C' },
    { name: '贵州省', short: '黔', region: '西南', color: '#57796A' },
    { name: '云南省', short: '滇', region: '西南', color: '#B07A38' },
    { name: '西藏自治区', short: '藏', region: '西南', color: '#5A6FA0' },
    { name: '陕西省', short: '陕', region: '西北', color: '#8A5A3A' },
    { name: '甘肃省', short: '甘', region: '西北', color: '#B07A4A' },
    { name: '青海省', short: '青', region: '西北', color: '#3E7A8A' },
    { name: '宁夏回族自治区', short: '宁', region: '西北', color: '#9A7A48' },
    { name: '新疆维吾尔自治区', short: '新', region: '西北', color: '#4F8A5A' }
  ];

  /* 分类定义：顺序即筛选条顺序 */
  var CATEGORY_DEFS = [
    { key: 'all', label: '全部', icon: 'compass' },
    { key: 'season', label: '当季', icon: 'leaf' },
    { key: 'food', label: '美食', icon: 'utensils' },
    { key: 'nature', label: '山水', icon: 'mountain' },
    { key: 'culture', label: '人文', icon: 'landmark' },
    { key: 'ancient', label: '古镇', icon: 'castle' },
    { key: 'island', label: '海岛', icon: 'waves' },
    { key: 'ice', label: '冰雪', icon: 'snowflake' },
    { key: 'warm', label: '避寒', icon: 'sun' },
    { key: 'family', label: '亲子', icon: 'baby' },
    { key: 'roadtrip', label: '自驾', icon: 'car' },
    { key: 'slow', label: '慢游', icon: 'coffee' },
    { key: 'photo', label: '摄影', icon: 'camera' },
    { key: 'hike', label: '徒步', icon: 'footprints' },
    { key: 'plateau', label: '高原', icon: 'mountain-snow' },
    { key: 'favorites', label: '收藏', icon: 'heart' }
  ];

  /* 分类文案（标题 / 副标题） */
  var CATEGORY_META = {
    food: { title: '食帖精选 · 美食之城', sub: '为了这一口，也值得专程去一趟的地方' },
    nature: { title: '山水之间', sub: '名山大川、湖泊草原与峡谷瀑布，把眼睛交给风景' },
    culture: { title: '人文之旅', sub: '古都、世遗、石窟与名人故里，读一读土地的故事' },
    ancient: { title: '古镇古城', sub: '青石板、老城墙与枕水人家，把脚步放慢一点' },
    island: { title: '海岛与海滨', sub: '吹海风、踩沙滩、看日出，把夏天和冬天都交给海' },
    ice: { title: '冰雪奇缘', sub: '冰雕、雾凇、滑雪与雪原，去北方赴一场冬日之约' },
    warm: { title: '避寒暖冬', sub: '当北方飘雪，这里依旧温暖如春' },
    family: { title: '亲子出游', sub: '主题乐园、动物园、海洋馆与科技馆，大人小孩都尽兴' },
    roadtrip: { title: '自驾在路上', sub: '草原、大漠、峡谷与天路，方向盘在手，风景在窗外' },
    slow: { title: '慢游时光', sub: '古城、茶香、湖光与温泉，住下来，慢慢逛' },
    photo: { title: '摄影取景地', sub: '日出云海、古城夜色与花海草原，随手一拍都是大片' },
    hike: { title: '徒步山野', sub: '登名山、穿峡谷、走森林，用双脚丈量山河' },
    plateau: { title: '高原秘境', sub: '雪山、圣湖与藏地风情，去离天空更近的地方' },
    favorites: { title: '我的收藏', sub: '你心动过的城市，都收在这本食帖里' }
  };

  /* 分类规则：按 tags / 季节 / 亮点 / 少量编辑精选名单映射
     （城市 tags 里含部分全省通用标签，如辽宁全境带「海滨」，所以海岛改用季节 + 精选名单） */
  var ISLAND_NAMES = ['三亚', '三沙', '儋州', '海口', '北海', '厦门', '舟山', '大连', '青岛', '秦皇岛', '威海', '烟台', '日照', '珠海', '深圳', '汕头', '湛江', '阳江', '茂名', '惠州', '汕尾', '福州', '泉州', '漳州', '温州', '台州', '宁波', '连云港', '防城港', '钦州', '葫芦岛', '营口'];
  var FAMILY_RE = /动物园|海洋馆|海洋世界|海洋公园|极地馆|极地海洋|迪士尼|环球影城|欢乐谷|方特|长隆|主题乐园|游乐园|科技馆|水族馆|大熊猫|熊猫基地|熊猫繁育|恐龙|马戏|水上乐园|植物园|度假区|海滨浴场/;

  var CATEGORY_RULES = {
    food: { tags: ['美食', '夜市', '小吃', '茶文化', '啤酒', '火锅', '早茶', '牛肉面', '海鲜', '烧烤'] },
    nature: { tags: ['山水', '名山', '湖景', '湖泊', '江湖', '江河', '峡谷', '瀑布', '奇峰', '喀斯特', '云海', '森林', '竹筏', '泉水', '雪山', '草原', '沙漠', '大漠', '丹霞', '梯田', '湿地'] },
    culture: { tags: ['历史', '人文', '历史人文', '古都', '古城', '古建', '世界遗产', '藏文化', '纳西文化', '中原文化', '宋文化', '西夏', '丝路', '名人故里', '石窟', '长城', '雄关', '名楼', '大佛', '故宫', '皇家园林', '园林', '博物馆', '古厝', '圣城'] },
    ancient: { tags: ['古镇', '古城', '古都', '水乡', '古厝'], names: ['杭州', '扬州', '景德镇', '潮州'] },
    island: { tags: ['海岛'], seasons: [/海滨|海岛/], names: ISLAND_NAMES },
    ice: { tags: ['冰雪', '雪山', '雾凇', '冰雕', '滑雪'], seasons: [/冰雪|雾凇|滑雪/], names: ['哈尔滨', '长春', '吉林', '牡丹江', '大兴安岭', '呼伦贝尔', '阿勒泰', '乌鲁木齐', '张家口'] },
    family: { tags: ['熊猫', '亲子', '乐园', '主题乐园', '动物', '海洋', '科技', '度假'], highlights: FAMILY_RE, names: ['北京', '上海', '天津', '广州', '深圳', '珠海', '佛山', '成都', '重庆', '西安', '杭州', '苏州', '南京', '无锡', '常州', '武汉', '长沙', '郑州', '青岛', '大连', '沈阳', '哈尔滨', '厦门', '三亚', '海口', '宁波', '济南'] },
    roadtrip: { tags: ['草原', '大漠', '沙漠', '峡谷', '戈壁', '绿洲', '环湖', '公路', '自驾', '丝路', '西域'], provinces: ['新疆维吾尔自治区', '西藏自治区', '青海省', '甘肃省', '内蒙古自治区', '宁夏回族自治区'] },
    slow: { tags: ['慢生活', '休闲', '度假', '温泉', '文艺', '小清新', '茶文化', '古镇', '古城', '水乡', '洱海', '春城', '花市', '江南', '湖景', '避暑', '赏花', '湿地', '古厝', '纳西文化'], names: ['苏州', '扬州', '无锡', '南京', '成都', '大理', '丽江', '昆明', '杭州', '厦门', '青岛', '三亚', '桂林', '北海', '珠海', '威海', '绍兴', '泉州', '福州', '潮州', '景德镇', '黄山', '贵阳', '西宁'] },
    photo: { tags: ['摄影', '日出', '夜景', '云海', '樱花', '桃花', '牡丹', '赏花', '花市', '梯田', '丹霞', '雪山', '草原', '大漠', '沙漠', '古城', '古镇', '水乡', '欧式', '欧式建筑', '俄式建筑', '小清新', '文艺', '江南', '湖景', '海岛', '丝路', '西域', '喀斯特', '峡谷', '瀑布', '星空', '雾凇', '红叶', '银杏'] },
    hike: { tags: ['徒步', '登山', '雪山', '峡谷', '森林', '奇峰', '云海', '喀斯特', '瀑布', '长城', '雄关', '天池', '梯田'], names: ['黄山', '张家界', '恩施', '林芝', '乐山', '泰安', '迪庆', '阿坝', '甘孜', '丽江', '大理', '桂林', '宜昌', '上饶', '九江', '南平', '渭南', '十堰', '宝鸡', '鹰潭', '萍乡', '池州', '忻州', '怒江', '陇南', '甘南'] },
    plateau: { tags: ['高原', '雪山', '藏文化', '圣城'] }
  };
  var WARM_NAMES = ['攀枝花'];

  /* WMO 天气代码 → [中文描述, lucide 图标名] */
  var WMO = {
    0: ['晴', 'sun'], 1: ['大致晴朗', 'cloud-sun'], 2: ['多云', 'cloud-sun'], 3: ['阴', 'cloud'],
    45: ['雾', 'cloud-fog'], 48: ['雾凇', 'cloud-fog'],
    51: ['小毛毛雨', 'cloud-rain'], 53: ['毛毛雨', 'cloud-rain'], 55: ['浓毛毛雨', 'cloud-rain'],
    56: ['冻毛毛雨', 'cloud-rain'], 57: ['冻毛毛雨', 'cloud-rain'],
    61: ['小雨', 'cloud-rain'], 63: ['中雨', 'cloud-rain'], 65: ['大雨', 'cloud-rain'],
    66: ['冻雨', 'cloud-rain'], 67: ['冻雨', 'cloud-rain'],
    71: ['小雪', 'cloud-snow'], 73: ['中雪', 'cloud-snow'], 75: ['大雪', 'cloud-snow'], 77: ['雪粒', 'cloud-snow'],
    80: ['阵雨', 'cloud-rain'], 81: ['阵雨', 'cloud-rain'], 82: ['强阵雨', 'cloud-rain'],
    85: ['阵雪', 'cloud-snow'], 86: ['阵雪', 'cloud-snow'],
    95: ['雷阵雨', 'cloud-lightning'], 96: ['雷阵雨伴冰雹', 'cloud-lightning'], 99: ['雷阵雨伴冰雹', 'cloud-lightning']
  };

  /* 无 lucide 时的内置 SVG 兜底（取 lucide 同源路径，ISC 许可） */
  var FALLBACK_SVG = {
    'search': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    'shuffle': '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/>',
    'heart': '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    'x': '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'copy': '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    'check': '<path d="M20 6 9 17l-5-5"/>',
    'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    'star': '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
    'map-pin': '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    'calendar-days': '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/>',
    'cloud': '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
    'sun': '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    'wind': '<path d="M12.8 19.6A2 2 0 1 0 14 16H2"/><path d="M17.5 8a2.5 2.5 0 1 1 2 4H2"/><path d="M9.8 4.4A2 2 0 1 1 11 8H2"/>',
    'droplets': '<path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z"/><path d="M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97"/>',
    'cloud-rain': '<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 14v6"/><path d="M8 14v6"/><path d="M12 16v6"/>',
    'cloud-snow': '<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M8 15h.01"/><path d="M8 19h.01"/><path d="M12 17h.01"/><path d="M12 21h.01"/><path d="M16 15h.01"/><path d="M16 19h.01"/>',
    'cloud-fog': '<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 17H7"/><path d="M17 21H9"/>',
    'cloud-sun': '<path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
    'cloud-lightning': '<path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973"/><path d="m13 12-3 5h4l-3 5"/>',
    'info': '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    'leaf': '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
    'snowflake': '<path d="m10 20-1.25-2.5L6 18"/><path d="M10 4 8.75 6.5 6 6"/><path d="m14 20 1.25-2.5L18 18"/><path d="m14 4 1.25 2.5L18 6"/><path d="m17 21-3-6h-4"/><path d="m17 3-3 6 1.5 3"/><path d="M2 12h6.5L10 9"/><path d="m20 10-1.5 2 1.5 2"/><path d="M22 12h-6.5L14 15"/><path d="m4 10 1.5 2L4 14"/><path d="m7 21 3-6-1.5-3"/><path d="m7 3 3 6h4"/>',
    'utensils': '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    'mountain': '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
    'landmark': '<path d="M10 18v-7"/><path d="M11.12 2.198a2 2 0 0 1 1.76.006l7.866 3.847c.476.233.31.949-.22.949H3.474c-.53 0-.695-.716-.22-.949z"/><path d="M14 18v-7"/><path d="M18 18v-7"/><path d="M3 22h18"/><path d="M6 18v-7"/>',
    'castle': '<path d="M10 5V3"/><path d="M14 5V3"/><path d="M15 21v-3a3 3 0 0 0-6 0v3"/><path d="M18 3v8"/><path d="M18 5h4"/><path d="M6 3v8"/><path d="M6 5H2"/><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/>',
    'waves': '<path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>',
    'compass': '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"/>',
    'mountain-snow': '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/><path d="M4.14 15.08c2.62-1.57 5.24-1.43 7.86.42 2.74 1.94 5.49 2 8.23.19"/>',
    'route': '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    'wheat': '<path d="M2 22 16 8"/><path d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/><path d="M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/><path d="M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/>',
    'flower-2': '<path d="M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1"/><circle cx="12" cy="8" r="2"/><path d="M12 10v12"/><path d="M12 22c4 0 5-3 5-3-2 0-5 1-5 3Z"/><path d="M12 22c-4 0-5-3-5-3 2 0 5 1 5 3Z"/>'
  };
  var FALLBACK_GLYPH = {
    'baby': '🎠', 'car': '🚗', 'coffee': '🍵', 'camera': '📷', 'footprints': '🥾', 'thermometer': '🌡️', 'cloud-off': '☁️', 'sparkles': '✨', 'compass': '🧭'
  };

  /* ======================================================================
   * 2. 模块状态
   * ==================================================================== */
  var root = null;            // #browseView
  var appEl = null;           // .sh-app
  var stageEl = null;         // #shStage
  var chipsEl = null;         // #shChips
  var statsEl = null;         // #shStats
  var dateEl = null;          // #shDate
  var searchInput = null;     // #shSearchInput
  var clearBtn = null;        // #shSearchClear
  var drawerRoot = null;      // #shDrawerRoot
  var drawerContent = null;   // #shDrawerContent
  var drawerPanel = null;     // #shDrawer
  var toastEl = null;         // #shToast

  var state = { view: 'home', category: 'all', provinceKey: null, query: '', limit: PAGE_SIZE, detailCityId: null };

  var cities = [];
  var cityById = {};
  var provinces = [];         // 归一化后的 31 省
  var provinceByKey = {};     // key/id/name/fullName/short → province
  var guide = {};             // cityId → {hook, itinerary, foodNotes, tips}
  var favorites = [];         // 收藏的城市 id（添加顺序）
  var favSet = {};
  var catCounts = {};         // 各分类命中数量
  var fuse = null;            // Fuse 实例（无 window.Fuse 时为 null）
  var fuseWarned = false;
  var dataStatus = 'idle';    // idle | loading | ready | error
  var loadError = '';
  var loadSeq = 0;
  var ready = false;
  var pendingOpen = null;     // 数据未就绪时暂存的 openCity/openProvince 请求
  var weatherCache = {};      // cityId → {ts, data}
  var weatherAbort = null;
  var lastRandomId = null;
  var lastFocus = null;
  var searchTimer = null;
  var toastTimer = null;
  var closeTimer = null;
  var scrollLockPad = '';
  var reducedMotion = false;

  /* ======================================================================
   * 3. 小工具
   * ==================================================================== */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function toNum(v) { var n = typeof v === 'number' ? v : parseFloat(v); return isFinite(n) ? n : null; }
  function clampInt(v, lo, hi, def) { var n = parseInt(v, 10); if (!isFinite(n)) n = def; return Math.max(lo, Math.min(hi, n)); }
  function strArr(v) {
    if (!Array.isArray(v)) return [];
    var out = [];
    v.forEach(function (x) { if (x != null && String(x).trim()) out.push(String(x).trim()); });
    return out;
  }
  function hasLucide() { return !!(window.lucide && typeof window.lucide.createIcons === 'function'); }
  function hasFuse() { return typeof window.Fuse === 'function'; }

  /* 图标：有 lucide 用 lucide，否则用内置 SVG / 字符兜底 */
  function ic(name, cls) {
    var c = cls ? ' ' + cls : '';
    if (hasLucide()) return '<i data-lucide="' + name + '" class="sh-ico' + c + '" aria-hidden="true"></i>';
    if (FALLBACK_SVG[name]) {
      return '<svg class="sh-ico sh-ico-svg' + c + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + FALLBACK_SVG[name] + '</svg>';
    }
    return '<span class="sh-ico sh-ico-glyph' + c + '" aria-hidden="true">' + (FALLBACK_GLYPH[name] || '◆') + '</span>';
  }
  function refreshIcons() {
    if (!hasLucide()) return;
    try { window.lucide.createIcons(); } catch (e) { /* 图标失败不影响功能 */ }
  }

  /* 十六进制颜色 → rgba（省色用于 CSS 变量，先校验再输出，避免样式注入） */
  function parseHex(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length === 8) h = h.slice(0, 6);
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgba(hex, a) {
    var c = parseHex(hex) || parseHex('#1e4d3e');
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function safeColor(c, fb) { return /^#[0-9a-fA-F]{6}$/.test(String(c || '').trim()) ? String(c).trim() : fb; }
  function provStyle(p) {
    var col = p.color;
    return '--sh-pc:' + col + ';--sh-pc-06:' + rgba(col, 0.06) + ';--sh-pc-12:' + rgba(col, 0.12) + ';--sh-pc-20:' + rgba(col, 0.2) + ';--sh-pc-30:' + rgba(col, 0.32) + ';--sh-pc-60:' + rgba(col, 0.62);
  }

  /* 季节 / 月份解析：支持 "4-5月、9-10月（秋高气爽）"、"12-次年2月（冰雪）"、"10-次年4月"、"全年（3-5月最佳）" */
  function monthSet(season) {
    var s = String(season || ''), out = {};
    if (/全年/.test(s)) { for (var m = 1; m <= 12; m++) out[m] = true; return out; }
    var re = /(\d{1,2})\s*月?\s*(?:[-–—~至]\s*(次年)?\s*(\d{1,2})\s*月?)?/g, mt;
    while ((mt = re.exec(s))) {
      var a = parseInt(mt[1], 10);
      if (a < 1 || a > 12) continue;
      if (mt[3] != null) {
        var b = parseInt(mt[3], 10);
        if (b < 1 || b > 12) continue;
        if (mt[2] || b < a) {           // 跨年区间：12-次年2月 / 11-4月
          var x = a, guard = 0;
          while (guard++ < 12) { out[x] = true; if (x === b) break; x = x % 12 + 1; }
        } else {
          for (var y = a; y <= b; y++) out[y] = true;
        }
      } else {
        out[a] = true;
      }
    }
    return out;
  }
  function monthOf(c) { return (c.months && c.months[currentMonth()]) ? true : false; }
  function currentMonth() { return new Date().getMonth() + 1; }
  function seasonName(m) { return (m >= 3 && m <= 5) ? '春季' : (m >= 6 && m <= 8) ? '夏季' : (m >= 9 && m <= 11) ? '秋季' : '冬季'; }
  function seasonIcon(m) { return (m >= 3 && m <= 5) ? 'flower-2' : (m >= 6 && m <= 8) ? 'sun' : (m >= 9 && m <= 11) ? 'wheat' : 'snowflake'; }

  /* ======================================================================
   * 4. 数据加载与归一化
   * ==================================================================== */
  function fetchJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' · HTTP ' + r.status);
      return r.json();
    });
  }

  function normCity(raw) {
    if (!raw || raw.id == null || !raw.name) return null;
    var t = toNum(raw.tourism);
    return {
      id: String(raw.id),
      name: String(raw.name),
      province: String(raw.province || ''),
      lat: toNum(raw.lat),
      lon: toNum(raw.lon),
      intro: String(raw.intro || ''),
      best_season: String(raw.best_season || ''),
      suggested_days: clampInt(raw.suggested_days, 1, 15, 3),
      cuisine: strArr(raw.cuisine),
      highlights: strArr(raw.highlights),
      tags: strArr(raw.tags),
      tourism: t == null ? 0 : Math.round(t),
      hasScore: t != null,
      months: monthSet(raw.best_season)
    };
  }

  function normExtra(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var out = { hook: '', itinerary: [], foodNotes: [], tips: [] };
    if (typeof raw.hook === 'string') out.hook = raw.hook.trim();
    if (Array.isArray(raw.itinerary)) {
      raw.itinerary.forEach(function (d) {
        if (!d || typeof d !== 'object') return;
        var items = strArr(d.items);
        var title = d.title == null ? '' : String(d.title).trim();
        if (title || items.length) out.itinerary.push({ title: title, items: items });
      });
    }
    if (Array.isArray(raw.foodNotes)) {
      raw.foodNotes.forEach(function (f) {
        if (!f || typeof f !== 'object') return;
        var name = f.name == null ? '' : String(f.name).trim();
        var note = f.note == null ? '' : String(f.note).trim();
        if (name || note) out.foodNotes.push({ name: name, note: note });
      });
    }
    out.tips = strArr(raw.tips);
    if (!out.hook && !out.itinerary.length && !out.foodNotes.length && !out.tips.length) return null;
    return out;
  }

  /* 省份名去掉行政后缀，便于 openProvince('浙江') 这类调用 */
  function stripProvSuffix(s) {
    return String(s || '').replace(/(壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|省|市)$/g, '');
  }

  function buildProvinces(rawProvinces, cityList) {
    /* 1) 先按城市数据统计出真实存在的省级行政区（保持 cities.json 中的顺序） */
    var order = [], count = {}, citiesByProv = {};
    cityList.forEach(function (c) {
      var k = c.province || '未分区';
      if (!count[k]) { order.push(k); count[k] = 0; citiesByProv[k] = []; }
      count[k]++; citiesByProv[k].push(c);
    });

    /* 2) provinces.json 归一化并按多组键建立索引 */
    var loaded = [];
    (rawProvinces || []).forEach(function (p) {
      if (!p || typeof p !== 'object') return;
      loaded.push({
        id: p.id == null ? '' : String(p.id),
        name: p.name == null ? '' : String(p.name).trim(),
        fullName: p.fullName == null ? '' : String(p.fullName).trim(),
        short: p.short == null ? '' : String(p.short).trim().slice(0, 2),
        region: REGIONS.indexOf(p.region) >= 0 ? p.region : '',
        color: /^#[0-9a-fA-F]{6}$/.test(String(p.color || '').trim()) ? String(p.color).trim() : '',
        intro: typeof p.intro === 'string' ? p.intro.trim() : '',
        best: typeof p.best === 'string' ? p.best.trim() : ''
      });
    });
    function findLoaded(fb) {
      var cands = [fb.name, stripProvSuffix(fb.name), fb.short];
      for (var i = 0; i < loaded.length; i++) {
        var p = loaded[i];
        var keys = [p.name, p.fullName, stripProvSuffix(p.name), stripProvSuffix(p.fullName), p.id, p.short];
        for (var j = 0; j < cands.length; j++) {
          if (cands[j] && keys.indexOf(cands[j]) >= 0) return p;
        }
      }
      return null;
    }

    /* 3) 以 31 省内置表为骨架合并：只保留城市数据里真实存在的省份 */
    var out = [], usedKeys = {};
    PROVINCE_FALLBACK.forEach(function (fb) {
      if (!count[fb.name] || usedKeys[fb.name]) return;
      var p = findLoaded(fb);
      var n = count[fb.name];
      out.push({
        key: fb.name,
        id: (p && p.id) || fb.name,
        name: (p && p.name) || fb.name,
        fullName: (p && p.fullName) || fb.name,
        short: (p && p.short) || fb.short,
        region: (p && p.region) || fb.region,
        color: safeColor(p && p.color, fb.color),
        intro: (p && p.intro) || (REGION_BLURBS[fb.region] || '') + '，共收录 ' + n + ' 个旅行目的地，点击查看省内城市攻略。',
        best: (p && p.best) || '',
        cities: citiesByProv[fb.name].slice()
      });
      usedKeys[fb.name] = true;
    });
    /* 4) 兜底：cities.json 里出现但内置表没有的省份名，也不丢城市 */
    order.forEach(function (k) {
      if (usedKeys[k]) return;
      var nm = stripProvSuffix(k) || k;
      out.push({
        key: k, id: k, name: nm, fullName: k, short: nm.charAt(0), region: '其他',
        color: '#567A5A', intro: '共收录 ' + count[k] + ' 个旅行目的地，点击查看省内城市攻略。', best: '',
        cities: citiesByProv[k].slice()
      });
      usedKeys[k] = true;
    });

    /* 5) 城市按旅游分排序；建立多键索引 */
    var byKey = {};
    out.forEach(function (p) {
      p.cities.sort(byTourism);
      [p.key, p.id, p.name, p.fullName, p.short, stripProvSuffix(p.name), stripProvSuffix(p.fullName)].forEach(function (k) {
        if (k && !byKey[k]) byKey[k] = p;
      });
    });
    return { list: out, byKey: byKey };
  }

  function byTourism(a, b) {
    return (b.tourism - a.tourism) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  }

  /* Fuse.js 索引配置（权重：城市名 > 标签 > 省份 > 美食/亮点 > 简介/季节） */
  var FUSE_OPTIONS = {
    keys: [
      { name: 'name', weight: 0.46 },
      { name: 'province', weight: 0.12 },
      { name: 'tags', weight: 0.16 },
      { name: 'cuisine', weight: 0.09 },
      { name: 'highlights', weight: 0.09 },
      { name: 'intro', weight: 0.05 },
      { name: 'best_season', weight: 0.03 }
    ],
    threshold: 0.34,
    ignoreLocation: true,
    minMatchCharLength: 1,
    shouldSort: true,
    includeScore: true
  };
  function buildFuse() {
    if (!hasFuse()) return null;
    try { return new window.Fuse(cities, FUSE_OPTIONS); } catch (e) { return null; }
  }

  function applyData(rawCities, rawProvinces, rawGuide) {
    var list = [], map = {};
    rawCities.forEach(function (raw) {
      var c = normCity(raw);
      if (!c || map[c.id]) return;
      list.push(c); map[c.id] = c;
    });
    cities = list; cityById = map;

    var built = buildProvinces(rawProvinces, cities);
    provinces = built.list; provinceByKey = built.byKey;

    guide = {};
    var g = rawGuide && rawGuide.cities && typeof rawGuide.cities === 'object' ? rawGuide.cities : {};
    Object.keys(g).forEach(function (id) {
      if (!cityById[id]) return;
      var ex = normExtra(g[id]);
      if (ex) guide[id] = ex;
    });

    /* Fuse 索引：window.Fuse 存在时构建；失败则退回包含匹配 */
    fuse = buildFuse();

    /* 收藏只保留仍存在的城市 */
    favorites = favorites.filter(function (id) { return !!cityById[id]; });
    favSet = {};
    favorites.forEach(function (id) { favSet[id] = true; });

    computeCatCounts();
  }

  function loadAll() {
    var seq = ++loadSeq;
    dataStatus = 'loading';
    loadError = '';
    renderStage();
    return fetchJson('data/cities.json').then(function (res) {
      if (seq !== loadSeq) return false;
      var list = res && Array.isArray(res.cities) ? res.cities : (Array.isArray(res) ? res : []);
      if (!list.length) throw new Error('data/cities.json 中没有城市数据');
      var pP = fetchJson('data/provinces.json').catch(function () { return null; });
      var gP = fetchJson('data/guide-extra.json').catch(function () { return null; });
      return Promise.all([pP, gP]).then(function (arr) {
        if (seq !== loadSeq) return false;
        applyData(list, arr[0] && arr[0].provinces, arr[1]);
        dataStatus = 'ready';
        ready = true;
        afterData();
        return true;
      });
    }).catch(function (err) {
      if (seq !== loadSeq) return false;
      dataStatus = 'error';
      ready = false;
      loadError = (err && err.message) || '加载失败';
      renderStage();
      return false;
    });
  }

  function afterData() {
    renderDate();
    renderStats();
    renderChips();
    syncClearBtn();
    /* 当前省份视图若仍有效则保留，否则回首页 */
    if (state.view === 'province' && !provinceByKey[state.provinceKey]) {
      state.view = 'home'; state.provinceKey = null;
    }
    renderStage();
    /* 抽屉开着：城市还在就刷新内容，不在了就关掉 */
    if (state.detailCityId) {
      if (cityById[state.detailCityId]) renderDrawer(cityById[state.detailCityId]);
      else closeDrawer(true);
    }
    /* 处理数据就绪前积压的打开请求 */
    if (pendingOpen) {
      var po = pendingOpen; pendingOpen = null;
      if (po.type === 'city') openCity(po.id); else openProvince(po.id);
    }
  }

  /* ======================================================================
   * 5. 分类匹配
   * ==================================================================== */
  function matchCategory(c, key, month) {
    if (key === 'all') return true;
    if (key === 'favorites') return !!favSet[c.id];
    if (key === 'season') return !!(c.months && c.months[month]);
    if (key === 'warm') {
      if (/避寒/.test(c.best_season)) return true;
      if (c.lat != null && c.lat <= 25.6 && (c.months[12] || c.months[1]) && /次年|全年/.test(c.best_season)) return true;
      return WARM_NAMES.indexOf(c.name) >= 0;
    }
    var r = CATEGORY_RULES[key];
    if (!r) return false;
    var i, j;
    if (r.tags && c.tags.length) {
      for (i = 0; i < c.tags.length; i++) {
        for (j = 0; j < r.tags.length; j++) {
          if (c.tags[i].indexOf(r.tags[j]) >= 0) return true;
        }
      }
    }
    if (r.seasons) {
      for (i = 0; i < r.seasons.length; i++) { if (r.seasons[i].test(c.best_season)) return true; }
    }
    if (r.highlights && c.highlights.length && r.highlights.test(c.highlights.join('|'))) return true;
    if (r.names && r.names.indexOf(c.name) >= 0) return true;
    if (r.provinces && r.provinces.indexOf(c.province) >= 0) return true;
    return false;
  }

  function computeCatCounts() {
    catCounts = {};
    var m = currentMonth();
    CATEGORY_DEFS.forEach(function (d) {
      if (d.key === 'all') { catCounts[d.key] = cities.length; return; }
      if (d.key === 'favorites') { catCounts[d.key] = favorites.length; return; }
      var n = 0;
      for (var i = 0; i < cities.length; i++) { if (matchCategory(cities[i], d.key, m)) n++; }
      catCounts[d.key] = n;
    });
  }

  function citiesForCategory(key) {
    if (key === 'favorites') {
      return favorites.slice().reverse().map(function (id) { return cityById[id]; }).filter(Boolean);
    }
    var m = currentMonth();
    var list = cities.filter(function (c) { return matchCategory(c, key, m); });
    list.sort(byTourism);
    return list;
  }

  /* ======================================================================
   * 6. 搜索
   * ==================================================================== */
  function normQuery(q) { return String(q == null ? '' : q).trim().toLowerCase(); }

  function haystack(c) {
    return [c.name, c.province, c.id, c.best_season, c.intro, c.tags.join(' '), c.cuisine.join(' '), c.highlights.join(' ')].join(' ').toLowerCase();
  }
  function containsSearch(q) {
    var tokens = normQuery(q).split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    var list = cities.filter(function (c) {
      var h = haystack(c);
      for (var i = 0; i < tokens.length; i++) { if (h.indexOf(tokens[i]) < 0) return false; }
      return true;
    });
    list.sort(byTourism);
    return list;
  }
  /* 搜索词恰好是某个主题（如「海岛」「美食」「亲子」「古镇」）时，先给出该主题的全部目的地，
     再补充 Fuse / 关键词命中 —— 让搜索框和上方分类筛选的口径保持一致 */
  function categoryByQuery(q) {
    var nq = normQuery(q).replace(/(旅游|旅行|攻略|游)$/g, '');
    if (!nq) return null;
    for (var i = 0; i < CATEGORY_DEFS.length; i++) {
      var d = CATEGORY_DEFS[i];
      if (d.key === 'all' || d.key === 'favorites') continue;
      if (nq === d.label || nq === d.key) return d;
    }
    return null;
  }

  function runSearch(q) {
    var query = String(q == null ? '' : q).trim();
    if (!query) return [];
    var out = [], seen = {};
    function push(c) { if (c && !seen[c.id]) { seen[c.id] = true; out.push(c); } }
    var def = categoryByQuery(query);
    if (def) citiesForCategory(def.key).forEach(push);

    var fuzzy = null;
    if (hasFuse()) {
      if (!fuse) fuse = buildFuse();
      if (fuse) {
        try { fuzzy = fuse.search(query).map(function (r) { return r.item; }); }
        catch (e) { fuzzy = null; }
      }
    }
    if (fuzzy) {
      fuzzy.forEach(push);
    } else if (def) {
      containsSearch(query).forEach(push);
    } else {
      return containsSearch(query);   // 无 Fuse 且不是主题词：纯包含匹配
    }
    return out.length ? out : containsSearch(query);
  }

  /* ======================================================================
   * 7. 收藏（localStorage: shanheFavoritesV1）
   * ==================================================================== */
  function loadFavs() {
    var arr = [];
    try {
      var raw = window.localStorage.getItem(FAV_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) arr = parsed.map(String);
        else if (parsed && typeof parsed === 'object') arr = Object.keys(parsed).filter(function (k) { return parsed[k]; });
      }
    } catch (e) { arr = []; }
    /* 去重并保持顺序 */
    var seen = {};
    favorites = arr.filter(function (id) { if (seen[id]) return false; seen[id] = true; return true; });
    favSet = {};
    favorites.forEach(function (id) { favSet[id] = true; });
  }
  function saveFavs() {
    try { window.localStorage.setItem(FAV_KEY, JSON.stringify(favorites)); } catch (e) { /* 隐私模式等场景忽略 */ }
  }
  function toggleFavorite(id) {
    var c = cityById[id];
    if (!c) return false;
    var on = !favSet[id];
    if (on) { favSet[id] = true; favorites.push(id); }
    else { delete favSet[id]; favorites = favorites.filter(function (x) { return x !== id; }); }
    saveFavs();
    syncFavUI(id);
    syncChipCounts();
    toast(on ? '已收藏「' + c.name + '」，收进你的食帖' : '已取消收藏「' + c.name + '」');
    /* 在「收藏」分类下取消收藏 → 卡片应从列表移除 */
    if (state.category === 'favorites' && state.view === 'home') renderStage();
    return on;
  }
  /* 原地同步收藏按钮状态，避免整页重绘导致滚动跳动 */
  function syncFavUI(id) {
    if (!root) return;
    var btns = root.querySelectorAll('[data-action="toggle-fav"]');
    Array.prototype.forEach.call(btns, function (btn) {
      var cid = btn.getAttribute('data-id');
      if (id != null && cid !== id) return;
      var on = !!favSet[cid];
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var c = cityById[cid];
      var nm = c ? c.name : '';
      btn.setAttribute('aria-label', (on ? '取消收藏' : '收藏') + nm);
      if (btn.hasAttribute('title')) btn.setAttribute('title', on ? '取消收藏' : '收藏');
      var label = btn.querySelector('.sh-btn-label');
      if (label) label.textContent = on ? '已收藏' : '收藏';
      var card = btn.closest ? btn.closest('.sh-city-card') : null;
      if (card) card.classList.toggle('is-fav', on);
    });
  }
  function syncChipCounts() {
    if (!chipsEl) return;
    catCounts.favorites = favorites.filter(function (id) { return !!cityById[id]; }).length;
    Array.prototype.forEach.call(chipsEl.querySelectorAll('.sh-chip'), function (chip) {
      var key = chip.getAttribute('data-cat');
      var em = chip.querySelector('.sh-chip-n');
      if (em && catCounts[key] != null) em.textContent = String(catCounts[key]);
    });
  }

  /* ======================================================================
   * 8. 界面骨架（只建一次）
   * ==================================================================== */
  var HERO_ART = '' +
    '<svg viewBox="0 0 1440 520" preserveAspectRatio="xMidYMax slice" focusable="false" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="shHeroFar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7cf9b" stop-opacity=".17"/><stop offset="1" stop-color="#e7cf9b" stop-opacity="0"/></linearGradient>' +
        '<linearGradient id="shHeroNear" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#081f19" stop-opacity=".6"/><stop offset="1" stop-color="#081f19" stop-opacity=".08"/></linearGradient>' +
      '</defs>' +
      '<circle cx="1128" cy="118" r="82" fill="#e7cf9b" opacity=".13"/>' +
      '<circle cx="1128" cy="118" r="116" fill="none" stroke="#e7cf9b" stroke-opacity=".13" stroke-width="1"/>' +
      '<path d="M0 420 L140 300 L230 360 L360 220 L470 330 L560 270 L680 380 L800 250 L900 340 L1010 280 L1130 380 L1240 300 L1330 350 L1440 290 L1440 520 L0 520 Z" fill="url(#shHeroFar)"/>' +
      '<path d="M0 470 L110 400 L220 440 L330 360 L430 430 L560 340 L660 430 L780 370 L900 450 L1040 360 L1160 440 L1280 390 L1380 440 L1440 410 L1440 520 L0 520 Z" fill="url(#shHeroNear)"/>' +
      '<path d="M0 502 C 240 474 360 482 560 494 S 900 472 1120 488 S 1360 482 1440 472" fill="none" stroke="#e7cf9b" stroke-opacity=".22" stroke-width="1.5"/>' +
    '</svg>';

  function shellHtml() {
    var hot = HOT_SEARCHES.map(function (q) {
      return '<button type="button" class="sh-hot-item" data-action="quick-search" data-q="' + esc(q) + '">' + esc(q) + '</button>';
    }).join('');
    return '' +
    '<div class="sh-app" id="shApp">' +
      '<section class="sh-hero" aria-labelledby="shBrandTitle">' +
        '<div class="sh-hero-art" aria-hidden="true">' + HERO_ART + '</div>' +
        '<div class="sh-wrap sh-hero-inner">' +
          '<div class="sh-hero-top">' +
            '<div class="sh-brand">' +
              '<span class="sh-brand-seal" aria-hidden="true">山</span>' +
              '<span class="sh-brand-text">' +
                '<span class="sh-brand-name" id="shBrandTitle">山河食帖</span>' +
                '<span class="sh-brand-sub">一方水土 · 一味人间</span>' +
              '</span>' +
            '</div>' +
            '<div class="sh-date" id="shDate"></div>' +
          '</div>' +
          '<div class="sh-hero-main">' +
            '<div class="sh-hero-copy">' +
              '<p class="sh-hero-kicker">SHANHE SHIPU · 全国游玩攻略</p>' +
              '<h1 class="sh-hero-title">山河万里，<em>皆可入席</em>。</h1>' +
              '<p class="sh-hero-desc">从北国冰雪到南海椰风，把 31 个省级行政区、337 座城的风景与味道，提前写进你的食帖。</p>' +
            '</div>' +
            '<div class="sh-hero-panel">' +
              '<div class="sh-search" role="search">' +
                '<span class="sh-search-ico">' + ic('search') + '</span>' +
                '<input class="sh-search-input" id="shSearchInput" type="text" autocomplete="off" spellcheck="false" placeholder="搜城市、省份、美食或玩法，如：海岛 / 成都 / 火锅" aria-label="搜索城市、省份、美食或玩法">' +
                '<button type="button" class="sh-search-clear" id="shSearchClear" data-action="clear-search" aria-label="清空搜索" hidden>' + ic('x') + '</button>' +
              '</div>' +
              '<div class="sh-hero-cta">' +
                '<button type="button" class="sh-random" data-action="random">' + ic('shuffle') + '<span>换一座城</span></button>' +
                '<div class="sh-hot"><span class="sh-hot-label">大家在搜</span>' + hot + '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="sh-stats" id="shStats"></div>' +
        '</div>' +
      '</section>' +
      '<div class="sh-catbar"><div class="sh-wrap">' +
        '<div class="sh-tagbar-head"><span class="sh-tagbar-kicker">' + ic('compass') + '<span>按标签找城</span></span><span class="sh-tagbar-sub">点一个标签，换一批目的地</span></div>' +
        '<div class="sh-chips" id="shChips" role="group" aria-label="按标签筛选城市"></div>' +
      '</div></div>' +
      '<div class="sh-wrap"><div class="sh-stage" id="shStage"></div></div>' +
      '<div class="sh-wrap"><div class="sh-foot-note"><span>山河食帖 · 31 省 337 城游玩攻略</span><span>攻略与行程为编辑整理，仅供参考；实时天气数据来自 Open-Meteo</span></div></div>' +
      '<div class="sh-drawer-root" id="shDrawerRoot" hidden>' +
        '<div class="sh-drawer-mask" data-action="close-drawer"></div>' +
        '<aside class="sh-drawer" id="shDrawer" role="dialog" aria-modal="true" aria-labelledby="shDrawerTitle" tabindex="-1">' +
          '<div class="sh-drawer-scroll" id="shDrawerContent"></div>' +
        '</aside>' +
      '</div>' +
      '<div class="sh-toast" id="shToast" role="status" aria-live="polite"></div>' +
    '</div>';
  }

  /* ======================================================================
   * 9. 头部：日期、统计、筛选条
   * ==================================================================== */
  function renderDate() {
    if (!dateEl) return;
    var d = new Date(), m = d.getMonth() + 1;
    dateEl.innerHTML = ic(seasonIcon(m)) + '<span>' + d.getFullYear() + ' 年 ' + m + ' 月 ' + d.getDate() + ' 日 · ' + WEEK[d.getDay()] + ' · ' + seasonName(m) + '</span>';
    refreshIcons();
  }
  function renderStats() {
    if (!statsEl) return;
    var themes = CATEGORY_DEFS.filter(function (d) { return d.key !== 'all' && d.key !== 'favorites'; }).length;
    var regionCount = REGIONS.length;
    statsEl.innerHTML =
      '<div class="sh-stat"><b>' + provinces.length + '</b><span>省级行政区</span></div>' +
      '<div class="sh-stat"><b>' + cities.length + '</b><span>城市目的地</span></div>' +
      '<div class="sh-stat"><b>' + regionCount + '</b><span>大地理分区</span></div>' +
      '<div class="sh-stat"><b>' + themes + '</b><span>种旅行灵感</span></div>';
  }
  function renderChips() {
    if (!chipsEl) return;
    chipsEl.innerHTML = CATEGORY_DEFS.map(function (d) {
      var n = catCounts[d.key] != null ? catCounts[d.key] : 0;
      var active = state.category === d.key;
      return '<button type="button" class="sh-chip' + (active ? ' is-active' : '') + '" data-action="set-category" data-cat="' + d.key + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        ic(d.icon) + '<span>' + esc(d.label) + '</span><em class="sh-chip-n">' + n + '</em></button>';
    }).join('');
    refreshIcons();
  }
  function syncChips() {
    if (!chipsEl) return;
    Array.prototype.forEach.call(chipsEl.querySelectorAll('.sh-chip'), function (chip) {
      var active = chip.getAttribute('data-cat') === state.category;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    syncChipCounts();
  }

  /* ======================================================================
   * 10. 卡片与分区渲染
   * ==================================================================== */
  function provinceOf(c) { return provinceByKey[c.province] || { key: '', id: '', name: c.province || '', fullName: c.province || '', short: (c.province || '·').charAt(0), region: '', color: '#567A5A', intro: '', best: '', cities: [] }; }

  function favButtonHtml(c, extraCls) {
    var on = !!favSet[c.id];
    return '<button type="button" class="' + (extraCls || 'sh-fav') + (on ? ' is-on' : '') + '" data-action="toggle-fav" data-id="' + esc(c.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + (on ? '取消收藏' : '收藏') + esc(c.name) + '"' + (extraCls ? '' : ' title="' + (on ? '取消收藏' : '收藏') + '"') + '>' + ic('heart') + (extraCls ? '<span class="sh-btn-label">' + (on ? '已收藏' : '收藏') + '</span>' : '') + '</button>';
  }

  function cityCardHtml(c) {
    var p = provinceOf(c);
    var tags = c.tags.slice(0, 3);
    var fav = !!favSet[c.id];
    var now = monthOf(c);
    return '' +
    '<article class="sh-city-card' + (fav ? ' is-fav' : '') + '" style="' + provStyle(p) + '">' +
      '<button type="button" class="sh-city-open" data-action="open-city" data-id="' + esc(c.id) + '" aria-label="查看' + esc(c.name) + '的游玩攻略">' +
        '<span class="sh-city-seal" aria-hidden="true">' + esc(c.name.charAt(0)) + '</span>' +
        '<span class="sh-city-body">' +
          '<span class="sh-city-head">' +
            '<span class="sh-city-name">' + esc(c.name) + '</span>' +
            '<span class="sh-city-prov"><i class="sh-dot" aria-hidden="true"></i>' + esc(p.short) + ' · ' + esc(p.name) + '</span>' +
          '</span>' +
          '<span class="sh-city-intro">' + esc(c.intro || '这处目的地暂未收录简介，点开看看亮点与风味。') + '</span>' +
          (tags.length ? '<span class="sh-city-tags">' + tags.map(function (t) { return '<span class="sh-tag">' + esc(t) + '</span>'; }).join('') + '</span>' : '') +
          '<span class="sh-city-meta">' +
            '<span class="sh-meta-item">' + ic('calendar-days') + '建议 ' + c.suggested_days + ' 天</span>' +
            '<span class="sh-meta-item sh-meta-score">' + ic('star') + '旅游分 <b>' + (c.hasScore ? c.tourism : '—') + '</b></span>' +
            (now ? '<span class="sh-meta-item sh-meta-now">' + ic('leaf') + '当季</span>' : '') +
          '</span>' +
        '</span>' +
      '</button>' +
      favButtonHtml(c) +
    '</article>';
  }

  function provinceCardHtml(p) {
    return '' +
    '<button type="button" class="sh-prov-card" data-action="open-province" data-key="' + esc(p.key) + '" style="' + provStyle(p) + '" aria-label="查看' + esc(p.fullName || p.name) + '的城市攻略">' +
      '<span class="sh-prov-seal" aria-hidden="true">' + esc(p.short) + '</span>' +
      '<span class="sh-prov-info">' +
        '<span class="sh-prov-name">' + esc(p.name) + '</span>' +
        '<span class="sh-prov-sub">' + esc(p.region) + ' · ' + p.cities.length + ' 城</span>' +
      '</span>' +
      '<span class="sh-prov-go" aria-hidden="true">' + ic('chevron-right') + '</span>' +
    '</button>';
  }

  function provincesHtml() {
    var html = '' +
    '<section class="sh-section sh-regions" aria-labelledby="shRegionsTitle">' +
      '<div class="sh-sec-head">' +
        '<div><h2 class="sh-sec-title" id="shRegionsTitle">七大分区 · 三十一省</h2><p class="sh-sec-sub">一方水土一方味，先挑一个想去的地方</p></div>' +
        '<span class="sh-sec-count">' + provinces.length + ' 个省级行政区</span>' +
      '</div>';
    var regions = REGIONS.slice();
    if (provinces.some(function (p) { return p.region === '其他'; })) regions.push('其他');
    regions.forEach(function (region) {
      var list = provinces.filter(function (p) { return p.region === region; });
      if (!list.length) return;
      html += '<div class="sh-region">' +
        '<div class="sh-region-head"><h3 class="sh-region-name">' + esc(region) + '</h3><span class="sh-region-line" aria-hidden="true"></span>' +
        (REGION_BLURBS[region] ? '<span class="sh-region-blurb">' + esc(REGION_BLURBS[region]) + '</span>' : '') +
        '<span class="sh-region-count">' + list.length + '</span></div>' +
        '<div class="sh-prov-grid">' + list.map(provinceCardHtml).join('') + '</div>' +
      '</div>';
    });
    return html + '</section>';
  }

  /* 首页默认按标签切换；省份浏览收进底部折叠入口，需要时再展开 */
  function provinceFoldHtml() {
    return '' +
    '<details class="sh-prov-fold">' +
      '<summary class="sh-prov-fold-summary">' +
        '<span class="sh-prov-fold-ico" aria-hidden="true">' + ic('map-pin') + '</span>' +
        '<span class="sh-prov-fold-txt"><b>按省份找城市</b><em>' + provinces.length + ' 个省级行政区 · 七大分区，点开慢慢挑</em></span>' +
        '<span class="sh-prov-fold-arrow" aria-hidden="true">' + ic('chevron-right') + '</span>' +
      '</summary>' +
      '<div class="sh-prov-fold-body">' + provincesHtml() + '</div>' +
    '</details>';
  }

  function moreHtml(total, shown) {
    if (total <= shown) return '';
    return '<div class="sh-more-wrap"><button type="button" class="sh-more" data-action="more">' + ic('chevron-right', 'sh-more-ico') + '<span>展开更多目的地</span><em>还有 ' + (total - shown) + ' 城</em></button></div>';
  }

  function citySectionHtml(title, sub, list, opts) {
    opts = opts || {};
    var total = list.length;
    var shown = list.slice(0, state.limit);
    return '' +
    '<section class="sh-section sh-city-sec' + (opts.extraClass ? ' ' + opts.extraClass : '') + '">' +
      '<div class="sh-sec-head">' +
        '<div><h2 class="sh-sec-title">' + esc(title) + '</h2><p class="sh-sec-sub">' + esc(sub) + '</p></div>' +
        '<span class="sh-sec-count">共 ' + total + ' 城 · 已显示 ' + shown.length + '</span>' +
      '</div>' +
      '<div class="sh-city-grid">' + shown.map(cityCardHtml).join('') + '</div>' +
      moreHtml(total, shown.length) +
    '</section>';
  }

  function loadingHtml() {
    var cards = '';
    for (var i = 0; i < 6; i++) cards += '<div class="sh-skel sh-skel-card"></div>';
    return '<div class="sh-loading" role="status" aria-label="正在加载城市攻略">' +
      '<div class="sh-skel sh-skel-head"></div>' +
      '<div class="sh-skel-grid">' + cards + '</div>' +
      '<p class="sh-loading-text">正在翻开山河食帖…</p>' +
    '</div>';
  }

  function errorHtml() {
    return '<div class="sh-empty sh-empty-error">' +
      '<div class="sh-empty-ico">' + ic('cloud') + '</div>' +
      '<h3>攻略数据暂时没有加载出来</h3>' +
      '<p>请确认 <code>data/cities.json</code> 可以访问（建议通过本地服务器打开页面），然后再试一次。</p>' +
      '<button type="button" class="sh-btn sh-btn-copy" data-action="retry-load">' + ic('refresh-cw') + '<span>重新加载</span></button>' +
      (loadError ? '<p class="sh-empty-detail">' + esc(loadError) + '</p>' : '') +
    '</div>';
  }

  function favoritesEmptyHtml() {
    return '<div class="sh-empty">' +
      '<div class="sh-empty-ico">' + ic('heart') + '</div>' +
      '<h3>还没有收藏的城市</h3>' +
      '<p>逛到心动的目的地，点一下卡片右上角的小爱心，它就会出现在这里。</p>' +
      '<div class="sh-empty-actions">' +
        '<button type="button" class="sh-btn sh-btn-copy" data-action="set-category" data-cat="all">' + ic('compass') + '<span>去逛逛全部城市</span></button>' +
        '<button type="button" class="sh-btn sh-btn-ghost" data-action="random">' + ic('shuffle') + '<span>随机翻一座城</span></button>' +
      '</div>' +
    '</div>';
  }

  function searchEmptyHtml(q) {
    var ideas = ['海岛', '冰雪', '古镇', '火锅', '亲子', '高原'];
    return '<div class="sh-empty">' +
      '<div class="sh-empty-ico">' + ic('search') + '</div>' +
      '<h3>没有找到与「' + esc(q) + '」相关的城市</h3>' +
      '<p>换个关键词试试：城市名、省份、美食或玩法都能搜。</p>' +
      '<div class="sh-empty-chips">' + ideas.map(function (k) { return '<button type="button" class="sh-empty-chip" data-action="quick-search" data-q="' + esc(k) + '">' + esc(k) + '</button>'; }).join('') + '</div>' +
    '</div>';
  }

  function homeHtml() {
    if (state.category !== 'all') {
      var def = CATEGORY_DEFS.filter(function (d) { return d.key === state.category; })[0];
      if (!def) { state.category = 'all'; return homeHtml(); }
      var list = citiesForCategory(state.category);
      if (!list.length) return state.category === 'favorites' ? favoritesEmptyHtml() : emptyCategoryHtml(def.label);
      var meta = CATEGORY_META[state.category] || { title: def.label, sub: '' };
      var title = meta.title, sub = meta.sub;
      if (state.category === 'season') {
        var m = currentMonth();
        title = '当季好去处 · ' + m + '月' + seasonName(m);
        sub = m + ' 月正当时的目的地，共 ' + list.length + ' 城 · 按旅游分从高到低';
      }
      return citySectionHtml(title, sub, list, { extraClass: 'sh-cat-sec sh-cat-' + state.category });
    }
    var all = cities.slice().sort(byTourism);
    return citySectionHtml('全部目的地', '共 ' + cities.length + ' 个城市与目的地 · 按旅游分从高到低', all, { extraClass: 'sh-cat-sec sh-all-cities' }) + provinceFoldHtml();
  }

  function emptyCategoryHtml(label) {
    return '<div class="sh-empty">' +
      '<div class="sh-empty-ico">' + ic('compass') + '</div>' +
      '<h3>「' + esc(label) + '」暂时没有可推荐的城市</h3>' +
      '<p>换个主题看看，或者回到全部城市慢慢逛。</p>' +
      '<div class="sh-empty-actions"><button type="button" class="sh-btn sh-btn-copy" data-action="set-category" data-cat="all">' + ic('compass') + '<span>查看全部城市</span></button></div>' +
    '</div>';
  }

  function provinceHtml(p) {
    return '' +
    '<div class="sh-prov-view">' +
      '<button type="button" class="sh-back" data-action="go-home">' + ic('arrow-left') + '<span>返回全部省份</span></button>' +
      '<div class="sh-prov-hero" style="' + provStyle(p) + '">' +
        '<div class="sh-prov-hero-seal" aria-hidden="true">' + esc(p.short) + '</div>' +
        '<div class="sh-prov-hero-main">' +
          '<div class="sh-eyebrow">' + esc(p.region) + ' · 省级行政区</div>' +
          '<h2 class="sh-prov-hero-title">' + esc(p.fullName || p.name) + '</h2>' +
          '<p class="sh-prov-hero-intro">' + esc(p.intro) + '</p>' +
          '<div class="sh-prov-hero-meta">' +
            (p.best ? '<span class="sh-pill">' + ic('calendar-days') + '<span>最佳时节：' + esc(p.best) + '</span></span>' : '') +
            '<span class="sh-pill">' + ic('map-pin') + '<span>收录 ' + p.cities.length + ' 个目的地</span></span>' +
          '</div>' +
        '</div>' +
      '</div>' +
      citySectionHtml(p.name + ' · 城市攻略', '按旅游分排序 · 点击卡片查看亮点、必吃、逐日行程与实时天气', p.cities.slice(), { extraClass: 'sh-prov-cities' }) +
    '</div>';
  }

  function searchHtml() {
    var q = state.query;
    var res = runSearch(q);
    if (!res.length) return searchEmptyHtml(q);
    var shown = res.slice(0, state.limit);
    var fuzzy = !!(fuse && hasFuse());
    var def = categoryByQuery(q);
    var how;
    if (def && fuzzy) how = '主题「' + def.label + '」全部目的地 + Fuse.js 模糊补充';
    else if (def) how = '主题「' + def.label + '」全部目的地 + 关键词补充 · 按旅游分排序';
    else if (fuzzy) how = 'Fuse.js 模糊匹配 · 按相关度排序';
    else how = '关键词匹配 · 按旅游分排序';
    return '' +
    '<section class="sh-section sh-search-sec">' +
      '<div class="sh-sec-head">' +
        '<div><h2 class="sh-sec-title">搜索「' + esc(q) + '」</h2><p class="sh-sec-sub">找到 ' + res.length + ' 个相关目的地 · ' + how + '</p></div>' +
        '<span class="sh-sec-count">共 ' + res.length + ' 城 · 已显示 ' + shown.length + '</span>' +
      '</div>' +
      '<div class="sh-city-grid">' + shown.map(cityCardHtml).join('') + '</div>' +
      moreHtml(res.length, shown.length) +
    '</section>';
  }

  function renderStage() {
    if (!stageEl) return;
    var html;
    if (dataStatus === 'idle' || dataStatus === 'loading') html = loadingHtml();
    else if (dataStatus === 'error') html = errorHtml();
    else if (state.view === 'search' && state.query) html = searchHtml();
    else if (state.view === 'province' && provinceByKey[state.provinceKey]) html = provinceHtml(provinceByKey[state.provinceKey]);
    else {
      if (state.view === 'province') { state.view = 'home'; state.provinceKey = null; }
      html = homeHtml();
    }
    stageEl.innerHTML = html;
    refreshIcons();
  }

  function syncClearBtn() {
    if (!clearBtn || !searchInput) return;
    clearBtn.hidden = !searchInput.value;
  }

  /* ======================================================================
   * 11. 城市详情抽屉
   * ==================================================================== */
  function splitDayTitle(raw, index) {
    var t = String(raw == null ? '' : raw).trim();
    var m = t.match(/^第\s*([0-9一二三四五六七八九十]+)\s*天\s*[·•:：\-—、.．|]?\s*(.*)$/);
    if (m && m[2]) return { badge: 'D' + (index + 1), title: m[2], dayNo: m[1] };
    if (m) return { badge: 'D' + (index + 1), title: t, dayNo: m[1] };
    return { badge: 'D' + (index + 1), title: t || ('第 ' + (index + 1) + ' 天'), dayNo: String(index + 1) };
  }

  /* 逐日行程：优先 guide-extra；缺失时把 highlights 依次分配到建议天数的每一天 */
  function buildItinerary(c, extra) {
    var days = [];
    if (extra && extra.itinerary && extra.itinerary.length) {
      extra.itinerary.forEach(function (d, i) {
        var st = splitDayTitle(d.title, i);
        days.push({ badge: st.badge, title: st.title, label: d.title || ('第' + (i + 1) + '天 · ' + st.title), items: d.items.slice(), food: '' });
      });
      if (days.length) return { days: days, source: 'guide' };
    }
    var total = clampInt(c.suggested_days, 1, 7, 3);
    var hl = c.highlights.slice(0, 21);
    var food = c.cuisine;
    if (!hl.length) {
      return { days: [{ badge: 'D1', title: '初识' + c.name, label: '第1天 · 初识' + c.name, items: ['抵达' + c.name + '，安顿好后在住处附近随意走走，感受这座城市的日常气息。'], food: food[0] || '' }], source: 'auto' };
    }
    var n = hl.length;
    var base = Math.floor(n / total), rem = n % total, idx = 0;
    for (var d = 0; d < total; d++) {
      var take = base + (d < rem ? 1 : 0);
      if (take <= 0) { // 亮点比天数少：后面的天留作自由活动
        days.push({ badge: 'D' + (d + 1), title: '自由活动 · 慢逛' + c.name, label: '第' + (d + 1) + '天 · 自由活动', items: ['把这一天留给自己：睡到自然醒，逛逛老街或博物馆，找一家本地人常去的小馆子。'], food: food.length ? food[d % food.length] : '' });
        continue;
      }
      var items = hl.slice(idx, idx + take);
      idx += take;
      var title;
      if (total === 1) title = '一日看尽' + c.name;
      else if (d === 0) title = '初见' + c.name;
      else if (d === total - 1) title = '慢品' + c.name + ' · 街巷与烟火';
      else title = '深入' + c.name;
      days.push({ badge: 'D' + (d + 1), title: title, label: '第' + (d + 1) + '天 · ' + title, items: items, food: food.length ? food[d % food.length] : '' });
    }
    return { days: days, source: 'auto' };
  }

  function buildTips(c, extra) {
    if (extra && extra.tips && extra.tips.length) return { list: extra.tips.slice(), source: 'guide' };
    var tips = [];
    if (c.best_season) tips.push('最佳旅行季节：' + c.best_season + '，出发前留意当地当周天气。');
    tips.push('建议游玩 ' + c.suggested_days + ' 天，行程可按假期长短增减；每天留一点机动时间，别把日程排太满。');
    if (c.cuisine.length) tips.push('当地风味：' + c.cuisine.slice(0, 4).join('、') + '。热门老店饭点常要排队，建议错峰前往。');
    tips.push('出发前请确认景点开放与预约信息；山区、高原与海滨目的地请按天气备好衣物、雨具与防晒。');
    return { list: tips, source: 'auto' };
  }

  function blockHighlights(c) {
    if (!c.highlights.length) return '';
    return '<section class="sh-block">' +
      '<h3 class="sh-block-title">' + ic('map-pin') + '<span>亮点打卡</span><span class="sh-block-hint">' + c.highlights.length + ' 处推荐</span></h3>' +
      '<div class="sh-hl-list">' + c.highlights.map(function (h, i) {
        return '<span class="sh-hl"><i aria-hidden="true">' + (i < 9 ? '0' : '') + (i + 1) + '</i>' + esc(h) + '</span>';
      }).join('') + '</div>' +
    '</section>';
  }

  function blockFood(c, extra) {
    var notes = (extra && extra.foodNotes) ? extra.foodNotes : [];
    var cuisine = c.cuisine;
    if (!notes.length && !cuisine.length) return '';
    var noteNames = {};
    notes.forEach(function (n) { noteNames[n.name] = true; });
    var more = cuisine.filter(function (x) { return !noteNames[x]; });
    var html = '<section class="sh-block"><h3 class="sh-block-title">' + ic('utensils') + '<span>必吃风味</span><span class="sh-block-hint">' + (notes.length ? '食帖编辑笔记' : '当地风味清单') + '</span></h3>';
    if (notes.length) {
      html += '<div class="sh-food-notes">' + notes.map(function (n) {
        return '<div class="sh-food-note"><span class="sh-food-name">' + esc(n.name) + '</span><span class="sh-food-text">' + esc(n.note) + '</span></div>';
      }).join('') + '</div>';
      if (more.length) {
        html += '<div class="sh-food-sub">也别错过</div><div class="sh-food-chips">' + more.map(function (x) { return '<span class="sh-food-chip">' + esc(x) + '</span>'; }).join('') + '</div>';
      }
    } else {
      html += '<div class="sh-food-chips">' + cuisine.map(function (x) { return '<span class="sh-food-chip">' + esc(x) + '</span>'; }).join('') + '</div>' +
        '<p class="sh-block-note">这些是当地人日常也会惦记的味道，到了不妨挨个尝尝。</p>';
    }
    return html + '</section>';
  }

  function blockItinerary(c, extra) {
    var it = buildItinerary(c, extra);
    var html = '<section class="sh-block">' +
      '<h3 class="sh-block-title">' + ic('route') + '<span>逐日行程</span><span class="sh-block-hint">' + (it.source === 'guide' ? '精选 ' + it.days.length + ' 日路线' : '按亮点智能生成 · ' + it.days.length + ' 日') + '</span></h3>' +
      '<div class="sh-days">';
    it.days.forEach(function (d) {
      html += '<div class="sh-day">' +
        '<div class="sh-day-head"><span class="sh-day-badge">' + esc(d.badge) + '</span><span class="sh-day-title">' + esc(d.title) + '</span></div>' +
        (d.items.length ? '<ul class="sh-day-items">' + d.items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
        (d.food ? '<div class="sh-day-food">' + ic('utensils') + '<span>晚上尝尝：' + esc(d.food) + '</span></div>' : '') +
      '</div>';
    });
    html += '</div>';
    if (it.source === 'auto') html += '<p class="sh-block-note">这份行程由城市亮点自动分配到每一天，只作初版参考，可按喜好自由调换顺序。</p>';
    return html + '</section>';
  }

  function blockTips(c, extra) {
    var t = buildTips(c, extra);
    return '<section class="sh-block">' +
      '<h3 class="sh-block-title">' + ic('info') + '<span>实用贴士</span><span class="sh-block-hint">' + (t.source === 'guide' ? '编辑贴士' : '出行备忘') + '</span></h3>' +
      '<ul class="sh-tips">' + t.list.map(function (x) { return '<li><span>' + esc(x) + '</span></li>'; }).join('') + '</ul>' +
    '</section>';
  }

  function drawerHtml(c) {
    var p = provinceOf(c);
    var extra = guide[c.id] || null;
    var hook = (extra && extra.hook) ? extra.hook : c.intro;
    var tags = c.tags.slice(0, 6);
    return '' +
    '<div class="sh-drawer-head" style="' + provStyle(p) + '">' +
      '<div class="sh-drawer-top">' +
        '<div class="sh-drawer-crumb"><i class="sh-dot" aria-hidden="true"></i><span>' + esc(p.name) + ' · ' + esc(p.region) + '</span></div>' +
        '<button type="button" class="sh-drawer-close" data-action="close-drawer" aria-label="关闭详情">' + ic('x') + '</button>' +
      '</div>' +
      '<div class="sh-drawer-title-row">' +
        '<span class="sh-drawer-seal" aria-hidden="true">' + esc(c.name.charAt(0)) + '</span>' +
        '<div class="sh-drawer-title-box">' +
          '<h2 class="sh-drawer-title" id="shDrawerTitle">' + esc(c.name) + '</h2>' +
          '<p class="sh-drawer-sub">' + esc(p.fullName || p.name) + ' · 建议游玩 ' + c.suggested_days + ' 天' + (c.hasScore ? ' · 旅游分 ' + c.tourism : '') + '</p>' +
        '</div>' +
      '</div>' +
      (hook ? '<p class="sh-drawer-hook">' + esc(hook) + '</p>' : '') +
      (tags.length ? '<div class="sh-drawer-tags">' + tags.map(function (t) { return '<span class="sh-tag">' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
      (c.best_season ? '<div class="sh-drawer-best">' + ic('calendar-days') + '<span>最佳时节：' + esc(c.best_season) + '</span></div>' : '') +
      '<div class="sh-drawer-actions">' +
        favButtonHtml(c, 'sh-btn sh-btn-fav') +
        '<button type="button" class="sh-btn sh-btn-copy" data-action="copy-itinerary">' + ic('copy') + '<span>复制行程</span></button>' +
      '</div>' +
    '</div>' +
    '<div class="sh-drawer-body">' +
      '<div class="sh-wx-wrap" id="shWeather">' + weatherLoadingHtml(c) + '</div>' +
      blockHighlights(c) +
      blockFood(c, extra) +
      blockItinerary(c, extra) +
      blockTips(c, extra) +
      '<p class="sh-drawer-note">行程、美食与贴士为编辑推荐，仅供参考；景点开放时间、预约规则与票价请以当地官方最新公告为准。实时天气来自 Open-Meteo，仅供出行参考。</p>' +
    '</div>';
  }

  function renderDrawer(c) {
    if (!drawerContent) return;
    drawerContent.innerHTML = drawerHtml(c);
    refreshIcons();
    drawerContent.scrollTop = 0;
    loadWeather(c);
  }

  /* ------------------------------ 实时天气 ------------------------------ */
  function weatherInfo(code) {
    var w = WMO[code];
    return w ? { text: w[0], icon: w[1] } : { text: '天气多变', icon: 'cloud-sun' };
  }
  function weatherLoadingHtml(c) {
    return '<div class="sh-wx sh-wx-loading"><span class="sh-wx-spin" aria-hidden="true"></span><div class="sh-wx-loading-text"><b>正在获取 ' + esc(c.name) + ' 实时天气…</b><span>数据来自 Open-Meteo</span></div></div>';
  }
  function weatherFailHtml() {
    return '<div class="sh-wx sh-wx-fail">' +
      '<div class="sh-wx-fail-ico">' + ic('cloud') + '</div>' +
      '<div class="sh-wx-fail-text"><b>暂无实时天气</b><span>天气服务暂时没有响应，行程内容不受影响</span></div>' +
      '<button type="button" class="sh-mini-btn" data-action="retry-weather">重试</button>' +
    '</div>';
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function weatherOkHtml(c, data) {
    var cur = data.current || {};
    var daily = data.daily || {};
    var wi = weatherInfo(cur.weather_code);
    var temp = Math.round(Number(cur.temperature_2m));
    var feels = cur.apparent_temperature != null ? Math.round(Number(cur.apparent_temperature)) : null;
    var hum = cur.relative_humidity_2m != null ? Math.round(Number(cur.relative_humidity_2m)) : null;
    var wind = cur.wind_speed_10m != null ? Math.round(Number(cur.wind_speed_10m)) : null;
    var html = '<div class="sh-wx sh-wx-ok">' +
      '<div class="sh-wx-now">' +
        '<div class="sh-wx-ico">' + ic(wi.icon) + '</div>' +
        '<div class="sh-wx-main">' +
          '<div class="sh-wx-temp">' + (isFinite(temp) ? temp : '--') + '<span>°C</span></div>' +
          '<div class="sh-wx-desc">' + esc(wi.text) + (feels != null && isFinite(feels) ? ' · 体感 ' + feels + '°C' : '') + '</div>' +
        '</div>' +
        '<div class="sh-wx-side">' +
          (hum != null && isFinite(hum) ? '<span>' + ic('droplets') + '湿度 ' + hum + '%</span>' : '') +
          (wind != null && isFinite(wind) ? '<span>' + ic('wind') + '风速 ' + wind + ' km/h</span>' : '') +
        '</div>' +
      '</div>';
    var times = daily.time || [], codes = daily.weather_code || [], maxs = daily.temperature_2m_max || [], mins = daily.temperature_2m_min || [];
    if (times.length) {
      html += '<div class="sh-wx-days">';
      for (var i = 0; i < times.length && i < 4; i++) {
        var di = weatherInfo(codes[i]);
        var dt = new Date(String(times[i]) + 'T00:00:00');
        var dn = i === 0 ? '今天' : i === 1 ? '明天' : (isNaN(dt.getTime()) ? ('第' + (i + 1) + '天') : WEEK[dt.getDay()]);
        html += '<div class="sh-wx-day">' +
          '<span class="sh-wx-day-name">' + dn + '</span>' +
          '<span class="sh-wx-day-ico">' + ic(di.icon) + '</span>' +
          '<span class="sh-wx-day-temp"><b>' + Math.round(Number(maxs[i])) + '°</b> / ' + Math.round(Number(mins[i])) + '°</span>' +
          '<span class="sh-wx-day-text">' + esc(di.text) + '</span>' +
        '</div>';
      }
      html += '</div>';
    }
    var stamp = '';
    try {
      var nw = new Date();
      stamp = pad2(nw.getHours()) + ':' + pad2(nw.getMinutes());
    } catch (e) { stamp = ''; }
    html += '<div class="sh-wx-src">' + ic('refresh-cw') + '<span>实时天气 · Open-Meteo' + (stamp ? ' · ' + stamp + ' 获取' : '') + '</span></div>' +
    '</div>';
    return html;
  }

  function loadWeather(c) {
    if (!drawerContent) return;
    var box = drawerContent.querySelector('#shWeather');
    if (!box) return;
    var cached = weatherCache[c.id];
    if (cached && (Date.now() - cached.ts) < WEATHER_TTL) {
      box.innerHTML = weatherOkHtml(c, cached.data);
      refreshIcons();
      return;
    }
    if (c.lat == null || c.lon == null) {
      box.innerHTML = weatherFailHtml();
      refreshIcons();
      return;
    }
    box.innerHTML = weatherLoadingHtml(c);
    refreshIcons();

    if (weatherAbort && typeof weatherAbort.abort === 'function') {
      try { weatherAbort.abort(); } catch (e) { /* ignore */ }
    }
    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    weatherAbort = ctrl;
    var timedOut = false;
    var timer = setTimeout(function () { timedOut = true; if (ctrl) { try { ctrl.abort(); } catch (e) { /* ignore */ } } }, WEATHER_TIMEOUT);
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(c.lat) + '&longitude=' + encodeURIComponent(c.lon) +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=4';
    var opts = ctrl ? { signal: ctrl.signal } : {};
    fetch(url, opts).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (data) {
      clearTimeout(timer);
      if (!data || !data.current || typeof data.current.temperature_2m !== 'number') throw new Error('bad payload');
      weatherCache[c.id] = { ts: Date.now(), data: data };
      if (state.detailCityId !== c.id) return;
      var b = drawerContent.querySelector('#shWeather');
      if (!b) return;
      b.innerHTML = weatherOkHtml(c, data);
      refreshIcons();
    }).catch(function () {
      clearTimeout(timer);
      if (timedOut) { /* 超时：下面照常显示暂无 */ }
      if (state.detailCityId !== c.id) return;   // 已切换城市 / 已关闭抽屉，不再回写
      var b = drawerContent.querySelector('#shWeather');
      if (!b) return;
      b.innerHTML = weatherFailHtml();
      refreshIcons();
    });
  }

  /* ======================================================================
   * 12. 抽屉开关 / 滚动锁定 / 焦点管理
   * ==================================================================== */
  function isDrawerOpen() { return !!(drawerRoot && !drawerRoot.hidden && drawerRoot.classList.contains('is-open')); }

  function lockScroll(on) {
    var de = document.documentElement;
    if (on) {
      if (de.classList.contains('sh-modal-open')) return;
      var sbw = window.innerWidth - de.clientWidth;
      de.classList.add('sh-modal-open');
      if (sbw > 0) { scrollLockPad = de.style.paddingRight; de.style.paddingRight = sbw + 'px'; }
    } else {
      de.classList.remove('sh-modal-open');
      de.style.paddingRight = scrollLockPad || '';
      scrollLockPad = '';
    }
  }

  function openDrawer(cityId) {
    var c = cityById[cityId];
    if (!c || !drawerRoot) return false;
    clearTimeout(closeTimer);
    if (!isDrawerOpen()) lastFocus = document.activeElement;   // 只有从关闭态打开时才记录焦点来源
    state.detailCityId = cityId;
    renderDrawer(c);
    if (drawerRoot.hidden) {
      drawerRoot.hidden = false;
      lockScroll(true);
      /* 强制一次回流，保证从 hidden 到 is-open 的过渡生效 */
      void drawerRoot.offsetWidth;
    }
    drawerRoot.classList.add('is-open');
    try { if (drawerPanel && drawerPanel.focus) drawerPanel.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    return true;
  }

  function closeDrawer(immediate) {
    if (!drawerRoot) return;
    if (weatherAbort && typeof weatherAbort.abort === 'function') { try { weatherAbort.abort(); } catch (e) { /* ignore */ } }
    weatherAbort = null;
    state.detailCityId = null;
    clearTimeout(closeTimer);
    drawerRoot.classList.remove('is-open');
    lockScroll(false);
    var finish = function () { if (!drawerRoot.classList.contains('is-open')) { drawerRoot.hidden = true; if (drawerContent) drawerContent.innerHTML = ''; } };
    if (immediate || reducedMotion) finish();
    else closeTimer = setTimeout(finish, 300);
    if (lastFocus && document.contains(lastFocus) && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    lastFocus = null;
  }

  function trapFocus(e) {
    if (e.key !== 'Tab' || !isDrawerOpen() || !drawerPanel) return;
    var nodes = drawerPanel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    var list = Array.prototype.filter.call(nodes, function (n) { return !n.disabled && n.offsetParent !== null; });
    if (!list.length) return;
    var first = list[0], last = list[list.length - 1];
    var active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || active === drawerPanel || !drawerPanel.contains(active)) { e.preventDefault(); last.focus(); }
    } else if (active === last) {
      e.preventDefault(); first.focus();
    }
  }

  /* ======================================================================
   * 13. 复制行程 / 提示条
   * ==================================================================== */
  function itineraryText(c) {
    var p = provinceOf(c);
    var extra = guide[c.id] || null;
    var it = buildItinerary(c, extra);
    var tips = buildTips(c, extra);
    var L = [];
    L.push('【山河食帖】' + c.name + ' · ' + it.days.length + ' 天行程');
    L.push((p.fullName || p.name) + ' · 建议游玩 ' + c.suggested_days + ' 天' + (c.hasScore ? ' · 旅游分 ' + c.tourism : ''));
    if (extra && extra.hook) L.push('「' + extra.hook + '」');
    else if (c.intro) L.push(c.intro);
    if (c.best_season) L.push('最佳时节：' + c.best_season);
    L.push('');
    if (c.highlights.length) {
      L.push('◆ 亮点打卡');
      c.highlights.forEach(function (h) { L.push('· ' + h); });
      L.push('');
    }
    if (c.cuisine.length) {
      L.push('◆ 必吃风味');
      c.cuisine.forEach(function (f) { L.push('· ' + f); });
      L.push('');
    }
    if (extra && extra.foodNotes.length) {
      L.push('◆ 美食笔记');
      extra.foodNotes.forEach(function (f) { L.push('· ' + f.name + (f.note ? '：' + f.note : '')); });
      L.push('');
    }
    L.push('◆ 逐日行程');
    it.days.forEach(function (d) {
      L.push(d.label);
      d.items.forEach(function (x) { L.push('  - ' + x); });
      if (d.food) L.push('  - 晚上尝尝：' + d.food);
    });
    L.push('');
    if (tips.list.length) {
      L.push('◆ 实用贴士');
      tips.list.forEach(function (t) { L.push('· ' + t); });
      L.push('');
    }
    L.push('—— 来自「山河食帖」· 31 省 337 城游玩攻略');
    return L.join('\n');
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (e) { /* ignore */ }
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }
  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function copyItinerary() {
    var c = state.detailCityId ? cityById[state.detailCityId] : null;
    if (!c) return;
    var text = itineraryText(c);
    copyText(text).then(function (ok) {
      toast(ok ? '已复制「' + c.name + '」行程，去粘贴到备忘录吧' : '复制没有成功，请长按或手动选择文字复制');
    });
  }

  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-show'); }, 2600);
  }

  /* ======================================================================
   * 14. 导航动作
   * ==================================================================== */
  function scrollBehavior() { return reducedMotion ? 'auto' : 'smooth'; }
  function scrollToEl(el, offset) {
    if (!el || !el.getBoundingClientRect) return;
    var rect = el.getBoundingClientRect();
    if (!rect.height && !rect.width) return;       // 处于隐藏容器内，不滚动
    var y = rect.top + (window.pageYOffset || document.documentElement.scrollTop || 0) - (offset || 0);
    if (y < 0) y = 0;
    try { window.scrollTo({ top: y, behavior: scrollBehavior() }); }
    catch (e) { window.scrollTo(0, y); }
  }
  function scrollToStage() { scrollToEl(stageEl, 10); }

  function resolveCity(x) {
    if (x && typeof x === 'object') x = x.id != null ? x.id : x.name;
    if (x == null) return null;
    var k = String(x).trim();
    if (!k) return null;
    if (cityById[k]) return cityById[k];
    for (var i = 0; i < cities.length; i++) { if (cities[i].name === k) return cities[i]; }
    return null;
  }
  function resolveProvince(x) {
    if (x && typeof x === 'object') x = x.key || x.id || x.fullName || x.name;
    if (x == null) return null;
    var k = String(x).trim();
    if (!k) return null;
    return provinceByKey[k] || provinceByKey[stripProvSuffix(k)] || null;
  }

  function openCity(x) {
    if (!ready) { pendingOpen = { type: 'city', id: x }; return false; }
    var c = resolveCity(x);
    if (!c) return false;
    return openDrawer(c.id);
  }

  function openProvince(x) {
    if (!ready) { pendingOpen = { type: 'province', id: x }; return false; }
    var p = resolveProvince(x);
    if (!p) return false;
    closeDrawer(true);
    state.view = 'province';
    state.provinceKey = p.key;
    state.category = 'all';
    state.query = '';
    state.limit = PAGE_SIZE;
    if (searchInput) searchInput.value = '';
    syncClearBtn();
    syncChips();
    renderStage();
    scrollToStage();
    return true;
  }

  function goHome() {
    closeDrawer(true);
    state.view = 'home';
    state.category = 'all';
    state.provinceKey = null;
    state.query = '';
    state.limit = PAGE_SIZE;
    if (searchInput) searchInput.value = '';
    syncClearBtn();
    syncChips();
    renderStage();
    scrollToEl(appEl, 0);
    return true;
  }

  function refresh() {
    return loadAll().then(function (ok) { return !!ok; }, function () { return false; });
  }

  function setCategory(cat) {
    if (!CATEGORY_DEFS.some(function (d) { return d.key === cat; })) return;
    state.view = 'home';
    state.category = cat;
    state.provinceKey = null;
    state.query = '';
    state.limit = PAGE_SIZE;
    if (searchInput) searchInput.value = '';
    syncClearBtn();
    syncChips();
    renderStage();
    scrollToStage();
  }

  function applyQuery(v) {
    var q = String(v == null ? '' : v).trim();
    if (q === state.query && ((q && state.view === 'search') || (!q && state.view !== 'search'))) return;
    state.query = q;
    state.limit = PAGE_SIZE;
    if (q) state.view = 'search';
    else if (state.view === 'search') { state.view = 'home'; state.provinceKey = null; }
    renderStage();
  }

  function quickSearch(q) {
    if (!q) return;
    if (searchInput) searchInput.value = q;
    state.query = q;
    state.view = 'search';
    state.limit = PAGE_SIZE;
    syncClearBtn();
    renderStage();
    scrollToStage();
  }

  function clearSearch() {
    if (searchInput) { searchInput.value = ''; try { searchInput.focus(); } catch (e) { /* ignore */ } }
    state.query = '';
    if (state.view === 'search') { state.view = 'home'; state.provinceKey = null; }
    state.limit = PAGE_SIZE;
    syncClearBtn();
    renderStage();
  }

  function randomCity() {
    if (!ready || !cities.length) { toast('城市数据还没准备好，请稍候'); return; }
    var pick = null;
    for (var tries = 0; tries < 12; tries++) {
      var c = cities[Math.floor(Math.random() * cities.length)];
      if (!c) continue;
      if (cities.length > 1 && (c.id === lastRandomId || c.id === state.detailCityId)) continue;
      pick = c; break;
    }
    if (!pick) pick = cities[Math.floor(Math.random() * cities.length)];
    lastRandomId = pick.id;
    openDrawer(pick.id);
  }

  /* ======================================================================
   * 15. 事件绑定
   * ==================================================================== */
  function onClick(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
    if (!t || !root.contains(t)) return;
    var action = t.getAttribute('data-action');
    switch (action) {
      case 'open-city': openCity(t.getAttribute('data-id')); break;
      case 'open-province': openProvince(t.getAttribute('data-key')); break;
      case 'toggle-fav': e.preventDefault(); e.stopPropagation(); toggleFavorite(t.getAttribute('data-id')); break;
      case 'set-category': setCategory(t.getAttribute('data-cat')); break;
      case 'random': randomCity(); break;
      case 'more': state.limit += MORE_SIZE; renderStage(); break;
      case 'quick-search': quickSearch(t.getAttribute('data-q')); break;
      case 'clear-search': clearSearch(); break;
      case 'go-home': goHome(); break;
      case 'close-drawer': closeDrawer(false); break;
      case 'copy-itinerary': copyItinerary(); break;
      case 'retry-weather': if (state.detailCityId && cityById[state.detailCityId]) { delete weatherCache[state.detailCityId]; loadWeather(cityById[state.detailCityId]); } break;
      case 'retry-load': refresh(); break;
      default: break;
    }
  }

  function onInput(e) {
    if (!e.target || e.target.id !== 'shSearchInput') return;
    syncClearBtn();
    var v = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { applyQuery(v); }, 120);
  }

  function onKeydown(e) {
    if (e.key === 'Escape' || e.key === 'Esc') {
      if (isDrawerOpen()) { e.preventDefault(); closeDrawer(false); }
      return;
    }
    if (e.key === 'Tab') trapFocus(e);
  }

  function onStorage(e) {
    if (e && e.key !== null && e.key !== FAV_KEY) return;
    loadFavs();
    syncFavUI(null);
    syncChipCounts();
    if (state.category === 'favorites' && state.view === 'home') renderStage();
  }

  function bindEvents() {
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('keydown', onKeydown);
    window.addEventListener('storage', onStorage);
    /* 搜索框回车：不提交表单，仅立即应用当前输入 */
    root.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target && e.target.id === 'shSearchInput') {
        e.preventDefault();
        clearTimeout(searchTimer);
        applyQuery(e.target.value);
      }
    });
  }

  /* ======================================================================
   * 16. 初始化与对外接口
   * ==================================================================== */
  function init() {
    root = document.getElementById(MOUNT_ID);
    if (!root) {
      root = document.createElement('div');
      root.id = MOUNT_ID;
      var anchor = document.querySelector('main');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(root, anchor);
      else document.body.appendChild(root);
    }
    try { reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { reducedMotion = false; }

    loadFavs();
    root.innerHTML = shellHtml();

    appEl = root.querySelector('.sh-app');
    stageEl = root.querySelector('#shStage');
    chipsEl = root.querySelector('#shChips');
    statsEl = root.querySelector('#shStats');
    dateEl = root.querySelector('#shDate');
    searchInput = root.querySelector('#shSearchInput');
    clearBtn = root.querySelector('#shSearchClear');
    drawerRoot = root.querySelector('#shDrawerRoot');
    drawerContent = root.querySelector('#shDrawerContent');
    drawerPanel = root.querySelector('#shDrawer');
    toastEl = root.querySelector('#shToast');

    renderDate();
    renderChips();
    bindEvents();
    refreshIcons();
    loadAll();
  }

  /* 对外接口：{ openCity, openProvince, goHome, refresh } */
  var BrowseApp = {
    openCity: function (idOrName) { return openCity(idOrName); },
    openProvince: function (idOrName) { return openProvince(idOrName); },
    goHome: function () { return goHome(); },
    refresh: function () { return refresh(); },
    /* 额外只读辅助（非合同必需，便于集成方/测试读取） */
    version: '1.0.0',
    isReady: function () { return ready; },
    getState: function () {
      return { view: state.view, category: state.category, provinceKey: state.provinceKey, query: state.query, detailCityId: state.detailCityId, limit: state.limit, favorites: favorites.slice(), cityCount: cities.length, provinceCount: provinces.length };
    }
  };
  window.BrowseApp = BrowseApp;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
