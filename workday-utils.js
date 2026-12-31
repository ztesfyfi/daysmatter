/* Pure workday rules. Runtime settings and calendar data are injected by the app. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.KeduWorkdayUtils = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function create(options) {
    const { pad, toISO, startOfDay, addDays, lunar, official, getSettings } = options;
    if (!pad || !toISO || !startOfDay || !addDays || !lunar || !getSettings) {
      throw new Error('KeduWorkdayUtils requires date, lunar and settings dependencies');
    }
    const holidayCache = new Map();

    function autoHolidays(year) {
      if (holidayCache.has(year)) return holidayCache.get(year);
      const set = new Set();
      const add = (month, day) => set.add(`${year}-${pad(month)}-${pad(day)}`);

      add(1, 1);
      const cny = lunar.lunarToSolar(year, 1, 1, false);
      if (cny && cny.y === year) {
        const first = new Date(year, cny.m - 1, cny.d);
        for (let i = -1; i <= 2; i++) {
          const date = addDays(first, i);
          add(date.getMonth() + 1, date.getDate());
        }
      }

      // Qingming approximation; this is a fallback, not an official holiday schedule.
      const qingming = Math.floor((year % 100) * 0.2422 + 4.81) - Math.floor((year % 100) / 4);
      add(4, Math.min(6, Math.max(3, qingming)));
      add(5, 1);

      const dragonBoat = lunar.lunarToSolar(year, 5, 5, false);
      if (dragonBoat && dragonBoat.y === year) add(dragonBoat.m, dragonBoat.d);
      const midAutumn = lunar.lunarToSolar(year, 8, 15, false);
      if (midAutumn && midAutumn.y === year) add(midAutumn.m, midAutumn.d);
      add(10, 1); add(10, 2); add(10, 3);

      holidayCache.set(year, set);
      return set;
    }

    function isWorkday(date) {
      const key = toISO(date);
      const settings = getSettings() || {};
      const extraWorkdays = Array.isArray(settings.extraWorkdays) ? settings.extraWorkdays : [];
      const extraHolidays = Array.isArray(settings.extraHolidays) ? settings.extraHolidays : [];
      if (extraWorkdays.includes(key)) return true;
      if (extraHolidays.includes(key)) return false;
      if (settings.workdayMode === 'china') {
        if (official && official.holidays && official.holidays[date.getFullYear()]) {
          if (official.isHoliday(key)) return false;
          if (official.isWorkday(key)) return true;
        } else if (autoHolidays(date.getFullYear()).has(key)) {
          return false;
        }
      }
      const weekday = date.getDay();
      return weekday !== 0 && weekday !== 6;
    }

    function workdaysBefore(date, count) {
      let current = startOfDay(date);
      count = Math.max(0, Math.floor(Number(count) || 0));
      if (count === 0) return current;
      let found = 0;
      current = addDays(current, -1);
      while (found < count) {
        if (isWorkday(current)) found++;
        if (found < count) current = addDays(current, -1);
      }
      return current;
    }

    function workdaysBetween(from, to) {
      let current = addDays(startOfDay(from), 1);
      const end = startOfDay(to);
      let count = 0;
      while (current <= end) {
        if (isWorkday(current)) count++;
        current = addDays(current, 1);
      }
      return count;
    }

    function lastWorkdayOnOrBefore(date) {
      let current = startOfDay(date);
      while (!isWorkday(current)) current = addDays(current, -1);
      return current;
    }

    return { autoHolidays, isWorkday, workdaysBefore, workdaysBetween, lastWorkdayOnOrBefore,
      clearCache: () => holidayCache.clear() };
  }

  return { create };
});
