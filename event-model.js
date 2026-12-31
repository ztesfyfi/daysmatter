/* Event date and countdown model calculations for the DaysMatter WebView app. */
(() => {
  'use strict';

  function createEventModel(deps) {
    const {
      CAT_COLORS, LUNAR_MAX, LunarCN, daysInSolarMonth, dayDiff,
      fmtCN, weekday, addDays, fromISO, lastWorkdayOnOrBefore,
      workdaysBetween, workdaysBefore, startOfDay, nextTaskDue
    } = deps;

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
        m.leadText = `季末前 ${ev.leadWorkdays || 0} 个工作日提醒`;
      } else if (ev.taskRule === 'custom') {
        deadline = lastWorkdayOnOrBefore(fromISO(ev.date));
        m.leadText = `截止前 ${ev.leadWorkdays || 0} 个工作日提醒`;
      } else {
        deadline = nextTaskDue(ev, today) || fromISO(ev.date);
        const cadence = { daily: '每天', weekly: '每周', monthly: '每月', yearly: '每年' }[ev.taskRule] || '周期';
        m.leadText = `${cadence} · 提前 ${ev.leadWorkdays || 0} 个工作日提醒`;
      }
      if (!deadline || Number.isNaN(deadline.getTime())) {
        m.dateText = '周期日期无效';
        m.bigText = '—';
        m.sort = 9e9;
        return m;
      }
      m.dateText = `${fmtCN(deadline)} · ${weekday(deadline)}`;
      const lunar = LunarCN.solarToLunar(deadline.getFullYear(), deadline.getMonth() + 1, deadline.getDate());
      if (lunar) m.lunarText = LunarCN.describe(lunar.year, lunar.month, lunar.day, lunar.isLeap);
      m.dueDate = deadline;
      m.days = dayDiff(today, deadline);
      m.overdue = ev.taskRule === 'custom' && m.days < 0;
      m.workdaysLeft = m.overdue ? 0 : (ev.taskRule === 'daily' ? Math.max(0, m.days) : workdaysBetween(today, deadline));
      m.daysUnit = ev.taskRule === 'daily' ? '天' : '个工作日';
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
        ? (ev.taskRule === 'daily' ? `还剩 ${m.days} 天` : `还剩 ${m.workdaysLeft} 个工作日`)
        : `还剩 ${m.days} 天`;
      m.stateKind = 'active';
    } else if (m.days > 0 && dayDiff(today, m.startDate) <= 7 && dayDiff(today, m.startDate) > 0) {
      m.stateText = `${dayDiff(today, m.startDate)} 天后开始提醒`;
      m.stateKind = 'soon';
    } else {
      m.stateText = ev.kind === 'task'
        ? (ev.taskRule === 'daily' ? `还有 ${m.days} 天` : `还有 ${m.workdaysLeft} 个工作日`)
        : `还有 ${m.days} 天`;
      m.stateKind = 'idle';
    }

    m.sort = m.days >= 0 ? m.days : 100000 - m.days;
    return m;
  }

    return Object.freeze({
      quarterOf, quarterEnd, currentQuarter,
      solarOccurrence, lunarOccurrence, nextAnniversary, isSpecialOrdinal,
      buildModel
    });
  }

  window.KeduEventModel = Object.freeze({ create: createEventModel });
})();
