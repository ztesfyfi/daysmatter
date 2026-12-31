/* Shared workday calculation rules for the DaysMatter WebView app. */
(() => {
  'use strict';

  function createWorkdayUtils({ toISO, startOfDay, addDays, pad, getSettings, lunarCN, workdayCN }) {
    const holidayCache = new Map();

    function clearHolidayCache() {
      holidayCache.clear();
    }

    function autoHolidays(year) {
      if (holidayCache.has(year)) return holidayCache.get(year);
      const set = new Set();
      const add = (month, day) => set.add(`${year}-${pad(month)}-${pad(day)}`);

      add(1, 1);
      const cny = lunarCN.lunarToSolar(year, 1, 1, false);
      if (cny && cny.y === year) {
        const first = new Date(year, cny.m - 1, cny.d);
        for (let i = -1; i <= 2; i++) {
          const date = addDays(first, i);
          add(date.getMonth() + 1, date.getDate());
        }
      }

      // Approximate Qingming date; this is only the fallback outside official years.
      const qingming = Math.floor((year % 100) * 0.2422 + 4.81) - Math.floor((year % 100) / 4);
      add(4, Math.min(6, Math.max(3, qingming)));
      add(5, 1);

      const dragonBoat = lunarCN.lunarToSolar(year, 5, 5, false);
      if (dragonBoat && dragonBoat.y === year) add(dragonBoat.m, dragonBoat.d);
      const midAutumn = lunarCN.lunarToSolar(year, 8, 15, false);
      if (midAutumn && midAutumn.y === year) add(midAutumn.m, midAutumn.d);
      add(10, 1); add(10, 2); add(10, 3);

      holidayCache.set(year, set);
      return set;
    }

    function isWorkday(date) {
      const key = toISO(date);
      const settings = getSettings();
      if (settings.extraWorkdays.includes(key)) return true;
      if (settings.extraHolidays.includes(key)) return false;
      if (settings.workdayMode === 'china') {
        if (workdayCN && workdayCN.holidays[date.getFullYear()]) {
          if (workdayCN.isHoliday(key)) return false;
          if (workdayCN.isWorkday(key)) return true;
        } else if (date.getFullYear() <= 2100 && autoHolidays(date.getFullYear()).has(key)) {
          return false;
        }
      }
      const weekday = date.getDay();
      return weekday !== 0 && weekday !== 6;
    }

    function workdaysBefore(date, n) {
      let cursor = startOfDay(date);
      n = Math.max(0, Math.floor(Number(n) || 0));
      if (n === 0) return cursor;
      let count = 0;
      cursor = addDays(cursor, -1);
      while (count < n) {
        if (isWorkday(cursor)) count++;
        if (count < n) cursor = addDays(cursor, -1);
      }
      return cursor;
    }

    function workdaysBetween(from, to) {
      let cursor = addDays(startOfDay(from), 1);
      const end = startOfDay(to);
      let count = 0;
      while (cursor <= end) {
        if (isWorkday(cursor)) count++;
        cursor = addDays(cursor, 1);
      }
      return count;
    }

    function lastWorkdayOnOrBefore(date) {
      let cursor = startOfDay(date);
      while (!isWorkday(cursor)) cursor = addDays(cursor, -1);
      return cursor;
    }

    return Object.freeze({ clearHolidayCache, autoHolidays, isWorkday, workdaysBefore, workdaysBetween, lastWorkdayOnOrBefore });
  }

  window.KeduWorkday = Object.freeze({ create: createWorkdayUtils });
})();
