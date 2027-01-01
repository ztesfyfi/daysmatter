/* Native reminder planning for the DaysMatter WebView app. */
(() => {
  'use strict';

  function createReminderUtils(deps) {
    const {
      getState, getToday, getCurrentDate, getNow, getActiveEvents, getStorage,
      startOfDay, toISO, fromISO, addDays, dayDiff, fmtCN,
      lunarOccurrence, solarOccurrence, lastWorkdayOnOrBefore,
      workdaysBefore, quarterOf, quarterEnd, nextTaskOccurrences, isWorkday, isReminderFired
    } = deps;
    const sameDayReminderTimes = new Map();
    let workdaySnapshotCache = { key: '', value: null };

    function reminderTimestamp(date, reminderKey) {
      const settings = getState().settings;
      const hour = Number(settings.reminderHour) || 0;
      const minute = Number(settings.reminderMinute) || 0;
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute, 0, 0).getTime();
      if (toISO(date) !== toISO(getToday()) || at > getNow()) return at;

      const storageKey = 'kedu-reminder-at-v1:' + [reminderKey, toISO(date), hour, minute].join('|');
      try {
        const storage = getStorage();
        const rawSaved = storage.getItem(storageKey);
        const saved = rawSaved == null ? NaN : Number(rawSaved);
        if (Number.isFinite(saved) && saved > 0) return saved;
      } catch (e) {
        // Fall through to the in-memory value when storage is unavailable.
      }
      if (sameDayReminderTimes.has(storageKey)) return sameDayReminderTimes.get(storageKey);
      const scheduled = getNow() + 60 * 1000;
      sameDayReminderTimes.set(storageKey, scheduled);
      try { getStorage().setItem(storageKey, String(scheduled)); } catch (e) { /* Keep this page session idempotent. */ }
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

    // Snapshot only deviations from the ordinary Mon-Fri calendar. This carries
    // official holidays, makeup workdays, and personal overrides into native code.
    function buildWorkdaySnapshot() {
      const settings = getState().settings || {};
      const extraWorkdays = settings.extraWorkdays || [];
      const extraHolidays = settings.extraHolidays || [];
      const firstYear = Math.max(1901, getCurrentDate().getFullYear() - 15);
      // Scanning ~190 years of calendar rules on every save/resume is expensive;
      // reuse the snapshot until the year or workday overrides change.
      const cacheKey = [firstYear, settings.workdayMode,
        extraWorkdays.join(','), extraHolidays.join(',')].join('|');
      if (workdaySnapshotCache.key === cacheKey) return workdaySnapshotCache.value;

      const forceWorkdays = [];
      const forceHolidays = [];
      if (typeof isWorkday !== 'function') {
        const empty = { version: 1, through: '2100-12-31', forceWorkdays, forceHolidays };
        workdaySnapshotCache = { key: cacheKey, value: empty };
        return empty;
      }
      for (let year = firstYear; year <= 2100; year++) {
        const cursor = new Date(year, 0, 1);
        while (cursor.getFullYear() === year) {
          const key = toISO(cursor);
          const weekday = cursor.getDay();
          const defaultWorkday = weekday !== 0 && weekday !== 6;
          const actualWorkday = !!isWorkday(cursor);
          if (actualWorkday && !defaultWorkday) forceWorkdays.push(key);
          else if (!actualWorkday && defaultWorkday) forceHolidays.push(key);
          cursor.setDate(cursor.getDate() + 1);
        }
      }
      // Personal overrides are explicit and may legitimately extend beyond the
      // bundled calendar range; carry them even when the baseline falls back to weekends.
      const extraWorkdaySet = new Set(extraWorkdays);
      for (const date of extraWorkdaySet) {
        if (!forceWorkdays.includes(date)) forceWorkdays.push(date);
      }
      for (const date of extraHolidays) {
        if (!extraWorkdaySet.has(date) && !forceHolidays.includes(date)) forceHolidays.push(date);
      }
      const snapshot = { version: 1, through: '2100-12-31', forceWorkdays, forceHolidays };
      workdaySnapshotCache = { key: cacheKey, value: snapshot };
      return snapshot;
    }

    function collectNativeReminders() {
      const state = getState();
      const list = [];
      if (!state.settings.notificationsEnabled) return { version: 2, calendar: null, items: list };
      const today = startOfDay(getCurrentDate());
      const addOne = (ev, due, fireDate, suffix, phase, recurrence) => {
        const fire = startOfDay(fireDate);
        const key = recurrence
          ? [ev.id, recurrence.rule, phase, toISO(due), toISO(fire)].join('|')
          : [ev.id, suffix || '', phase, toISO(due), toISO(fire)].join('|');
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
            : '重要日期：' + fmtCN(due) + (dayDiff(fire, due) > 0 ? ' · 还有 ' + dayDiff(fire, due) + ' 天' : ' · 就是今天'),
          ...(recurrence ? { recurrence } : {})
        });
      };
      const add = (ev, due, start, suffix, recurrence) => {
        if (!due || !start || due < today || start.getFullYear() > today.getFullYear() + 5) return;
        let fire = startOfDay(start);
        if (fire < today) fire = today;
        const base = recurrence ? { ...recurrence, currentDueDate: toISO(due) } : null;
        addOne(ev, due, fire, suffix, 'lead', base ? { ...base, phase: 'lead' } : null);
        if (toISO(fire) !== toISO(due)) {
          addOne(ev, due, due, suffix, 'due', base ? { ...base, phase: 'due' } : null);
        }
      };

      const addRecurring = (ev, upcoming) => {
        let leadAdded = false;
        let dueAdded = false;
        let leadFiredEarlier = false;
        for (const due of upcoming) {
          if (!due || due < today) continue;
          const leadWorkdays = Math.min(3660, Math.max(0, Math.floor(Number(ev.leadWorkdays) || 0)));
          let fire = startOfDay(workdaysBefore(due, leadWorkdays));
          const leadKey = [ev.id, ev.taskRule, 'lead', toISO(due), toISO(fire < today ? today : fire)].join('|');
          const leadFired = typeof isReminderFired === 'function' && isReminderFired(leadKey);
          if (fire < today && leadFiredEarlier) {
            // Do not turn every overlapping future lead date into an immediate alarm.
            // Wait for the next occurrence whose lead window has actually arrived.
          } else if (fire < today) {
            fire = today;
          }
          if (fire.getFullYear() > today.getFullYear() + 5) continue;
          const base = {
            version: 1,
            eventId: String(ev.id),
            rule: ev.taskRule,
            anchorDate: ev.date || toISO(due),
            leadWorkdays,
            currentDueDate: toISO(due)
          };
          if (leadFired) leadFiredEarlier = true;
          if (!leadAdded && !leadFired && !(leadFiredEarlier && fire < today)) {
            addOne(ev, due, fire, ev.taskRule, 'lead', { ...base, phase: 'lead' });
            leadAdded = true;
          }
          const hasDuePhase = toISO(fire) !== toISO(due);
          if (hasDuePhase && !dueAdded) {
            const dueKey = [ev.id, ev.taskRule, 'due', toISO(due), toISO(due)].join('|');
            const dueFired = typeof isReminderFired === 'function' && isReminderFired(dueKey);
            if (!dueFired) {
              addOne(ev, due, due, ev.taskRule, 'due', { ...base, phase: 'due' });
              dueAdded = true;
            }
          }
          if (leadAdded && (dueAdded || !hasDuePhase)) break;
        }
      };

      for (const ev of getActiveEvents()) {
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
          // Keep one pending occurrence per phase. If today's phase has already
          // fired, seed that phase from the next due date without disturbing the other.
          addRecurring(ev, nextTaskOccurrences(ev, today, 32));
        }
      }
      const usedCodes = new Set();
      list.sort((a, b) => a.key.localeCompare(b.key));
      for (const item of list) {
        let code = reminderRequestCode(item.key);
        while (usedCodes.has(code)) code = code >= 0x7fffffff ? 1 : code + 1;
        usedCodes.add(code);
        item.requestCode = code;
        if (!item.recurrence) delete item.key;
      }
      const hasRecurring = list.some(item => !!item.recurrence);
      return { version: 2, calendar: hasRecurring ? buildWorkdaySnapshot() : null, items: list };
    }

    return Object.freeze({ collectNativeReminders });
  }

  window.KeduReminderUtils = Object.freeze({ create: createReminderUtils });
})();
