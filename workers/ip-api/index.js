// Cloudflare Worker：访客 IP 定位代理
// 主：Cloudflare 自带 request.cf（免费、无限流、零延迟）
// 备：ipwho.is → ipinfo.io（仅当 request.cf 缺经度纬度时）
// 返回：{ code, city, lat, lon }

// 英文城市名 → 中文（request.cf / ipinfo.io 返回英文时映射）
const CITY_EN2CN = {
  'Jinan': '济南', 'Qingdao': '青岛', 'Beijing': '北京', 'Shanghai': '上海',
  'Guangzhou': '广州', 'Shenzhen': '深圳', 'Hangzhou': '杭州', 'Nanjing': '南京',
  'Chengdu': '成都', 'Wuhan': '武汉', "Xi'an": '西安', "Xi'An": '西安', 'Xian': '西安',
  'Chongqing': '重庆', 'Tianjin': '天津', 'Suzhou': '苏州', 'Zhengzhou': '郑州',
  'Changsha': '长沙', 'Harbin': '哈尔滨', 'Shenyang': '沈阳', 'Dalian': '大连',
  'Xiamen': '厦门', 'Fuzhou': '福州', 'Hefei': '合肥', 'Kunming': '昆明',
  'Guiyang': '贵阳', 'Nanning': '南宁', 'Haikou': '海口', 'Lanzhou': '兰州',
  'Urumqi': '乌鲁木齐', 'Xining': '西宁', 'Yinchuan': '银川', 'Hohhot': '呼和浩特',
  'Taiyuan': '太原', 'Shijiazhuang': '石家庄', 'Tangshan': '唐山', 'Baoding': '保定',
  'Weifang': '潍坊', 'Yantai': '烟台', 'Zibo': '淄博', 'Jining': '济宁',
  'Linyi': '临沂', 'Dongying': '东营', 'Weihai': '威海', 'Hong Kong': '香港',
  'Macao': '澳门', 'Taipei': '台北', 'Kaohsiung': '高雄', 'Tainan': '台南',
  'San Jose': '圣何塞', 'Los Angeles': '洛杉矶', 'New York': '纽约'
};

// 常见繁体 → 简体（ipwho.is 的 zh-CN 偶尔返回繁体）
const TO_SIMPLIFIED = {
  '濟': '济', '島': '岛', '東': '东', '廣': '广', '陽': '阳', '漢': '汉',
  '臺': '台', '灣': '湾', '蘇': '苏', '蘭': '兰', '貴': '贵', '鄭': '郑',
  '遼': '辽', '寧': '宁', '長': '长', '慶': '庆', '煙': '烟', '維': '维',
  '烏': '乌', '魯': '鲁', '齊': '齐', '廈': '厦', '門': '门', '亞': '亚',
  '銀': '银', '薩': '萨', '內': '内', '無': '无', '錫': '锡', '溫': '温',
  '義': '义', '陰': '阴', '橋': '桥', '頭': '头', '莊': '庄', '營': '营',
  '錦': '锦', '懷': '怀', '趙': '赵', '爾': '尔', '濱': '滨', '瀋': '沈',
  '陝': '陕', '肅': '肃', '儀': '仪', '稱': '称'
};

const simplify = (s) => String(s || '').replace(/[\u3400-\u9FFF]/g, (ch) => TO_SIMPLIFIED[ch] || ch);
const toChinese = (city) => CITY_EN2CN[city] ? CITY_EN2CN[city] : simplify(city);

// 结果依赖访客 IP，缓存必须 private，否则 CDN 会把 A 的定位发给 B
function reply(body) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'private, max-age=60'
    }
  });
}

async function getJSON(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export default {
  async fetch(request, env) {
    // CORS 预检
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': '*',
          'Cache-Control': 'private, no-store'
        }
      });
    }

    const clientIP = (request.headers.get('CF-Connecting-IP') || '').trim();

    // ── 主：Cloudflare 自带地理位置（无限流、零延迟）──
    const cf = request.cf || {};
    const lat = Number(cf.latitude);
    const lon = Number(cf.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon) && cf.city) {
      return reply({ code: '200', city: toChinese(cf.city), lat, lon });
    }

    if (!clientIP) return reply({ code: '500', message: 'missing client IP' });

    // ── 降级 1：ipwho.is ──
    try {
      const data = await getJSON(
        `https://ipwho.is/${encodeURIComponent(clientIP)}?lang=zh-CN&fields=success,city,latitude,longitude`
      );
      if (data.success === true && data.city &&
          Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) {
        return reply({ code: '200', city: simplify(data.city), lat: data.latitude, lon: data.longitude });
      }
    } catch (_) {}

    // ── 降级 2：ipinfo.io（HTTPS，token 可选，放 Worker Secrets）──
    try {
      const token = env.IPINFO_TOKEN ? `?token=${encodeURIComponent(env.IPINFO_TOKEN)}` : '';
      const data = await getJSON(`https://ipinfo.io/${encodeURIComponent(clientIP)}/json${token}`);
      const [la, lo] = (data.loc || '').split(',').map(Number);
      const city = data.city && CITY_EN2CN[data.city] ? CITY_EN2CN[data.city] : simplify(data.city);
      if (Number.isFinite(la) && Number.isFinite(lo) && city) {
        return reply({ code: '200', city, lat: la, lon: lo });
      }
    } catch (_) {}

    return reply({ code: '500', message: '所有定位服务均失败' });
  }
};
