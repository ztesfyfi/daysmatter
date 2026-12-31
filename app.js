/* ============================================================
   刻度 · 倒数日与纪念日
   原生 JS，无构建、无依赖；Android 正式版业务数据存 App 私有空间
   ============================================================ */

(() => {
  'use strict';

  /* ---------------- 常量 ---------------- */
  const STORE_KEY = 'kedu-countdown-v1';
  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const CAT_COLORS = {
    '纪念': '#D2543C', '爱情': '#C25E86', '生日': '#C08A32', '家庭': '#3E8E7E',
    '节日': '#6F62CE', '工作': '#3B7DD8', '其他': '#8A8478'
  };
  const ANNIV_NAMES = {
    1: '纸婚', 2: '棉婚', 3: '皮革婚', 5: '木婚', 10: '锡婚', 15: '水晶婚',
    20: '瓷婚', 25: '银婚', 30: '珍珠婚', 35: '珊瑚婚', 40: '红宝石婚',
    45: '蓝宝石婚', 50: '金婚', 60: '钻石婚', 70: '白金婚'
  };
  const DEFAULT_SETTINGS = {
    quarterLeadWorkdays: 3,
    notificationsEnabled: true,
    reminderHour: 9,
    reminderMinute: 0,
    workdayMode: 'china',
    useAutoHolidays: true,
    extraHolidays: [],
    extraWorkdays: [],
    themeMode: 'system'
  };
  // 对外公布的农历支持范围（1979 年为年初衔接数据，不对外提供选择）
  const LUNAR_MIN = LunarCN.START + 1;
  const LUNAR_MAX = LunarCN.END;
  const lunarYearOK = (y) => Number.isInteger(y) && y >= LUNAR_MIN && y <= LUNAR_MAX;

  /* ---------------- 日期工具 ---------------- */
  const pad = (n) => String(n).padStart(2, '0');
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function fromISO(s) {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function addDays(d, n) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  }
  function dayDiff(a, b) {
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
      - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }
  function daysInSolarMonth(y, m) {
    return new Date(y, m, 0).getDate();
  }
  const fmtCN = (d) => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  const fmtShort = (d) => `${d.getMonth() + 1}月${d.getDate()}日`;
  const weekday = (d) => WEEK[d.getDay()];
  const esc = (s) => KeduSecurity.escapeHtml(s);

  let TODAY = startOfDay(new Date());

  /* ---------------- 存储 ---------------- */
  const BACKUP_KEY = STORE_KEY + '-backup';
  const DATA_SCHEMA_VERSION = 2;

  function isValidISODate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parts = value.split('-').map(Number);
    const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return date.getUTCFullYear() === parts[0] &&
      date.getUTCMonth() === parts[1] - 1 && date.getUTCDate() === parts[2];
  }

  const normalizeState = (d) => KeduState.normalize(d, DEFAULT_SETTINGS, KeduSecurity);

  let state = load();
  // Keep the last successfully persisted snapshot so failed writes roll back in-memory edits too.
  let lastSavedState = JSON.stringify(state);
  let ui = { view: 'list', book: 'all', sort: 'soon', timelineRange: 'all', timelineCategory: 'all', timelineQuery: '' };

  function load() {
    // Android builds use app-private SharedPreferences as the authoritative store.
    // Web localStorage is consulted only once to migrate data from older app versions.
    if (window.AndroidBridge && typeof window.AndroidBridge.getAppData === 'function') {
      try {
        const nativeRaw = window.AndroidBridge.getAppData();
        if (nativeRaw) return normalizeState(JSON.parse(nativeRaw));
      } catch (error) {
        setTimeout(() => toast('App 本机数据无法读取，未覆盖原始数据'), 0);
        return { events: [], settings: { ...DEFAULT_SETTINGS }, books: null };
      }
      const legacy = KeduStorage.restoreFrom(() => window.localStorage, STORE_KEY, BACKUP_KEY, normalizeState);
      if (legacy.source === 'primary' || legacy.source === 'backup') {
        try {
          const migrated = JSON.stringify(legacy.value);
          if (!window.AndroidBridge.saveAppData(migrated)) {
            setTimeout(() => toast('旧数据已读取，但迁移到 App 存储失败；请检查设备空间'), 0);
          }
          return legacy.value;
        } catch (error) {
          setTimeout(() => toast('旧数据迁移失败，未删除原数据'), 0);
          return legacy.value;
        }
      }
      if (legacy.primaryError || legacy.backupError) {
        setTimeout(() => toast('旧版本机数据或备份无法读取；未覆盖原始数据'), 0);
        return { events: [], settings: { ...DEFAULT_SETTINGS }, books: null };
      }
      const initial = { events: seedEvents(), settings: { ...DEFAULT_SETTINGS }, books: null };
      try { window.AndroidBridge.saveAppData(JSON.stringify(initial)); } catch (error) { /* first launch */ }
      return initial;
    }
    // Browser-only fallback supports the source interaction test harness; it is not used by the Android app.
    const restored = KeduStorage.restoreFrom(() => window.localStorage, STORE_KEY, BACKUP_KEY, normalizeState);
    if (restored.source === 'primary' || restored.source === 'backup') return restored.value;
    if (restored.primaryError || restored.backupError) {
      setTimeout(() => toast('本机数据或备份无法读取，请先导出/检查备份；未覆盖原始数据'), 0);
      return { events: [], settings: { ...DEFAULT_SETTINGS }, books: null };
    }
    return { events: seedEvents(), settings: { ...DEFAULT_SETTINGS }, books: null };
  }

  // Normalize every event order at the persistence boundary. This covers edits,
  // imports, archive changes and settings saves in addition to explicit drag moves.
  // Ties are resolved deterministically so backups/merges cannot make list order drift.
  function normalizeEventOrders() {
    const ordered = state.events.slice().sort((a, b) => {
      const orderDiff = Number(a.order) - Number(b.order);
      if (orderDiff) return orderDiff;
      const createdDiff = Number(a.createdAt || 0) - Number(b.createdAt || 0);
      return createdDiff || String(a.id || '').localeCompare(String(b.id || ''));
    });
    ordered.forEach((event, index) => { event.order = index; });
  }

  function save() {
    try {
      normalizeEventOrders();
      const next = JSON.stringify(state);
      if (window.AndroidBridge && typeof window.AndroidBridge.saveAppData === 'function') {
        if (!window.AndroidBridge.saveAppData(next)) {
          state = JSON.parse(lastSavedState);
          toast('无法写入 App 本机数据，已撤销本次修改；请检查设备空间');
          return false;
        }
        lastSavedState = next;
      } else {
        // Browser-only fallback for automated source tests; Android uses SharedPreferences above.
        const result = KeduStorage.persist(window.localStorage, STORE_KEY, BACKUP_KEY, next);
        if (!result.ok) {
          state = JSON.parse(lastSavedState);
          toast('无法写入本机存储，已撤销本次修改；请检查设备空间或存储权限');
          return false;
        }
        lastSavedState = next;
        if (!result.backupUpdated && result.error) {
          toast('数据已保存，但旧数据备份未能更新；建议立即导出 JSON 备份');
        }
      }
      syncNativeReminders();
      return true;
    } catch (e) {
      state = JSON.parse(lastSavedState);
      toast('本机存储不可用，已撤销本次修改；请导出或恢复备份');
      return false;
    }
  }

  function uid() {
    return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function seedEvents() {
    const y = new Date().getFullYear();
    return [
      {
        id: uid(), title: '在一起', kind: 'anniversary', calendar: 'solar',
        month: 9, day: 21, startYear: 2019, leadDays: 7,
        category: '爱情', note: '第一次一起看海', createdAt: Date.now() - 5000
      },
      {
        id: uid(), title: '妈妈生日', kind: 'anniversary', calendar: 'lunar',
        month: 8, day: 15, isLeap: false, startYear: 1985, leadDays: 3,
        category: '生日', note: '农历八月十五', createdAt: Date.now() - 4000
      },
      {
        id: uid(), title: '季度结账', kind: 'task', taskRule: 'quarter',
        leadWorkdays: 3, category: '工作', note: '核对流水、归档凭证', createdAt: Date.now() - 3000
      },
      {
        id: uid(), title: '年度旅行', kind: 'countdown',
        date: `${y + 1}-05-01`, leadDays: 14,
        category: '其他', note: '', createdAt: Date.now() - 2000
      },
      {
        id: uid(), title: '项目上线', kind: 'countdown',
        date: toISO(addDays(TODAY, 5)), leadDays: 7,
        category: '工作', note: '上线检查清单', createdAt: Date.now() - 1000
      },
      {
        id: uid(), title: '入职纪念', kind: 'countdown',
        date: '2020-07-01', leadDays: 0,
        category: '工作', note: '第一天上班', createdAt: Date.now() - 500
      }
    ];
  }

  /* ---------------- 工作日 ---------------- */
  const holidayCache = new Map();

  function autoHolidays(year) {
    if (holidayCache.has(year)) return holidayCache.get(year);
    const set = new Set();
    const add = (m, d) => set.add(`${year}-${pad(m)}-${pad(d)}`);

    add(1, 1); // 元旦

    const cny = LunarCN.lunarToSolar(year, 1, 1, false);
    if (cny && cny.y === year) {
      const first = new Date(year, cny.m - 1, cny.d);
      for (let i = -1; i <= 2; i++) { // 除夕 + 初一至初三
        const d = addDays(first, i);
        add(d.getMonth() + 1, d.getDate());
      }
    }

    // 清明：21 世纪近似公式，结果落在 4 月 4—6 日
    const qingming = Math.floor((year % 100) * 0.2422 + 4.81) - Math.floor((year % 100) / 4);
    add(4, Math.min(6, Math.max(3, qingming)));

    add(5, 1); // 劳动节

    const dw = LunarCN.lunarToSolar(year, 5, 5, false); // 端午
    if (dw && dw.y === year) add(dw.m, dw.d);

    const ma = LunarCN.lunarToSolar(year, 8, 15, false); // 中秋
    if (ma && ma.y === year) add(ma.m, ma.d);

    add(10, 1); add(10, 2); add(10, 3); // 国庆

    holidayCache.set(year, set);
    return set;
  }

  function isWorkday(date) {
    const key = toISO(date);
    const s = state.settings;
    if (s.extraWorkdays.includes(key)) return true;
    if (s.extraHolidays.includes(key)) return false;
    if (s.workdayMode === 'china') {
      if (typeof WORKDAY_CN !== 'undefined' && WORKDAY_CN.holidays[date.getFullYear()]) {
        if (WORKDAY_CN.isHoliday(key)) return false;
        if (WORKDAY_CN.isWorkday(key)) return true;
      } else if (autoHolidays(date.getFullYear()).has(key)) return false;
    }
    const w = date.getDay();
    if (w === 0 || w === 6) return false;
    return true;
  }

  /** 从 date 起（不含）往前找第 n 个工作日；n=0 返回 date 当天 */
  function workdaysBefore(date, n) {
    let d = startOfDay(date);
    n = Math.max(0, Math.floor(Number(n) || 0));
    if (n === 0) return d;
    let count = 0;
    d = addDays(d, -1);
    while (count < n) {
      if (isWorkday(d)) count++;
      if (count < n) d = addDays(d, -1);
    }
    return d;
  }

  /** (from, to] 之间的工作日数；不设置 400 天截断，长周期也必须完整计算。 */
  function workdaysBetween(from, to) {
    let d = addDays(startOfDay(from), 1);
    const end = startOfDay(to);
    let n = 0;
    while (d <= end) {
      if (isWorkday(d)) n++;
      d = addDays(d, 1);
    }
    return n;
  }

  function lastWorkdayOnOrBefore(date) {
    let d = startOfDay(date);
    // No arbitrary cutoff: long statutory breaks and personal overrides still resolve.
    while (!isWorkday(d)) d = addDays(d, -1);
    return d;
  }

  function quarterOf(date) {
    return Math.ceil((date.getMonth() + 1) / 3);
  }
  function quarterEnd(year, q) {
    const lastMonth = q * 3;
    return new Date(year, lastMonth, 0);
  }

  /** 今天所在（或之后最近）的季度末工作日 */
  function currentQuarter(base) {
    let y = base.getFullYear();
    let q = quarterOf(base);
    let end = quarterEnd(y, q);
    let deadline = lastWorkdayOnOrBefore(end);
    if (deadline < startOfDay(base)) {
      q += 1;
      if (q > 4) { q = 1; y += 1; }
      end = quarterEnd(y, q);
      deadline = lastWorkdayOnOrBefore(end);
    }
    return { year: y, q, end, deadline };
  }

  /* ---------------- 事件计算 ---------------- */
  function solarOccurrence(ev, year) {
    const dim = daysInSolarMonth(year, ev.month);
    return new Date(year, ev.month - 1, Math.min(ev.day, dim));
  }

  function lunarOccurrence(ev, year) {
    if (!LunarCN.supports(year)) return null;
    const leap = LunarCN.leapMonth(year);
    if (ev.isLeap && leap === ev.month) {
      const s = LunarCN.lunarToSolar(year, ev.month, ev.day, true);
      if (s) return new Date(s.y, s.m - 1, s.d);
    }
    let s = LunarCN.lunarToSolar(year, ev.month, ev.day, false);
    if (!s) {
      // 小月没有三十：按当月最后一天
      const last = LunarCN.daysInMonth(year, ev.month, false);
      s = LunarCN.lunarToSolar(year, ev.month, Math.min(ev.day, last), false);
    }
    return s ? new Date(s.y, s.m - 1, s.d) : null;
  }

  function nextAnniversary(ev, today) {
    const startYear = ev.startYear || today.getFullYear();
    const firstYear = today.getFullYear();
    const lastYear = ev.calendar === 'lunar' ? LUNAR_MAX : firstYear + 100;
    for (let y = firstYear; y <= lastYear; y++) {
      const date = ev.calendar === 'lunar' ? lunarOccurrence(ev, y) : solarOccurrence(ev, y);
      if (date && date >= today) return { date, year: y, ordinal: y - startYear };
    }
    return null;
  }

  const isSpecialOrdinal = (n) =>
    n > 0 && (n % 10 === 0 || n === 1 || n === 5 || n === 25 || n === 50);

  function buildModel(ev, today) {
    const catColor = CAT_COLORS[ev.category] || CAT_COLORS['其他'];
    const m = {
      id: ev.id, title: ev.title, kind: ev.kind, category: ev.category,
      catColor, note: ev.note || '', ev,
      dueDate: null, days: 0, ordinal: null, special: false,
      dateText: '', lunarText: '', active: false, startDate: null,
      stateText: '', stateKind: 'idle', leadText: '', bigText: '', bigClass: '',
      daysUnit: '天', sort: 0
    };

    if (ev.kind === 'anniversary') {
      const occ = nextAnniversary(ev, today);
      if (!occ) {
        m.dateText = '农历数据范围外';
        m.bigText = '—';
        m.stateText = '暂不支持';
        m.sort = 9e9;
        return m;
      }
      m.dueDate = occ.date;
      m.ordinal = occ.ordinal;
      m.special = isSpecialOrdinal(occ.ordinal);
      m.days = dayDiff(today, occ.date);
      m.dateText = `${fmtCN(occ.date)} · ${weekday(occ.date)}`;
      if (ev.calendar === 'lunar') {
        m.lunarText = LunarCN.describe(occ.year, ev.month, ev.day,
          ev.isLeap && LunarCN.leapMonth(occ.year) === ev.month);
      } else {
        const lunar = LunarCN.solarToLunar(occ.date.getFullYear(),
          occ.date.getMonth() + 1, occ.date.getDate());
        if (lunar) m.lunarText = LunarCN.describe(
          lunar.year, lunar.month, lunar.day, lunar.isLeap);
      }
      m.startDate = addDays(occ.date, -(ev.leadDays || 0));
      m.leadText = ev.leadDays > 0 ? `提前 ${ev.leadDays} 天提醒` : '当天提醒';
    } else if (ev.kind === 'countdown') {
      const d = fromISO(ev.date);
      m.dueDate = d;
      m.days = dayDiff(today, d);
      m.dateText = `${fmtCN(d)} · ${weekday(d)}`;
      const lunar = LunarCN.solarToLunar(d.getFullYear(), d.getMonth() + 1, d.getDate());
      if (lunar) m.lunarText = LunarCN.describe(lunar.year, lunar.month, lunar.day, lunar.isLeap);
      m.startDate = addDays(d, -(ev.leadDays || 0));
      m.leadText = ev.leadDays > 0 ? `提前 ${ev.leadDays} 天提醒` : '当天提醒';
    } else {
      let deadline;
      if (ev.taskRule === 'quarter') {
        deadline = currentQuarter(today).deadline;
        m.dateText = `${fmtCN(deadline)} · ${weekday(deadline)}`;
        m.leadText = `季末前 ${ev.leadWorkdays || 0} 个工作日提醒`;
        const lunar = LunarCN.solarToLunar(deadline.getFullYear(), deadline.getMonth() + 1, deadline.getDate());
        if (lunar) m.lunarText = LunarCN.describe(lunar.year, lunar.month, lunar.day, lunar.isLeap);
      } else {
        deadline = fromISO(ev.date);
        deadline = lastWorkdayOnOrBefore(deadline);
        m.dateText = `${fmtCN(deadline)} · ${weekday(deadline)}`;
        m.leadText = `截止前 ${ev.leadWorkdays || 0} 个工作日提醒`;
      }
      m.dueDate = deadline;
      m.days = dayDiff(today, deadline);
      m.overdue = m.days < 0;
      m.workdaysLeft = m.overdue ? 0 : workdaysBetween(today, deadline);
      m.daysUnit = '个工作日';
      m.startDate = workdaysBefore(deadline, ev.leadWorkdays || 0);
    }

    // 提醒窗口
    m.active = !m.overdue && today >= m.startDate && today <= m.dueDate;

    // 大数字
    if (ev.kind === 'task') {
      const left = m.workdaysLeft;
      if (m.overdue) { m.bigText = '已逾期 ' + (-m.days) + ' 天'; m.bigClass = 'past'; }
      else if (left === 0) { m.bigText = '今天截止'; m.bigClass = 'today'; }
      else { m.bigText = String(left); m.bigClass = ''; }
    } else if (m.days === 0) {
      m.bigText = '就是今天'; m.bigClass = 'today';
    } else if (m.days > 0) {
      m.bigText = String(m.days); m.bigClass = '';
    } else {
      m.bigText = `已过 ${-m.days} 天`; m.bigClass = 'past';
    }

    // 状态
    if (ev.kind === 'task' && m.overdue) {
      m.stateText = '已逾期 ' + (-m.days) + ' 天'; m.stateKind = 'done';
    } else if (ev.kind === 'countdown' && m.days < 0) {
      m.stateText = '已结束'; m.stateKind = 'done';
    } else if (m.days === 0) {
      m.stateText = '今天'; m.stateKind = 'active';
    } else if (m.active) {
      m.stateText = ev.kind === 'task'
        ? `还剩 ${m.workdaysLeft} 个工作日`
        : `还剩 ${m.days} 天`;
      m.stateKind = 'active';
    } else if (m.days > 0 && dayDiff(today, m.startDate) <= 7 && dayDiff(today, m.startDate) > 0) {
      m.stateText = `${dayDiff(today, m.startDate)} 天后开始提醒`;
      m.stateKind = 'soon';
    } else {
      m.stateText = ev.kind === 'task' ? `还有 ${m.workdaysLeft} 个工作日` : `还有 ${m.days} 天`;
      m.stateKind = 'idle';
    }

    m.sort = m.days >= 0 ? m.days : 100000 - m.days;
    return m;
  }

  /* ---------------- 渲染 ---------------- */
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  const VIEW_TITLE = { list: '倒数日', timeline: '时间轴', books: '倒数本', reminders: '提醒', archive: '归档与隐藏' };

  const BOOK_PALETTE = [
    { color: 'linear-gradient(160deg,#F2A0BC,#C25E86)', tint: '#FBEDF2' },
    { color: 'linear-gradient(160deg,#F0C77E,#C08A32)', tint: '#FBF2E0' },
    { color: 'linear-gradient(160deg,#8FD0C2,#3E8E7E)', tint: '#E9F5F1' },
    { color: 'linear-gradient(160deg,#A99CF0,#6F62CE)', tint: '#EFEDFB' },
    { color: 'linear-gradient(160deg,#8FB8F5,#3B7DD8)', tint: '#EAF1FE' },
    { color: 'linear-gradient(160deg,#B9BCC4,#7E8288)', tint: '#F0F1F3' }
  ];
  const DEFAULT_BOOKS = [
    { name: '纪念', emoji: '🎗', color: 'linear-gradient(160deg,#F09A86,#D2543C)', tint: '#FDEEEA' },
    { name: '爱情', emoji: '💗', color: 'linear-gradient(160deg,#F2A0BC,#C25E86)', tint: '#FBEDF2' },
    { name: '生日', emoji: '🎂', color: 'linear-gradient(160deg,#F0C77E,#C08A32)', tint: '#FBF2E0' },
    { name: '家庭', emoji: '🏠', color: 'linear-gradient(160deg,#8FD0C2,#3E8E7E)', tint: '#E9F5F1' },
    { name: '节日', emoji: '🎉', color: 'linear-gradient(160deg,#A99CF0,#6F62CE)', tint: '#EFEDFB' },
    { name: '工作', emoji: '💼', color: 'linear-gradient(160deg,#8FB8F5,#3B7DD8)', tint: '#EAF1FE' },
    { name: '其他', emoji: '📌', color: 'linear-gradient(160deg,#B9BCC4,#7E8288)', tint: '#F0F1F3' }
  ];
  const BOOK_EMOJI = ['📚', '🌱', '🎯', '✈️', '🍀', '🎵', '☕', '🐾', '💰', '🏃'];

  function books() {
    if (!Array.isArray(state.books) || !state.books.length) {
      state.books = DEFAULT_BOOKS.map((b) => ({ ...b }));
    }
    return state.books;
  }
  function bookOf(name) {
    const list = books();
    return list.find((b) => b.name === name) || list[list.length - 1];
  }

  function render() {
    renderAppbar();
    renderList();
    renderTimelineView();
    renderBooksView();
    renderRemindersView();
    renderArchiveView();
    syncHomeWidget();
  }

  // Keep the Android launcher widget in sync with the same sorted models as the home screen.
  function syncHomeWidget() {
    try {
      if (!window.AndroidBridge || !window.AndroidBridge.updateWidget) return;
      // Send a small rolling queue so the native widget can advance to the next event
      // when a date passes, even if the user has not opened the app again.
      const models = sortModels(activeEvents().map((ev) => buildModel(ev, TODAY)), 'soon')
        .filter((m) => m.dueDate && (m.kind === 'task' ? !m.overdue : m.days >= 0))
        .slice(0, 20)
        .map((m) => ({
          title: m.title,
          count: m.kind === 'task' ? Math.max(0, m.workdaysLeft) : m.days,
          unit: m.kind === 'task' ? '工作日' : '天',
          date: m.dateText,
          targetDate: toISO(m.dueDate)
        }));
      const todayKey = toISO(TODAY);
      // Native widget counting is deliberately bounded to the same 100-year
      // horizon as its date iteration guard. Far-future tasks remain in the
      // item list but are skipped natively instead of triggering huge JS loops.
      const taskModels = models.filter((item) => item.unit === '工作日' && item.targetDate
        && dayDiff(TODAY, fromISO(item.targetDate)) < 36600);
      const maxDateKey = taskModels.reduce((max, item) =>
        item.targetDate > max ? item.targetDate : max, todayKey);
      const maxYear = Number(maxDateKey.slice(0, 4));
      // JS is the single source of truth for workday rules. Send the resolved
      // workday calendar to Android; Java only counts the supplied true dates.
      const workdayDates = [];
      if (taskModels.length) {
        let cursor = addDays(TODAY, 1);
        const end = fromISO(maxDateKey);
        let generatedDays = 0;
        while (cursor <= end && generatedDays < 36600) {
          if (isWorkday(cursor)) workdayDates.push(toISO(cursor));
          cursor = addDays(cursor, 1);
          generatedDays++;
        }
      }
      const widgetData = {
        items: models,
        workdayDates
      };
      window.AndroidBridge.updateWidget(JSON.stringify(widgetData));
    } catch (e) {
      // A widget update must never interrupt normal app rendering.
    }
  }

  function renderAppbar() {
    $('#appbarTitle').textContent = VIEW_TITLE[ui.view] || '倒数日';
    $('#btnArchiveTop').hidden = ui.view !== 'list';
    $$('.tab-item[data-view]').forEach((t) => t.classList.toggle('active', t.dataset.view === ui.view));
    $$('.screen > section').forEach((s) => {
      s.hidden = s.id !== 'view' + ui.view.charAt(0).toUpperCase() + ui.view.slice(1);
    });
  }

  function activeEvents() {
    return state.events.filter((e) => !e.archived);
  }

  function renderList() {
    const all = activeEvents();
    const models = all.map((ev) => buildModel(ev, TODAY));
    const counts = {};
    models.forEach((m) => { counts[m.category] = (counts[m.category] || 0) + 1; });

    renderChips(models, counts);

    const list = sortModels(
      ui.book === 'all' ? models : models.filter((m) => m.category === ui.book),
      ui.sort
    );
    renderHeadline(list);

    const wrap = $('#dayList');
    const empty = $('#emptyState');
    if (!list.length) {
      wrap.innerHTML = '';
      empty.hidden = false;
      empty.querySelector('h3').textContent = ui.book === 'all' ? '还没有倒数日' : '这本还是空的';
      empty.querySelector('p').textContent = ui.book === 'all'
        ? '添加一个值得期待的日子，它会在这里排成清单。'
        : '在这本里新建一条，或切换到其他倒数本。';
    } else {
      empty.hidden = true;
      wrap.innerHTML = list.map((m) => rowHTML(m)).join('');
    }
    $('#syncNote').textContent = `共 ${all.length} 条 · 数据保存在本机 App · ${fmtCN(TODAY)} ${weekday(TODAY)}`;
  }

  function renderHeadline(list) {
    const first = list.find((m) => m.ev.pinned) ||
      list.find((m) => (m.kind === 'task' ? !m.overdue : m.days >= 0)) || list[0];
    const numEl = $('#hlNum');
    const tagEl = $('#hlTag');
    if (!first) {
      $('#hlTitle').textContent = '还没有倒数日';
      $('#hlSub').textContent = '从中间的加号开始';
      numEl.className = 'hl-num';
      numEl.textContent = '—';
      tagEl.className = 'hl-tag';
      tagEl.textContent = '天';
      return;
    }
    const isTask = first.kind === 'task';
    const future = isTask ? !first.overdue : first.days >= 0;
    const n = isTask ? (first.overdue ? -first.days : Math.max(0, first.workdaysLeft)) : Math.abs(first.days);

    $('#hlTitle').textContent = `${first.title} ${future ? '还有' : '已经'}`;
    $('#hlSub').textContent = isTask ? `截止 ${first.dateText}` : `目标日：${first.dateText}`;
    numEl.className = 'hl-num' + (!future ? ' past' : n === 0 ? ' today' : '');
    numEl.textContent = n === 0 ? '今天' : String(n);
    tagEl.className = 'hl-tag' + (n === 0 ? '' : isTask ? ' green' : future ? ' blue' : ' orange');
    tagEl.textContent = n === 0 ? (isTask ? '截止' : '就是今天') : isTask ? '工作日' : '天';
  }

  function renderChips(models, counts) {
    const items = [{ name: 'all', label: '全部', n: models.length }];
    books().forEach((b) => {
      if (counts[b.name]) items.push({ name: b.name, label: b.name, n: counts[b.name] });
    });
    Object.keys(counts).forEach((name) => {
      if (!items.some((it) => it.name === name)) items.push({ name, label: name, n: counts[name] });
    });
    if (ui.book !== 'all' && !items.some((it) => it.name === ui.book)) ui.book = 'all';
    $('#chips').innerHTML = items.map((it) => `<button class="chip ${ui.book === it.name ? 'active' : ''}" data-book="${esc(it.name)}">${esc(it.label)}<span class="n">${it.n}</span></button>`).join('');
  }

  function rowHTML(m, opts = {}) {
    const isTask = m.kind === 'task';
    const isArchived = !!opts.archived || !!m.ev.archived;
    const passed = isTask ? !!m.overdue : m.days < 0;
    const n = isTask ? (passed ? -m.days : Math.max(0, m.workdaysLeft || 0)) : Math.abs(m.days);
    let cls = isArchived ? 'archived' : passed ? 'past' : n === 0 ? 'today' : isTask ? 'task' : 'future';
    const unit = passed && isTask ? '逾期天' : n === 0 ? '' : isTask ? '工作日' : '天';

    const meta = m.dueDate ? fmtCN(m.dueDate) : m.dateText;
    const anniversaryText = m.kind === 'anniversary' && m.ordinal != null && m.ordinal >= 0
      ? (m.ordinal === 0 ? '起点' : `第 ${m.ordinal} 周年`)
      : '';
    const sfx = isArchived ? '' : (passed || (isTask && m.workdaysLeft === 0) ? '已经' : '还有');
    const numberText = n === 0 && !isArchived ? '今天' : String(n);
    const numberClass = numberText.length >= 5 ? ' num-long' : numberText.length === 4 ? ' num-medium' : '';

    return `<button class="day-row" data-id="${esc(m.id)}">
      <span class="row-drag-handle" aria-label="长按拖动排序" title="长按拖动排序"><span></span><span></span><span></span></span>
      <span class="row-main">
        <span class="row-name">${esc(m.title)}${sfx ? `<span class="sfx"> ${sfx}</span>` : ''}</span>
        <span class="row-meta">${esc(meta)}${anniversaryText ? ` · ${esc(anniversaryText)}` : ''}</span>
      </span>
      <span class="row-block ${cls}">
        <span class="num${numberClass}">${esc(numberText)}</span>${unit ? `<span class="unit">${unit}</span>` : ''}
      </span>
    </button>`;
  }

  function sortModels(list, mode) {
    const arr = list.slice();
    arr.sort((a, b) => {
      // The saved manual order is authoritative; pinning only affects the headline.
      const orderDiff = Number(a.ev.order || 0) - Number(b.ev.order || 0);
      if (orderDiff) return orderDiff;
      if (mode === 'name') {
        const nameDiff = a.title.localeCompare(b.title, 'zh-Hans-CN');
        if (nameDiff) return nameDiff;
      }
      if (mode === 'created') {
        const createdOrder = Number(b.ev.createdAt || 0) - Number(a.ev.createdAt || 0);
        if (createdOrder) return createdOrder;
      }
      const createdDiff = Number(a.ev.createdAt || 0) - Number(b.ev.createdAt || 0);
      if (createdDiff) return createdDiff;
      const stableId = String(a.ev.id || '').localeCompare(String(b.ev.id || ''));
      if (stableId) return stableId;
      return a.sort - b.sort;
    });
    return arr;
  }

  function orderedActiveEvents() {
    return activeEvents().slice().sort((a, b) => {
      const orderDiff = Number(a.order || 0) - Number(b.order || 0);
      if (orderDiff) return orderDiff;
      const createdDiff = Number(a.createdAt || 0) - Number(b.createdAt || 0);
      return createdDiff || String(a.id || '').localeCompare(String(b.id || ''));
    });
  }

  function persistEventOrder(ordered) {
    ordered.forEach((ev, index) => { ev.order = index; });
    if (!save()) { render(); return false; }
    render();
    return true;
  }

  function reorderEvent(id, targetId, after = false) {
    if (!id || !targetId || id === targetId) return false;
    const ordered = orderedActiveEvents();
    const from = ordered.findIndex((ev) => ev.id === id);
    const to = ordered.findIndex((ev) => ev.id === targetId);
    if (from < 0 || to < 0) return false;
    const [moving] = ordered.splice(from, 1);
    let insertAt = ordered.findIndex((ev) => ev.id === targetId);
    if (insertAt < 0) return false;
    if (after) insertAt += 1;
    ordered.splice(insertAt, 0, moving);
    if (!persistEventOrder(ordered)) return false;
    toast('顺序已保存');
    return true;
  }

  function moveEvent(id, direction) {
    const ordered = orderedActiveEvents();
    const index = ordered.findIndex((ev) => ev.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ordered.length) return;
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    if (!persistEventOrder(ordered)) return;
    openEditor(id);
  }

  /* ---------------- 倒数本 ---------------- */
  function recentOf(name) {
    const list = activeEvents()
      .filter((e) => !name || e.category === name)
      .map((e) => buildModel(e, TODAY))
      .filter((m) => (m.kind === 'task' ? m.workdaysLeft >= 0 : m.days >= 0))
      .sort((a, b) => a.sort - b.sort);
    const m = list[0];
    if (!m) return '';
    return `${m.title} 还有 ${m.kind === 'task' ? m.workdaysLeft + ' 个工作日' : m.days + ' 天'}`;
  }

  function bookRow(id, emoji, name, n, recent, tint) {
    return `<button class="book-row" data-book="${esc(id)}">
      <span class="book-ic" style="background:${tint || '#F0F1F3'}">${esc(emoji)}</span>
      <span class="book-name">${esc(name)}</span>
      <span class="book-count">${n}</span>
      <span class="book-recent">${esc(recent)}</span>
      <span class="book-arrow">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 6 6 6-6 6"/></svg>
      </span>
    </button>`;
  }

  function renderTimelineView() {
    const allModels = activeEvents()
      .map((ev) => buildModel(ev, TODAY))
      .filter((model) => model.dueDate instanceof Date && !Number.isNaN(model.dueDate.getTime()))
      .sort((a, b) => a.dueDate - b.dueDate || a.title.localeCompare(b.title, 'zh-Hans-CN'));

    const past = allModels.filter((model) => model.dueDate < TODAY).length;
    const today = allModels.filter((model) => model.dueDate.getTime() === TODAY.getTime()).length;
    const future = allModels.length - past - today;
    $('#timelineSummary').innerHTML = [
      '<span><b>' + allModels.length + '</b> 条记录</span>',
      '<span><b>' + past + '</b> 已过去</span>',
      '<span><b>' + today + '</b> 今天</span>',
      '<span><b>' + future + '</b> 即将到来</span>'
    ].join('');

    const categorySelect = $('#timelineCategory');
    const categories = books().map((book) => book.name);
    if (!categories.includes(ui.timelineCategory)) ui.timelineCategory = 'all';
    categorySelect.innerHTML = '<option value="all">全部类别</option>' +
      categories.map((name) => '<option value="' + esc(name) + '">' + esc(name) + '</option>').join('');
    categorySelect.value = ui.timelineCategory;
    if ($('#timelineSearch').value !== ui.timelineQuery) $('#timelineSearch').value = ui.timelineQuery;
    $$('[data-timeline-range]').forEach((button) => {
      const selected = button.dataset.timelineRange === ui.timelineRange;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });

    const query = ui.timelineQuery.trim().toLocaleLowerCase();
    const models = allModels.filter((model) => {
      const delta = dayDiff(TODAY, model.dueDate);
      if (ui.timelineRange === 'past' && delta >= 0) return false;
      if (ui.timelineRange === 'upcoming' && delta < 0) return false;
      if (ui.timelineCategory !== 'all' && model.category !== ui.timelineCategory) return false;
      if (query) {
        const haystack = [model.title, model.category, model.note, model.lunarText]
          .join(' ').toLocaleLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    $('#timelineResultCount').textContent = '显示 ' + models.length + ' / ' + allModels.length + ' 条';
    if (!models.length) {
      $('#timelineList').innerHTML = '<div class="timeline-empty">没有符合条件的记录。<br>试试切换时间范围、类别或清空搜索词。</div>';
      return;
    }

    const groups = new Map();
    for (const model of models) {
      const key = model.dueDate.getFullYear() + '-' + pad(model.dueDate.getMonth() + 1);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(model);
    }
    const html = [];
    for (const [key, items] of groups) {
      const [year, month] = key.split('-').map(Number);
      html.push('<section class="timeline-month"><h3>' + year + '年' + month + '月</h3><div class="timeline-entries">');
      for (const model of items) {
        const delta = dayDiff(TODAY, model.dueDate);
        const status = delta < 0 ? 'past' : delta === 0 ? 'today' : 'future';
        const statusText = delta < 0 ? '已过去 ' + (-delta) + ' 天' : delta === 0 ? '今天' : '还有 ' + delta + ' 天';
        const lunarLine = model.lunarText
          ? '<div class="timeline-event-lunar"><span>农历</span>' + esc(model.lunarText) + '</div>'
          : '';
        html.push('<div class="timeline-entry ' + status + '"><div class="timeline-date"><b>' +
          model.dueDate.getDate() + '</b><span>' + weekday(model.dueDate) +
          '</span></div><div class="timeline-content"><div class="timeline-event-title">' +
          esc(model.title) + '</div><div class="timeline-event-meta">' + esc(model.category || '其他') +
          ' · ' + esc(model.kind === 'task' ? '工作事务' : model.kind === 'anniversary' ? '纪念日' : '倒数日') +
          ' · ' + esc(fmtCN(model.dueDate)) +
          '</div>' + lunarLine + '<div class="timeline-event-status">' + statusText +
          (model.kind === 'task' ? ' · ' + model.workdaysLeft + ' 个工作日' : '') +
          '</div></div><button class="timeline-edit" data-id="' + esc(model.id) + '" aria-label="编辑 ' +
          esc(model.title) + '">›</button></div>');
      }
      html.push('</div></section>');
    }
    $('#timelineList').innerHTML = html.join('');
  }
  function renderBooksView() {
    const items = books();
    const all = activeEvents();
    const counts = {};
    all.forEach((e) => { counts[e.category] = (counts[e.category] || 0) + 1; });

    const shelf = [`<button class="book-card add" id="btnAddBook"><span class="plus">＋</span><span>添加<br>新倒数本</span></button>`];
    items.forEach((b, index) => {
      const palette = BOOK_PALETTE[index % BOOK_PALETTE.length];
      shelf.push(`<button class="book-card" data-book="${esc(b.name)}" style="--bk:${palette.color}">
        <span class="bk-emoji">${esc(b.emoji || '📚')}</span>
        <span class="bk-name">${esc(b.name)}</span>
        <span class="bk-count">${counts[b.name] || 0}</span>
      </button>`);
    });
    $('#shelf').innerHTML = shelf.join('');

    const rows = [bookRow('all', '🌍', '全部', all.length, recentOf(null), '#EAF1FE')];
    items.forEach((b, index) => {
      const palette = BOOK_PALETTE[index % BOOK_PALETTE.length];
      rows.push(bookRow(b.name, b.emoji || '📚', b.name, counts[b.name] || 0, recentOf(b.name), palette.tint));
    });
    rows.push(bookRow('archive', '🗂', '归档与隐藏', state.events.filter((e) => e.archived).length, '', '#F0F1F3'));
    $('#bookRows').innerHTML = rows.join('');
  }

  /* ---------------- 提醒 ---------------- */
  function renderRemindersView() {
    const models = activeEvents().map((ev) => buildModel(ev, TODAY));
    const active = models.filter((m) => m.active).sort((a, b) => a.days - b.days);
    const upcoming = models
      .filter((m) => !m.active && m.startDate && m.startDate > TODAY && dayDiff(TODAY, m.startDate) <= 7)
      .sort((a, b) => dayDiff(TODAY, a.startDate) - dayDiff(TODAY, b.startDate))
      .slice(0, 5);

    const rows = [];
    for (const m of active) {
      const right = m.kind === 'task'
        ? m.workdaysLeft === 0 ? '今天' : `${m.workdaysLeft} 个工作日`
        : m.days === 0 ? '今天' : `${m.days} 天`;
      rows.push(`<button class="reminder-item" data-id="${esc(m.id)}" style="--cat:${m.catColor}">
        <span class="ri-rail"></span>
        <span class="ri-body"><span class="ri-title">${esc(m.title)}</span><span class="ri-sub">${esc(m.dateText)} · ${esc(m.leadText)}</span></span>
        <span class="ri-days">${esc(right)}</span>
      </button>`);
    }
    for (const m of upcoming) {
      rows.push(`<button class="reminder-item" data-id="${esc(m.id)}" style="--cat:${m.catColor}">
        <span class="ri-rail" style="opacity:.35"></span>
        <span class="ri-body"><span class="ri-title">${esc(m.title)}</span><span class="ri-sub">${esc(m.dateText)} · ${esc(m.leadText)}</span></span>
        <span class="ri-days idle">${dayDiff(TODAY, m.startDate)} 天后</span>
      </button>`);
    }
    $('#reminderList').innerHTML = rows.length
      ? rows.join('')
      : '<div class="reminder-empty">暂时没有需要提醒的事项。<br>事件进入提醒窗口后会出现在这里。</div>';

    renderQuarterCards();
  }

  function quarterCard(year, q) {
    const end = quarterEnd(year, q);
    const deadline = lastWorkdayOnOrBefore(end);
    const lead = state.settings.quarterLeadWorkdays;
    const start = workdaysBefore(deadline, lead);
    const left = workdaysBetween(TODAY, deadline);
    const isCurrent = TODAY >= start && TODAY <= deadline;
    const passed = deadline < TODAY;
    const total = Math.max(1, workdaysBetween(new Date(year, (q - 1) * 3, 1), deadline));
    const done = Math.min(total, workdaysBetween(new Date(year, (q - 1) * 3, 1), TODAY));
    const pct = passed ? 100 : Math.round((done / total) * 100);

    return `<div class="quarter-item ${isCurrent ? 'is-current' : ''}">
      <div class="q-label"><span>${year} · Q${q}</span><span class="q-state">${isCurrent ? '提醒中' : passed ? '已结束' : ''}</span></div>
      <div class="q-date">${fmtShort(deadline)}</div>
      <div class="q-sub">提醒 ${fmtShort(start)} 起${end.getTime() !== deadline.getTime() ? ' · 季末顺延' : ''}</div>
      <div class="q-work ${left <= lead && !passed ? 'warn' : ''}">${passed ? '已截止' : left === 0 ? '今天截止' : `还剩 ${left} 个工作日`}</div>
      <div class="q-bar"><i style="width:${pct}%"></i></div>
    </div>`;
  }

  function renderQuarterCards() {
    const first = currentQuarter(TODAY);
    let y = first.year, q = first.q;
    const cards = [];
    for (let i = 0; i < 4; i++) {
      cards.push(quarterCard(y, q));
      q += 1;
      if (q > 4) { q = 1; y += 1; }
    }
    $('#quarterGrid').innerHTML = cards.join('');
    const lead = state.settings.quarterLeadWorkdays;
    $('#quarterRuleNote').textContent = lead > 0
      ? `按季末前 ${lead} 个工作日启动提醒；季末遇非工作日自动顺延。`
      : '季末当天提醒；季末遇非工作日自动顺延。';
  }

  /* ---------------- 归档 ---------------- */
  function renderArchiveView() {
    const archived = state.events.filter((e) => e.archived).map((e) => buildModel(e, TODAY));
    $('#archiveList').innerHTML = archived.length
      ? archived.map((m) => rowHTML(m, { archived: true })).join('')
      : '<div class="reminder-empty">还没有归档的倒数日。<br>编辑一条记录，点「归档」即可移到这里。</div>';
  }

  /* ---------------- 弹窗：编辑 ---------------- */
  let form = { kind: 'anniversary', calendar: 'solar', taskRule: 'quarter' };

  const editModal = $('#editModal');
  const settingsModal = $('#settingsModal');

  function openModal(el) { el.hidden = false; document.body.style.overflow = 'hidden'; }
  function closeModal(el) {
    el.hidden = true;
    if (editModal.hidden && settingsModal.hidden) document.body.style.overflow = '';
  }

  function fillSelect(el, items) {
    el.innerHTML = items.map((it) => `<option value="${esc(it[0])}">${esc(it[1])}</option>`).join('');
  }

  function initFormOptions() {
    fillSelect($('#fMonth'), Array.from({ length: 12 }, (_, i) => [i + 1, `${i + 1} 月`]));
    fillSelect($('#fDay'), Array.from({ length: 31 }, (_, i) => [i + 1, `${i + 1} 日`]));
    fillSelect($('#fLunarMonth'), LunarCN.MONTH_NAMES.map((n, i) => [i + 1, n]));
    fillSelect($('#fLunarDay'), LunarCN.DAY_NAMES.map((n, i) => [i + 1, n]));
    fillSelect($('#fCategory'), books().map((b) => [b.name, `${b.emoji} ${b.name}`]));
  }

  function setSeg(container, attr, value) {
    $$(`#${container} button`).forEach((b) => b.classList.toggle('active', b.dataset[attr] === value));
  }

  function syncFormPanels() {
    $$('.kind-panel').forEach((p) => { p.hidden = p.dataset.panel !== form.kind; });
    $('#annivSolarFields').hidden = form.calendar !== 'solar';
    $('#annivLunarFields').hidden = form.calendar !== 'lunar';
    $('#taskDateField').hidden = form.taskRule !== 'custom';

    const lead = $('#fLead');
    if (form.kind === 'task') {
      $('#leadLabel').textContent = '提前提醒（工作日）';
      fillSelect(lead, [[0, '截止日当天'], [1, '1 个工作日'], [2, '2 个工作日'], [3, '3 个工作日'], [5, '5 个工作日'], [10, '10 个工作日']]);
    } else {
      $('#leadLabel').textContent = '提前提醒';
      fillSelect(lead, [[0, '当天提醒'], [1, '提前 1 天'], [3, '提前 3 天'], [7, '提前 7 天'], [14, '提前 14 天'], [30, '提前 30 天']]);
    }
    $('#quarterHint').hidden = form.taskRule !== 'quarter' || form.kind !== 'task';
  }

  function openEditor(id) {
    const ev = id ? state.events.find((e) => e.id === id) : null;
    $('#editForm').reset();
    $('#fId').value = ev ? ev.id : '';
    $('#editTitle').textContent = ev ? '编辑' : '新建';
    $('#btnDelete').hidden = !ev;
    $('#btnArchive').hidden = !ev;
    $('#btnArchive').textContent = ev && ev.archived ? '恢复' : '归档';

    const today = TODAY;
    form = ev
      ? { kind: ev.kind, calendar: ev.calendar || 'solar', taskRule: ev.taskRule || 'quarter' }
      : { kind: 'anniversary', calendar: 'solar', taskRule: 'quarter' };

    setSeg('kindSeg', 'kind', form.kind);
    setSeg('calendarSeg', 'cal', form.calendar);
    setSeg('taskSeg', 'rule', form.taskRule);
    syncFormPanels();

    $('#fTitle').value = ev ? ev.title : '';
    $('#fCategory').value = ev ? ev.category : (form.kind === 'task' ? '工作' : '纪念');
    $('#fNote').value = ev ? (ev.note || '') : '';
    $('#fPinned').checked = !!(ev && ev.pinned);
    $('#eventOrderControls').hidden = !ev || !!ev.archived;

    if (ev && ev.kind === 'anniversary') {
      if (ev.calendar === 'lunar') {
        $('#fLunarMonth').value = ev.month;
        $('#fLunarDay').value = ev.day;
        $('#fLunarYear').value = ev.startYear || today.getFullYear();
        $('#fLeap').checked = !!ev.isLeap;
      } else {
        $('#fMonth').value = ev.month;
        $('#fDay').value = ev.day;
        $('#fStartYear').value = ev.startYear || today.getFullYear();
      }
    } else if (ev && ev.kind === 'countdown') {
      $('#fDate').value = ev.date;
    } else if (ev && ev.kind === 'task') {
      if (ev.taskRule === 'custom') $('#fTaskDate').value = ev.date;
    } else {
      $('#fMonth').value = today.getMonth() + 1;
      $('#fDay').value = today.getDate();
      $('#fStartYear').value = today.getFullYear();
      $('#fLunarMonth').value = 8;
      $('#fLunarDay').value = 15;
      $('#fLunarYear').value = today.getFullYear();
      $('#fDate').value = toISO(addDays(today, 30));
      $('#fTaskDate').value = toISO(addDays(today, 30));
    }

    const leadValue = ev
      ? (ev.kind === 'task' ? (ev.leadWorkdays ?? 3) : (ev.leadDays ?? 3))
      : (form.kind === 'task' ? state.settings.quarterLeadWorkdays : 3);
    $('#fLead').value = String(leadValue);

    updateLunarHint();
    openModal(editModal);
    setTimeout(() => $('#fTitle').focus(), 60);
  }

  function updateLunarHint() {
    const y = Number($('#fLunarYear').value);
    const hint = $('#lunarHint');
    if (!y) {
      hint.className = 'hint';
      hint.textContent = `农历数据覆盖 ${LUNAR_MIN}—${LUNAR_MAX}。小月没有三十时，按当月最后一天（廿九）计算。`;
      return;
    }
    if (!lunarYearOK(y)) {
      hint.className = 'hint warn';
      hint.textContent = `农历数据仅覆盖 ${LUNAR_MIN}—${LUNAR_MAX} 年。1901—2100 年数据由 ChineseZodiac.com 月份初一资料构建，并以香港天文台对照表校验。`;
      return;
    }
    const leap = LunarCN.leapMonth(y);
    const m = Number($('#fLunarMonth').value);
    const d = Number($('#fLunarDay').value);
    const leapNote = leap ? `该年闰${LunarCN.MONTH_NAMES[leap - 1]}` : '该年无闰月';
    const dim = LunarCN.daysInMonth(y, m, false);
    const dayNote = d > dim ? `该月为小月（${dim} 天），将按 ${LunarCN.DAY_NAMES[dim - 1]} 计算` : '';
    hint.className = 'hint';
    hint.textContent = `${leapNote}。${dayNote || `该月 ${dim} 天。`} 数据范围 ${LUNAR_MIN}—${LUNAR_MAX}。`;
  }

  function submitForm(e) {
    e.preventDefault();
    const title = $('#fTitle').value.trim();
    if (!title) { toast('给这个日子起个名字'); $('#fTitle').focus(); return; }

    const base = {
      title,
      kind: form.kind,
      category: $('#fCategory').value,
      note: $('#fNote').value.trim(),
      pinned: $('#fPinned').checked
    };
    const editing = state.events.find((x) => x.id === $('#fId').value);

    if (form.kind === 'anniversary') {
      base.calendar = form.calendar;
      if (form.calendar === 'solar') {
        base.month = Number($('#fMonth').value);
        base.day = Number($('#fDay').value);
        const sy = Number($('#fStartYear').value);
        base.startYear = sy >= 1900 && sy <= 2100 ? sy : TODAY.getFullYear();
        base.leadDays = Number($('#fLead').value);
      } else {
        base.month = Number($('#fLunarMonth').value);
        base.day = Number($('#fLunarDay').value);
        base.isLeap = $('#fLeap').checked;
        const sy = Number($('#fLunarYear').value);
        if (!lunarYearOK(sy)) {
          toast(`农历起始年需在 ${LUNAR_MIN}—${LUNAR_MAX} 之间`);
          $('#fLunarYear').focus();
          return;
        }
        base.startYear = sy;
        base.leadDays = Number($('#fLead').value);
        if (base.isLeap && LunarCN.leapMonth(sy) !== base.month) {
          toast('该年没有这个闰月，已按平月保存');
          base.isLeap = false;
        }
        const dim = LunarCN.daysInMonth(sy, base.month, false);
        if (base.day > dim) base.day = dim;
      }
    } else if (form.kind === 'countdown') {
      if (!$('#fDate').value) { toast('请选择目标日期'); return; }
      base.date = $('#fDate').value;
      base.leadDays = Number($('#fLead').value);
    } else {
      base.taskRule = form.taskRule;
      base.leadWorkdays = Number($('#fLead').value);
      if (form.taskRule === 'custom') {
        if (!$('#fTaskDate').value) { toast('请选择截止日期'); return; }
        base.date = $('#fTaskDate').value;
      }
    }

    // 置顶采用单选语义：新置顶项自动取消其他事件的置顶。
    if (base.pinned) {
      state.events.forEach((ev) => { ev.pinned = false; });
    }

    if (editing) {
      Object.assign(editing, base, { createdAt: editing.createdAt || Date.now() });
    } else {
      const nextOrder = state.events.reduce((max, ev) => Math.max(max, Number(ev.order) || 0), -1) + 1;
      state.events.push(Object.assign({ id: uid(), createdAt: Date.now(), order: nextOrder, pinned: false }, base));
    }
    if (!save()) { render(); return; }
    render();
    closeModal(editModal);
    toast(editing ? '已保存' : '已添加');
  }

  function deleteEvent(id) {
    const ev = state.events.find((e) => e.id === id);
    if (!ev) return;
    if (!confirm(`删除「${ev.title}」？`)) return;
    state.events = state.events.filter((e) => e.id !== id);
    if (!save()) { render(); return; }
    render();
    closeModal(editModal);
    toast('已删除');
  }

  /* ---------------- 设置 ---------------- */
  function applyTheme() {
    const mode = ['system', 'light', 'dark'].includes(state.settings.themeMode) ? state.settings.themeMode : 'system';
    const dark = mode === 'dark' || (mode === 'system' &&
      !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches));
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const meta = document.getElementById('themeColorMeta');
    if (meta) meta.setAttribute('content', dark ? '#151922' : '#2E7CF6');
  }

  if (window.matchMedia) {
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemThemeChange = () => { if (state.settings.themeMode === 'system') applyTheme(); };
    if (systemTheme.addEventListener) systemTheme.addEventListener('change', onSystemThemeChange);
    else if (systemTheme.addListener) systemTheme.addListener(onSystemThemeChange);
  }

  function openSettings() {
    const s = state.settings;
    $('#setThemeMode').value = ['system', 'light', 'dark'].includes(s.themeMode) ? s.themeMode : 'system';
    $('#setNotifyEnabled').checked = s.notificationsEnabled !== false;
    $('#setReminderTime').value = `${pad(s.reminderHour == null ? 9 : s.reminderHour)}:${pad(s.reminderMinute == null ? 0 : s.reminderMinute)}`;
    $('#setQuarterLead').value = String(s.quarterLeadWorkdays);
    $('#setWorkdayMode').value = s.workdayMode || (s.useAutoHolidays ? 'china' : 'weekends');
    $('#setHolidays').value = s.extraHolidays.join('\n');
    $('#setWorkdays').value = s.extraWorkdays.join('\n');
    $('#dataRangeNote').textContent = `农历数据 ${LUNAR_MIN}—${LUNAR_MAX} 年（内置），数据由 ChineseZodiac.com 月份初一资料构建，并以香港天文台对照表校验。数据保存在本机。`;
    updateNotifyUI();
    openModal(settingsModal);
  }

  function parseDateList(text) {
    const entries = String(text || '').split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean);
    const invalid = entries.filter((x) => !isValidISODate(x));
    if (invalid.length) throw new Error('日期格式无效：' + invalid.slice(0, 3).join('、') + (invalid.length > 3 ? '…' : ''));
    return Array.from(new Set(entries)).sort();
  }

  function saveSettings() {
    let extraHolidays, extraWorkdays;
    try {
      extraHolidays = parseDateList($('#setHolidays').value);
      extraWorkdays = parseDateList($('#setWorkdays').value);
    } catch (e) {
      toast(e.message);
      return;
    }
    const overlap = extraHolidays.filter((date) => extraWorkdays.includes(date));
    if (overlap.length) {
      toast('同一天不能同时设为休息日和补班日：' + overlap.slice(0, 2).join('、'));
      return;
    }
    state.settings.themeMode = ['system', 'light', 'dark'].includes($('#setThemeMode').value) ? $('#setThemeMode').value : 'system';
    state.settings.notificationsEnabled = $('#setNotifyEnabled').checked;
    const reminderTime = $('#setReminderTime').value || '09:00';
    const [reminderHour, reminderMinute] = reminderTime.split(':').map(Number);
    state.settings.reminderHour = Number.isInteger(reminderHour) && reminderHour >= 0 && reminderHour <= 23 ? reminderHour : 9;
    state.settings.reminderMinute = Number.isInteger(reminderMinute) && reminderMinute >= 0 && reminderMinute <= 59 ? reminderMinute : 0;
    state.settings.quarterLeadWorkdays = Number($('#setQuarterLead').value);
    state.settings.workdayMode = $('#setWorkdayMode').value;
    state.settings.useAutoHolidays = state.settings.workdayMode === 'china';
    state.settings.extraHolidays = extraHolidays;
    state.settings.extraWorkdays = extraWorkdays;
    holidayCache.clear();
    if (!save()) {
      updateNotifyUI();
      render();
      return;
    }
    applyTheme();
    updateNotifyUI();
    render();
  }

  function exportData() {
    try {
      const envelope = DataTransferKit.makeEnvelope('daysmatter-backup', state, DATA_SCHEMA_VERSION);
      const text = JSON.stringify(envelope, null, 2);
      if (window.AndroidBridge && AndroidBridge.saveText) {
        AndroidBridge.saveText(`刻度备份-${toISO(TODAY)}.json`, text);
        toast('已导出带完整性校验的备份');
        return;
      }
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `刻度备份-${toISO(TODAY)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('已导出带完整性校验的备份');
    } catch (error) {
      toast('导出失败：' + error.message);
    }
  }

  function mergeImportedState(imported) {
    const merged = JSON.parse(JSON.stringify(state));
    const existing = new Map(merged.events.map((event) => [event.id, event]));
    let added = 0, skipped = 0, conflicts = 0;
    let nextOrder = merged.events.reduce((max, event) => Math.max(max, Number(event.order) || 0), -1) + 1;
    for (const source of imported.events) {
      const event = JSON.parse(JSON.stringify(source));
      const current = existing.get(event.id);
      if (current && JSON.stringify(current) === JSON.stringify(event)) { skipped++; continue; }
      if (current) {
        conflicts++;
        event.id = uid();
      }
      event.order = nextOrder++;
      merged.events.push(event);
      existing.set(event.id, event);
      added++;
    }
    const localBooks = Array.isArray(merged.books) ? merged.books : [];
    const incomingBooks = Array.isArray(imported.books) ? imported.books : [];
    const names = new Set(localBooks.map((book) => book.name));
    for (const book of incomingBooks) {
      if (!names.has(book.name)) { localBooks.push(JSON.parse(JSON.stringify(book))); names.add(book.name); }
    }
    merged.books = localBooks.length ? localBooks : null;
    // 合并模式保留本机提醒、时间与工作日偏好，避免另一台设备覆盖本机设置。
    return { state: merged, added, skipped, conflicts };
  }

  function applyImportedState(imported, mode) {
    const previous = state;
    let next = imported;
    let summary = '';
    if (mode === 'merge') {
      const result = mergeImportedState(imported);
      next = result.state;
      summary = `合并预览：新增 ${result.added} 条，重复跳过 ${result.skipped} 条，ID 冲突另存为新事件 ${result.conflicts} 条。倒数本按名称合并；本机设置保留。是否继续？`;
    } else {
      summary = `覆盖预览：将用备份中的 ${imported.events.length} 条事件、倒数本和设置替换本机数据。当前数据会先自动备份。是否继续？`;
    }
    if (!window.confirm(summary)) return false;
    state = next;
    if (!save()) {
      state = previous;
      throw new Error('保存失败，已保留当前数据');
    }
    render();
    closeModal(settingsModal);
    toast(mode === 'merge' ? '已合并数据' : '已覆盖导入数据');
    return true;
  }

  function parseImportObject(parsed) {
    // 新格式带校验值；旧版 daysmatter-backup 与裸 state JSON 继续兼容。
    return normalizeState(DataTransferKit.unwrap(parsed));
  }

  function importData(file, mode) {
    if (!file || !Number.isFinite(file.size) || file.size > 2 * 1024 * 1024) {
      toast('备份文件为空或超过 2 MB 限制');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = parseImportObject(JSON.parse(reader.result));
        applyImportedState(imported, mode);
      } catch (err) {
        toast('导入失败：' + err.message);
      }
    };
    reader.onerror = () => toast('读取备份文件失败');
    reader.readAsText(file);
  }

  async function createSyncCode() {
    try {
      const code = await DataTransferKit.encodeSyncCode(state);
      $('#syncCodeText').value = code;
      $('#syncCodeText').readOnly = true;
      $('#syncImportOptions').hidden = true;
      $('#syncCodeTitle').textContent = '跨设备同步码';
      $('#btnApplySyncCode').hidden = true;
      $('#btnCopySyncCode').hidden = false;
      openModal(syncModal);
      $('#syncCodeText').focus();
      $('#syncCodeText').select();
      toast(code.startsWith('KD2G:') ? '已生成压缩同步码' : '已生成同步码');
    } catch (e) { toast('生成同步码失败：' + e.message); }
  }

  async function applySyncCode() {
    try {
      const imported = normalizeState(await DataTransferKit.decodeSyncCode($('#syncCodeText').value));
      const mode = $('#syncImportMode').value;
      if (applyImportedState(imported, mode)) closeModal(syncModal);
    } catch (e) { toast('同步码导入失败：' + e.message); }
  }

  async function copySyncCode() {
    const field = $('#syncCodeText');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(field.value);
      } else {
        field.focus(); field.select();
        if (!document.execCommand('copy')) throw new Error('复制失败，请长按文本手动复制');
      }
      toast('同步码已复制');
    } catch (e) {
      field.focus(); field.select();
      toast(e.message || '请长按文本手动复制');
    }
  }

  /* ---------------- Android 原生提醒 ---------------- */
  const IS_APP = !!(window.AndroidBridge && window.AndroidBridge.saveText);

  // A same-day reminder whose configured clock time has passed gets one stable
  // catch-up timestamp. Persist it so save()/onResume()/re-render syncs cannot
  // keep pushing the alarm forward by another minute.
  const sameDayReminderTimes = new Map();
  function reminderTimestamp(date, reminderKey) {
    const hour = Number(state.settings.reminderHour) || 0;
    const minute = Number(state.settings.reminderMinute) || 0;
    const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, 0, 0).getTime();
    if (toISO(date) !== toISO(TODAY) || at > Date.now()) return at;

    const storageKey = 'kedu-reminder-at-v1:' + [reminderKey, toISO(date), hour, minute].join('|');
    try {
      const rawSaved = window.localStorage.getItem(storageKey);
      const saved = rawSaved == null ? NaN : Number(rawSaved);
      if (Number.isFinite(saved) && saved > 0) return saved;
    } catch (e) {
      // Fall through to the in-memory value when storage is unavailable.
    }
    // Also use the in-memory value when reads work but writes are blocked
    // (for example, quota/security restrictions in the WebView).
    if (sameDayReminderTimes.has(storageKey)) return sameDayReminderTimes.get(storageKey);
    const scheduled = Date.now() + 60 * 1000;
    sameDayReminderTimes.set(storageKey, scheduled);
    try { window.localStorage.setItem(storageKey, String(scheduled)); } catch (e) { /* Keep this page session idempotent. */ }
    return scheduled;
  }

  function reminderRequestCode(value) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0) & 0x7fffffff || 1;
  }

  function collectNativeReminders() {
    const list = [];
    if (!state.settings.notificationsEnabled) return list;
    const today = startOfDay(new Date());
    const addOne = (ev, due, fireDate, suffix, phase) => {
      const fire = startOfDay(fireDate);
      const key = [ev.id, suffix || '', phase, toISO(due), toISO(fire)].join('|');
      list.push({
        key,
        requestCode: 0,
        at: reminderTimestamp(fire, key),
        localDate: toISO(fire),
        localHour: Number(state.settings.reminderHour) || 0,
        localMinute: Number(state.settings.reminderMinute) || 0,
        title: '刻度 · ' + ev.title,
        body: ev.kind === 'task'
          ? (phase === 'due' ? '工作事务今天截止：' : '工作事务截止日：') + fmtCN(due)
          : '重要日期：' + fmtCN(due) + (dayDiff(fire, due) > 0 ? ' · 还有 ' + dayDiff(fire, due) + ' 天' : ' · 就是今天')
      });
    };
    const add = (ev, due, start, suffix) => {
      if (!due || !start || due < today || start.getFullYear() > today.getFullYear() + 5) return;
      let fire = startOfDay(start);
      if (fire < today) fire = today;
      addOne(ev, due, fire, suffix, 'lead');
      if (toISO(fire) !== toISO(due)) addOne(ev, due, due, suffix, 'due');
    };

    for (const ev of activeEvents()) {
      if (ev.kind === 'countdown') {
        const due = fromISO(ev.date);
        if (due >= today) add(ev, due, addDays(due, -(ev.leadDays || 0)), 'once');
      } else if (ev.kind === 'anniversary') {
        for (let year = today.getFullYear(); year <= today.getFullYear() + 5; year++) {
          const due = ev.calendar === 'lunar' ? lunarOccurrence(ev, year) : solarOccurrence(ev, year);
          if (!due || due < today) continue;
          add(ev, due, addDays(due, -(ev.leadDays || 0)), 'y' + year);
        }
      } else if (ev.taskRule === 'custom') {
        const due = lastWorkdayOnOrBefore(fromISO(ev.date));
        if (due >= today) add(ev, due, workdaysBefore(due, ev.leadWorkdays || 0), 'custom');
      } else {
        for (let offset = 0; offset < 8; offset++) {
          let year = today.getFullYear();
          let quarter = quarterOf(today) + offset;
          while (quarter > 4) { quarter -= 4; year++; }
          const end = quarterEnd(year, quarter);
          const due = lastWorkdayOnOrBefore(end);
          if (due < today) continue;
          add(ev, due, workdaysBefore(due, ev.leadWorkdays || 0), 'q' + year + quarter);
        }
      }
    }
    const usedCodes = new Set();
    list.sort((a, b) => a.key.localeCompare(b.key));
    for (const item of list) {
      let code = reminderRequestCode(item.key);
      while (usedCodes.has(code)) code = code >= 0x7fffffff ? 1 : code + 1;
      usedCodes.add(code);
      item.requestCode = code;
      delete item.key;
    }
    return list;
  }

  function syncNativeReminders() {
    if (!IS_APP || !AndroidBridge.scheduleReminders) return;
    try {
      const result = AndroidBridge.scheduleReminders(JSON.stringify(collectNativeReminders()));
      if (result && result.indexOf('失败') >= 0) console.warn(result);
    } catch (e) { console.warn('原生提醒同步失败', e); }
  }

  function notifySupported() {
    return !IS_APP && typeof window.Notification !== 'undefined' && location.protocol !== 'file:';
  }

  function updateNotifyUI() {
    const el = $('#notifyState');
    const tool = $('#toolNotifyState');
    const enabled = state.settings.notificationsEnabled !== false;
    if (IS_APP) {
      const granted = AndroidBridge.hasNotificationPermission ? AndroidBridge.hasNotificationPermission() : true;
      const exact = AndroidBridge.canScheduleExactAlarms ? AndroidBridge.canScheduleExactAlarms() : true;
      el.textContent = !enabled ? '提醒已关闭' : !granted ? '需要通知权限' : exact ? '系统提醒已开启' : '提醒可用 · 非精确模式';
      el.className = 'set-state ' + (!enabled ? '' : granted ? 'on' : 'blocked');
      if (tool) tool.textContent = !enabled ? '提醒已关闭' : granted ? '系统提醒' : '开启通知';
      $('#btnRequestNotify').hidden = granted;
      $('#btnRequestNotify').textContent = '开启通知权限';
      $('#btnTestNotify').hidden = !granted || !enabled;
      const exactAlarmButton = $('#btnExactAlarm');
      if (exactAlarmButton) exactAlarmButton.hidden = exact;
      return;
    }
    if (!notifySupported()) {
      el.textContent = location.protocol === 'file:' ? '本地文件模式下不可用' : '浏览器不支持';
      el.className = 'set-state blocked';
      if (tool) tool.textContent = '通知不可用';
      $('#btnRequestNotify').hidden = true;
      $('#btnTestNotify').hidden = true;
      const exactAlarmButton = $('#btnExactAlarm');
      if (exactAlarmButton) exactAlarmButton.hidden = true;
      return;
    }
    const exactAlarmButton = $('#btnExactAlarm');
    if (exactAlarmButton) exactAlarmButton.hidden = true;
    const p = Notification.permission;
    el.textContent = p === 'granted' ? '已开启' : p === 'denied' ? '已被浏览器拒绝' : '未开启';
    el.className = 'set-state ' + (p === 'granted' ? 'on' : p === 'denied' ? 'blocked' : '');
    if (tool) tool.textContent = p === 'granted' ? '通知已开' : '通知';
    $('#btnRequestNotify').textContent = p === 'granted' ? '重新授权' : '开启通知';
  }

  async function requestNotify() {
    if (IS_APP) {
      if (AndroidBridge.requestNotificationPermission) AndroidBridge.requestNotificationPermission();
      setTimeout(updateNotifyUI, 500);
      toast('请在系统弹窗中允许刻度发送通知');
      return;
    }
    if (!notifySupported()) {
      toast('当前环境不支持系统通知，请用提醒中心查看');
      return;
    }
    try {
      const p = await Notification.requestPermission();
      updateNotifyUI();
      if (p === 'granted') { toast('通知已开启'); pushTodayNotifications(); }
    } catch (e) { toast('通知授权失败'); }
  }

  function pushTodayNotifications(force = false) {
    if (state.settings.notificationsEnabled === false || !notifySupported() || Notification.permission !== 'granted') return;
    const key = 'kedu-notified-' + toISO(TODAY);
    let sent = [];
    try { sent = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { sent = []; }
    const models = state.events.map((ev) => buildModel(ev, TODAY));
    const actives = models.filter((m) => m.active || (m.kind === 'task' ? m.workdaysLeft === 0 : m.days === 0));
    let count = 0;
    for (const m of actives) {
      if (!force && sent.includes(m.id)) continue;
      const body = m.kind === 'task'
        ? `${m.dateText} 截止，还剩 ${m.workdaysLeft} 个工作日`
        : m.days === 0 ? '就是今天' : `还有 ${m.days} 天 · ${m.dateText}`;
      try { new Notification('刻度 · ' + m.title, { body, tag: m.id }); count++; } catch (e) { /* 忽略 */ }
      if (!sent.includes(m.id)) sent.push(m.id);
    }
    try { localStorage.setItem(key, JSON.stringify(sent)); } catch (e) { /* 忽略 */ }
    if (count) toast(`已推送 ${count} 条提醒`);
    else toast('今天没有新的提醒');
  }

  function testNotify() {
    if (IS_APP) {
      if (AndroidBridge.hasNotificationPermission && !AndroidBridge.hasNotificationPermission()) {
        toast('请先开启通知权限');
        return;
      }
      if (AndroidBridge.testNotification) AndroidBridge.testNotification();
      else toast('当前版本暂不支持测试通知');
      return;
    }
    if (!notifySupported() || Notification.permission !== 'granted') {
      toast('请先开启通知');
      return;
    }
    try { new Notification('刻度 · 测试通知', { body: '通知工作正常，今天是 ' + fmtCN(TODAY) }); }
    catch (e) { toast('通知发送失败'); }
  }

  /* ---------------- Toast ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2400);
  }

  /* ---------------- 视图与操作 ---------------- */
  const calcModal = $('#calcModal');
  const guideModal = $('#guideModal');
  const syncModal = $('#syncModal');

  function switchView(view) {
    ui.view = view;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function addBook() {
    const raw = prompt('给新的倒数本起个名字（最多 8 个字）');
    if (raw == null) return;
    const name = raw.trim().slice(0, 8);
    if (!name) return;
    if (books().some((b) => b.name === name)) { toast('已经有同名的倒数本了'); return; }
    const p = BOOK_PALETTE[books().length % BOOK_PALETTE.length];
    const emoji = BOOK_EMOJI[books().length % BOOK_EMOJI.length];
    state.books.push({ name, emoji, color: p.color, tint: p.tint });
    if (!save()) { render(); return; }
    render();
    toast(`已添加「${name}」`);
  }

  function setArchived(id, val) {
    const ev = state.events.find((e) => e.id === id);
    if (!ev) return;
    const previousView = ui.view;
    ev.archived = val;
    if (!val && ui.view === 'archive') ui.view = 'list';
    if (!save()) {
      ui.view = previousView;
      render();
      return;
    }
    render();
    closeModal(editModal);
    toast(val ? '已归档，可在「归档与隐藏」里找回' : '已恢复到清单');
  }

  function openCalc() {
    $('#calcDate').value = toISO(TODAY);
    runCalc();
    openModal(calcModal);
  }

  function runCalc() {
    const v = $('#calcDate').value;
    if (!v) return;
    const d = fromISO(v);
    const diff = dayDiff(TODAY, d);
    const wd = diff >= 0 ? workdaysBetween(TODAY, d) : workdaysBetween(d, TODAY);
    const lunar = LunarCN.solarToLunar(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const lunarText = lunar
      ? LunarCN.describe(lunar.year, lunar.month, lunar.day, lunar.isLeap)
      : '农历超出 1901—2100 范围';
    $('#calcOut').innerHTML = `<b>${Math.abs(diff)}</b> 天<span class="muted">（${diff >= 0 ? '之后' : '之前'}）</span><br>
      ${fmtCN(d)} ${weekday(d)}<br>
      <span class="muted">${lunarText} · ${wd} 个工作日</span>`;
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    $('#btnAddTop').addEventListener('click', () => openEditor(null));
    $('#btnEmptyAdd').addEventListener('click', () => openEditor(null));
    $('#btnSettings').addEventListener('click', openSettings);
    $('#btnArchiveTop').addEventListener('click', () => switchView('archive'));
    $('#btnTabSettings').addEventListener('click', openSettings);

    $$('.tab-item[data-view]').forEach((t) => {
      t.addEventListener('click', () => switchView(t.dataset.view));
    });

    $('#chips').addEventListener('click', (e) => {
      const c = e.target.closest('.chip');
      if (!c) return;
      ui.book = c.dataset.book;
      render();
    });

    $('#timelineList').addEventListener('click', (e) => {
      const entry = e.target.closest('.timeline-entry');
      if (entry) openEditor(entry.querySelector('.timeline-edit').dataset.id);
    });
    $('#timelineFilters').addEventListener('click', (e) => {
      const button = e.target.closest('[data-timeline-range]');
      if (!button) return;
      ui.timelineRange = button.dataset.timelineRange;
      renderTimelineView();
    });
    $('#timelineCategory').addEventListener('change', (e) => {
      ui.timelineCategory = e.target.value;
      renderTimelineView();
    });
    $('#timelineSearch').addEventListener('input', (e) => {
      ui.timelineQuery = e.target.value;
      renderTimelineView();
    });
    let longPressTimer = null;
    let pendingLongPress = null;
    let activeRowDrag = null;
    let suppressRowClickUntil = 0;
    const clearRowDrag = () => {
      if (longPressTimer) clearTimeout(longPressTimer);
      longPressTimer = null;
      pendingLongPress = null;
      activeRowDrag = null;
      $$('#dayList .day-row').forEach((item) =>
        item.classList.remove('is-dragging', 'drop-before', 'drop-after'));
    };

    $('#dayList').addEventListener('pointerdown', (e) => {
      const handle = e.target.closest('.row-drag-handle');
      const row = handle && handle.closest('.day-row');
      if (!row || (e.pointerType === 'mouse' && e.button !== 0)) return;
      clearRowDrag();
      pendingLongPress = { id: row.dataset.id, x: e.clientX, y: e.clientY, pointerId: e.pointerId, handle };
      try { handle.setPointerCapture(e.pointerId); } catch (_) {}
      longPressTimer = setTimeout(() => {
        if (!pendingLongPress) return;
        activeRowDrag = { id: pendingLongPress.id, targetId: pendingLongPress.id, after: false };
        row.classList.add('is-dragging');
        if (navigator.vibrate) navigator.vibrate(25);
      }, 420);
    });

    document.addEventListener('pointermove', (e) => {
      if (pendingLongPress && !activeRowDrag) {
        if (Math.hypot(e.clientX - pendingLongPress.x, e.clientY - pendingLongPress.y) > 14) {
          clearTimeout(longPressTimer);
          longPressTimer = null;
          pendingLongPress = null;
        }
      }
      if (!activeRowDrag) return;
      e.preventDefault();
      const underPointer = document.elementFromPoint(e.clientX, e.clientY);
      const rows = Array.from(document.querySelectorAll('#dayList .day-row'));
      let target = underPointer && underPointer.closest('.day-row');
      if (!target || target.dataset.id === activeRowDrag.id) {
        const candidates = rows.filter((item) => item.dataset.id !== activeRowDrag.id);
        target = candidates.reduce((best, item) => {
          const rect = item.getBoundingClientRect();
          const distance = e.clientY < rect.top ? rect.top - e.clientY
            : e.clientY > rect.bottom ? e.clientY - rect.bottom : 0;
          return !best || distance < best.distance ? { item, distance } : best;
        }, null)?.item || null;
      }
      rows.forEach((item) => item.classList.remove('drop-before', 'drop-after'));
      if (!target) { activeRowDrag.targetId = null; return; }
      const rect = target.getBoundingClientRect();
      activeRowDrag.targetId = target.dataset.id;
      activeRowDrag.after = e.clientY >= rect.top + rect.height / 2;
      if (target.dataset.id !== activeRowDrag.id) {
        target.classList.add(activeRowDrag.after ? 'drop-after' : 'drop-before');
      }
    }, { passive: false });

    document.addEventListener('pointerup', () => {
      if (longPressTimer) clearTimeout(longPressTimer);
      longPressTimer = null;
      if (activeRowDrag) {
        const drag = activeRowDrag;
        suppressRowClickUntil = Date.now() + 650;
        clearRowDrag();
        if (drag.targetId && drag.targetId !== drag.id) reorderEvent(drag.id, drag.targetId, drag.after);
      } else {
        pendingLongPress = null;
      }
    });
    document.addEventListener('pointercancel', clearRowDrag);
    $('#dayList').addEventListener('contextmenu', (e) => {
      if (e.target.closest('.day-row')) e.preventDefault();
    });
    $('#dayList').addEventListener('click', (e) => {
      const row = e.target.closest('.day-row');
      if (!row || e.target.closest('.row-drag-handle')) return;
      if (Date.now() < suppressRowClickUntil) { e.preventDefault(); return; }
      openEditor(row.dataset.id);
    });
    $('#archiveList').addEventListener('click', (e) => {
      const row = e.target.closest('.day-row');
      if (row) openEditor(row.dataset.id);
    });
    $('#shelf').addEventListener('click', (e) => {
      if (e.target.closest('#btnAddBook')) { addBook(); return; }
      const c = e.target.closest('.book-card[data-book]');
      if (c) { ui.book = c.dataset.book; switchView('list'); }
    });
    $('#bookRows').addEventListener('click', (e) => {
      const r = e.target.closest('.book-row');
      if (!r) return;
      if (r.dataset.book === 'archive') switchView('archive');
      else { ui.book = r.dataset.book; switchView('list'); }
    });
    $('#reminderList').addEventListener('click', (e) => {
      const it = e.target.closest('.reminder-item');
      if (it) openEditor(it.dataset.id);
    });

    $('#btnToolsCalc').addEventListener('click', openCalc);
    $('#btnToolsQuarter').addEventListener('click', () => switchView('reminders'));
    $('#btnToolsNotify').addEventListener('click', () => {
      if (notifySupported() && Notification.permission === 'granted') pushTodayNotifications();
      else requestNotify();
    });
    $('#btnToolsGuide').addEventListener('click', () => openModal(guideModal));
    $('#calcDate').addEventListener('change', runCalc);

    // 弹窗关闭
    $$('[data-close]').forEach((b) => b.addEventListener('click', () => closeModal($('#' + b.dataset.close))));
    const masks = [editModal, settingsModal, calcModal, guideModal, syncModal];
    masks.forEach((mask) => {
      mask.addEventListener('mousedown', (e) => { if (e.target === mask) closeModal(mask); });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      for (const mask of masks) if (!mask.hidden) { closeModal(mask); break; }
    });

    // 编辑表单
    $('#editForm').addEventListener('submit', submitForm);
    $('#btnDelete').addEventListener('click', () => deleteEvent($('#fId').value));
    $('#btnMoveUp').addEventListener('click', () => moveEvent($('#fId').value, -1));
    $('#btnMoveDown').addEventListener('click', () => moveEvent($('#fId').value, 1));
    $('#btnArchive').addEventListener('click', () => {
      const ev = state.events.find((x) => x.id === $('#fId').value);
      if (ev) setArchived(ev.id, !ev.archived);
    });
    $('#kindSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-kind]');
      if (!b) return;
      form.kind = b.dataset.kind;
      setSeg('kindSeg', 'kind', form.kind);
      syncFormPanels();
      $('#fLead').value = String(form.kind === 'task' ? state.settings.quarterLeadWorkdays : 3);
    });
    $('#calendarSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-cal]');
      if (!b) return;
      form.calendar = b.dataset.cal;
      setSeg('calendarSeg', 'cal', form.calendar);
      syncFormPanels();
      updateLunarHint();
    });
    $('#taskSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-rule]');
      if (!b) return;
      form.taskRule = b.dataset.rule;
      setSeg('taskSeg', 'rule', form.taskRule);
      syncFormPanels();
    });
    ['fLunarYear', 'fLunarMonth', 'fLunarDay'].forEach((id) => {
      $('#' + id).addEventListener('change', updateLunarHint);
    });
    $('#fMonth').addEventListener('change', () => {
      const m = Number($('#fMonth').value);
      const dim = daysInSolarMonth(2024, m);
      if (Number($('#fDay').value) > dim) $('#fDay').value = dim;
    });

    // 设置
    $('#setThemeMode').addEventListener('change', saveSettings);
    $('#setNotifyEnabled').addEventListener('change', saveSettings);
    $('#setReminderTime').addEventListener('change', saveSettings);
    $('#setQuarterLead').addEventListener('change', saveSettings);
    $('#setWorkdayMode').addEventListener('change', saveSettings);
    $('#setHolidays').addEventListener('blur', saveSettings);
    $('#setWorkdays').addEventListener('blur', saveSettings);
    $('#btnExport').addEventListener('click', exportData);
    $('#btnImportMerge').addEventListener('click', () => { $('#importFile').dataset.mode = 'merge'; $('#importFile').click(); });
    $('#btnImportReplace').addEventListener('click', () => { $('#importFile').dataset.mode = 'replace'; $('#importFile').click(); });
    $('#importFile').addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) importData(e.target.files[0], e.target.dataset.mode || 'replace');
      e.target.value = '';
    });
    $('#btnCreateSyncCode').addEventListener('click', createSyncCode);
    $('#btnImportSyncCode').addEventListener('click', () => {
      $('#syncCodeTitle').textContent = '导入跨设备同步码';
      $('#syncCodeText').value = ''; $('#syncCodeText').readOnly = false;
      $('#syncImportOptions').hidden = false;
      $('#btnApplySyncCode').hidden = false; $('#btnCopySyncCode').hidden = true;
      openModal(syncModal);
    });
    $('#btnApplySyncCode').addEventListener('click', applySyncCode);
    $('#btnCopySyncCode').addEventListener('click', copySyncCode);
    $('#btnReset').addEventListener('click', () => {
      if (!confirm('清空所有倒数日与设置？此操作不可撤销。')) return;
      state = { events: [], settings: { ...DEFAULT_SETTINGS }, books: null };
      if (!save()) { render(); return; }
      render(); closeModal(settingsModal); toast('已清空');
    });
    $('#btnRequestNotify').addEventListener('click', requestNotify);
    const exactAlarmButton = $('#btnExactAlarm');
    if (exactAlarmButton) exactAlarmButton.addEventListener('click', () => {
      if (IS_APP && AndroidBridge.requestExactAlarmAccess) AndroidBridge.requestExactAlarmAccess();
    });
    $('#btnTestNotify').addEventListener('click', testNotify);

    // 跨天刷新：同步界面、小组件快照与未来原生提醒队列。
    setInterval(refreshDateState, 60 * 1000);
  }

  function refreshDateState() {
    const now = startOfDay(new Date());
    if (now.getTime() !== TODAY.getTime()) {
      TODAY = now;
      holidayCache.clear();
      render();
      syncNativeReminders();
      return true;
    }
    return false;
  }

  /* ---------------- Android 返回键 ---------------- */
  window.refreshDateState = refreshDateState;
  window.updateNotifyUI = updateNotifyUI;
  window.syncNativeReminders = syncNativeReminders;

  window.__androidBack = function () {
    if (!editModal.hidden) { closeModal(editModal); return true; }
    if (!settingsModal.hidden) { closeModal(settingsModal); return true; }
    if (!calcModal.hidden) { closeModal(calcModal); return true; }
    if (guideModal && !guideModal.hidden) { closeModal(guideModal); return true; }
    if (ui.view !== 'list') { switchView('list'); return true; }
    return false;
  };

  /* ---------------- 启动 ---------------- */
  try {
    window.__keduBootStage = 'applyTheme';
    applyTheme();
    window.__keduBootStage = 'initFormOptions';
    initFormOptions();
    window.__keduBootStage = 'bind';
    bind();
    window.__keduBootStage = 'render';
    render();
    window.__keduBootStage = 'updateNotifyUI';
    updateNotifyUI();
    window.__keduBootStage = 'syncNativeReminders';
    syncNativeReminders();
    pushTodayNotifications();
    window.__keduReady = true;
    window.__keduBootStage = 'ready';
  } catch (error) {
    console.error('刻度启动失败，阶段：' + window.__keduBootStage, error);
    const box = document.getElementById('keduRuntimeError');
    if (box) {
      box.style.display = 'block';
      box.textContent = '刻度启动失败（' + window.__keduBootStage + '）\\n' + (error && error.stack || error);
    }
  }

  // 首次使用提示
  let greeted = false;
  try { greeted = !!localStorage.getItem(STORE_KEY + '-greeted'); } catch (e) { greeted = true; }
  if (state.events.length && !greeted) {
    setTimeout(() => toast('已放入 6 条示例，点任意一行即可编辑或删除'), 600);
    try { localStorage.setItem(STORE_KEY + '-greeted', '1'); } catch (e) { /* 忽略 */ }
  }
})();
