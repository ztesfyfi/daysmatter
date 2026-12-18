/**
 * 农历转换 · 1901—2100
 * 每月只保存初一公历日期与月长，初二至三十按日偏移计算。
 * 闰月作为独立月份记录，不与同月平月合并。
 */
const LunarCN = (() => {
  const START = LUNAR_CN.startYear;
  const END = LUNAR_CN.endYear;
  const DAY_MS = 86400000;
  const MONTH_NAMES = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];
  const DAY_NAMES = [
    '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
  ];
  const GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  const ZODIAC = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

  const records = LUNAR_CN.months.map(([year, month, leap, start, days]) => ({
    year, month, isLeap: leap === 1, start,
    startMs: Date.parse(start + 'T00:00:00Z'), days
  }));
  const monthIndex = new Map(records.map((r) => [`${r.year}-${r.month}-${r.isLeap ? 1 : 0}`, r]));
  const FIRST_DAY = records[0].startMs;
  const LAST_DAY = records[records.length - 1].startMs + records[records.length - 1].days * DAY_MS - 1;

  const inRange = (year) => Number.isInteger(year) && year >= START && year <= END;

  function parseSolarDate(y, m, d) {
    if (![y, m, d].every(Number.isInteger)) return null;
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
    return date.getTime();
  }

  function leapMonth(year) {
    if (!inRange(year)) return 0;
    const row = records.find((r) => r.year === year && r.isLeap);
    return row ? row.month : 0;
  }

  function daysInMonth(year, month, isLeap = false) {
    if (!inRange(year) || !Number.isInteger(month) || month < 1 || month > 12) return 0;
    const row = monthIndex.get(`${year}-${month}-${isLeap ? 1 : 0}`);
    return row ? row.days : 0;
  }

  /** 农历日期 → 公历 {y,m,d}；非法日期或超出范围返回 null。 */
  function lunarToSolar(year, month, day, isLeap = false) {
    if (!inRange(year) || !Number.isInteger(day) || day < 1 || day > 30) return null;
    const row = monthIndex.get(`${year}-${month}-${isLeap ? 1 : 0}`);
    if (!row || day > row.days) return null;
    const date = new Date(row.startMs + (day - 1) * DAY_MS);
    return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
  }

  /** 公历 → 农历 {year, month, day, isLeap}；仅覆盖数据实际日期范围。 */
  function solarToLunar(y, m, d) {
    const target = parseSolarDate(y, m, d);
    if (target === null || target < FIRST_DAY || target > LAST_DAY) return null;
    let low = 0;
    let high = records.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (records[mid].startMs <= target) low = mid + 1;
      else high = mid;
    }
    const row = records[low - 1];
    if (!row) return null;
    const offset = Math.floor((target - row.startMs) / DAY_MS);
    if (offset < 0 || offset >= row.days) return null;
    return { year: row.year, month: row.month, day: offset + 1, isLeap: row.isLeap };
  }

  const supports = (year) => inRange(year);
  const dayName = (day) => DAY_NAMES[day - 1] || `${day}`;
  const monthName = (month, isLeap = false) => (isLeap ? '闰' : '') + (MONTH_NAMES[month - 1] || `${month}月`);
  function ganzhi(year) {
    const g = ((year - 4) % 10 + 10) % 10;
    const z = ((year - 4) % 12 + 12) % 12;
    return { ganzhi: GAN[g] + ZHI[z], zodiac: ZODIAC[z] };
  }
  const describe = (year, month, day, isLeap = false) =>
    `农历 ${monthName(month, isLeap)} ${dayName(day)}`;

  return {
    START, END, inRange, supports, leapMonth, daysInMonth,
    lunarToSolar, solarToLunar, dayName, monthName, describe, ganzhi,
    MONTH_NAMES, DAY_NAMES
  };
})();
