/* Recurrence calculations for work tasks. Dates are calendar-day based and anchored to the first due date. */
(() => {
  'use strict';

  function createTaskCycleUtils(deps) {
    const { fromISO, addDays, startOfDay, dayDiff, daysInSolarMonth, lastWorkdayOnOrBefore } = deps;

    function makeDate(year, monthIndex, day) {
      const dim = daysInSolarMonth(year, monthIndex + 1);
      return new Date(year, monthIndex, Math.min(day, dim));
    }

    function nextOccurrences(ev, todayValue, limit = 1) {
      const today = startOfDay(todayValue);
      const count = Math.max(0, Math.min(32, Math.floor(Number(limit) || 0)));
      if (!count || !ev || ev.taskRule === 'custom') return [];
      if (ev.taskRule === 'quarter') {
        const result = [];
        let year = today.getFullYear();
        let quarter = Math.floor(today.getMonth() / 3) + 1;
        for (let i = 0; result.length < count && i < count + 2; i++) {
          let y = year;
          let q = quarter + i;
          while (q > 4) { q -= 4; y++; }
          const month = q * 3;
          const end = new Date(y, month, 0);
          const due = lastWorkdayOnOrBefore(end);
          if (due >= today) result.push(due);
        }
        return result;
      }

      const anchor = ev.date ? startOfDay(fromISO(ev.date)) : null;
      if (!anchor || Number.isNaN(anchor.getTime())) return [];
      const rule = ev.taskRule;
      const result = [];

      if (rule === 'daily' || rule === 'weekly') {
        const interval = rule === 'daily' ? 1 : 7;
        const elapsed = dayDiff(anchor, today);
        let index = Math.max(0, Math.ceil(elapsed / interval));
        let due = addDays(anchor, index * interval);
        let adjusted = rule === 'daily' ? due : lastWorkdayOnOrBefore(due);
        while (adjusted < today) {
          index++;
          due = addDays(anchor, index * interval);
          adjusted = lastWorkdayOnOrBefore(due);
        }
        while (result.length < count) {
          result.push(adjusted);
          index++;
          due = addDays(anchor, index * interval);
          adjusted = rule === 'daily' ? due : lastWorkdayOnOrBefore(due);
        }
        return result;
      }

      if (rule === 'monthly') {
        const anchorMonth = anchor.getFullYear() * 12 + anchor.getMonth();
        let index = Math.max(0, today.getFullYear() * 12 + today.getMonth() - anchorMonth);
        let due = lastWorkdayOnOrBefore(makeDate(anchor.getFullYear(), anchor.getMonth() + index, anchor.getDate()));
        while (due < today) {
          index++;
          due = lastWorkdayOnOrBefore(makeDate(anchor.getFullYear(), anchor.getMonth() + index, anchor.getDate()));
        }
        while (result.length < count) {
          result.push(due);
          index++;
          due = lastWorkdayOnOrBefore(makeDate(anchor.getFullYear(), anchor.getMonth() + index, anchor.getDate()));
        }
        return result;
      }

      if (rule === 'yearly') {
        let index = Math.max(0, today.getFullYear() - anchor.getFullYear());
        let due = lastWorkdayOnOrBefore(makeDate(anchor.getFullYear() + index, anchor.getMonth(), anchor.getDate()));
        while (due < today) {
          index++;
          due = lastWorkdayOnOrBefore(makeDate(anchor.getFullYear() + index, anchor.getMonth(), anchor.getDate()));
        }
        while (result.length < count) {
          result.push(due);
          index++;
          due = lastWorkdayOnOrBefore(makeDate(anchor.getFullYear() + index, anchor.getMonth(), anchor.getDate()));
        }
        return result;
      }
      return [];
    }

    function nextDue(ev, today) {
      return nextOccurrences(ev, today, 1)[0] || null;
    }

    return Object.freeze({ nextDue, nextOccurrences });
  }

  window.KeduTaskCycle = Object.freeze({ create: createTaskCycleUtils });
})();
