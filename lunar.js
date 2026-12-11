/**
 * 农历转换 · 1980—2050
 * 纯前端、零依赖，数据见 lunar-data.js
 * 超出范围时返回 null，由调用方提示「数据范围外」
 */
const LunarCN = (() => {
  const START = LUNAR_CN.startYear;
  const END = LUNAR_CN.endYear;

  const MONTH_NAMES = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];
  const DAY_NAMES = [
    '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
  ];
  const GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  const ZODIAC = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

  const bit = (data, len, shift) => (data & (((1 << len) - 1) << shift)) >> shift;
  const infoCache = new Map();

  const inRange = (y) => Number.isInteger(y) && y >= START && y <= END;

  /** 解析某年的紧凑数据：月长位图 + 正月初一的公历月日 */
  function yearInfo(year) {
    if (!inRange(year)) return null;
    if (infoCache.has(year)) return infoCache.get(year);
    const at = (year - START) * 6;
    const chunk = LUNAR_CN.packed.substr(at, 6);
    const dayOfYear = parseInt(chunk.slice(0, 2), 36);
    const md = parseInt(chunk.slice(2), 36);
    const ny = new Date(Date.UTC(year, 0, dayOfYear));
    const info = { md, nyMonth: ny.getUTCMonth() + 1, nyDay: ny.getUTCDate() };
    infoCache.set(year, info);
    return info;
  }

  function solarToInt(y, m, d) {
    m = (m + 9) % 12;
    y -= Math.trunc(m / 10);
    return 365 * y + Math.trunc(y / 4) - Math.trunc(y / 100) + Math.trunc(y / 400)
      + Math.trunc((m * 306 + 5) / 10) + (d - 1);
  }

  function solarFromInt(g) {
    let y = Math.trunc((10000 * g + 14780) / 3652425);
    let ddd = g - (365 * y + Math.trunc(y / 4) - Math.trunc(y / 100) + Math.trunc(y / 400));
    if (ddd < 0) {
      y--;
      ddd = g - (365 * y + Math.trunc(y / 4) - Math.trunc(y / 100) + Math.trunc(y / 400));
    }
    const mi = Math.trunc((100 * ddd + 52) / 3060);
    const mm = (mi + 2) % 12 + 1;
    y = y + Math.trunc((mi + 2) / 12);
    const dd = ddd - Math.trunc((mi * 306 + 5) / 10) + 1;
    return { y, m: mm, d: dd };
  }

  /** 该农历年的闰月月份，0 表示无闰月 */
  function leapMonth(year) {
    const info = yearInfo(year);
    return info ? bit(info.md, 4, 13) : 0;
  }

  /** 农历某年某月（含闰月）有多少天 */
  function daysInMonth(year, month, isLeap = false) {
    const info = yearInfo(year);
    if (!info || month < 1 || month > 12) return 0;
    const leap = bit(info.md, 4, 13);
    if (isLeap && leap !== month) return 0;
    let seq = month - 1;
    if (leap !== 0 && (month > leap || (month === leap && isLeap))) seq += 1;
    if (seq > 12) return 0;
    return bit(info.md, 1, 12 - seq) === 1 ? 30 : 29;
  }

  /** 农历日期 → 公历 {y,m,d}；非法日期或超出范围返回 null */
  function lunarToSolar(year, month, day, isLeap = false) {
    const info = yearInfo(year);
    if (!info || month < 1 || month > 12 || day < 1 || day > 30) return null;
    const leap = bit(info.md, 4, 13);
    if (isLeap && leap !== month) return null;
    if (day > daysInMonth(year, month, isLeap)) return null;

    let offset = 0;
    for (let m = 1; m < month; m++) offset += daysInMonth(year, m, false);
    if (leap !== 0 && leap < month) offset += daysInMonth(year, leap, true);
    if (isLeap) offset += daysInMonth(year, month, false);
    offset += day - 1;

    const r = solarFromInt(solarToInt(year, info.nyMonth, info.nyDay) + offset);
    return { y: r.y, m: r.m, d: r.d };
  }

  /** 公历 → 农历 {year, month, day, isLeap}；超出数据范围返回 null */
  function solarToLunar(y, m, d) {
    if (!inRange(y)) return null;
    const target = solarToInt(y, m, d);
    let idx = y;
    let info = yearInfo(idx);
    if (solarToInt(y, info.nyMonth, info.nyDay) > target) {
      if (idx === START) return null;
      idx -= 1;
      info = yearInfo(idx);
    }
    const lunarYear = idx;
    let offset = target - solarToInt(lunarYear, info.nyMonth, info.nyDay);
    const leap = bit(info.md, 4, 13);

    let month = 1;
    let isLeap = false;
    for (let seq = 0; seq < 13; seq++) {
      const dm = bit(info.md, 1, 12 - seq) === 1 ? 30 : 29;
      if (offset < dm) {
        if (leap !== 0 && seq === leap) {
          // 闰月占一个序号，月份与平月同号
          month = leap;
          isLeap = true;
        } else if (leap !== 0 && seq > leap) {
          month = seq;
        } else {
          month = seq + 1;
        }
        break;
      }
      offset -= dm;
    }
    return { year: lunarYear, month, day: offset + 1, isLeap };
  }

  const supports = (year) => inRange(year);
  const dayName = (d) => DAY_NAMES[d - 1] || `${d}`;
  const monthName = (m, isLeap = false) => (isLeap ? '闰' : '') + (MONTH_NAMES[m - 1] || `${m}月`);

  /** 干支 + 生肖，如「丙午 · 马」 */
  function ganzhi(year) {
    const g = ((year - 4) % 10 + 10) % 10;
    const z = ((year - 4) % 12 + 12) % 12;
    return { ganzhi: GAN[g] + ZHI[z], zodiac: ZODIAC[z] };
  }

  const describe = (year, month, day, isLeap = false) => `农历 ${monthName(month, isLeap)} ${dayName(day)}`;

  return {
    START, END, inRange, supports, leapMonth, daysInMonth,
    lunarToSolar, solarToLunar, dayName, monthName, describe, ganzhi,
    MONTH_NAMES, DAY_NAMES
  };
})();
