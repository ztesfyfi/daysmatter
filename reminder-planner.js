/* Native reminder plan generation for the DaysMatter WebView app. */
(() => {
  'use strict';

  function createReminderPlanner(deps) {
    const {
      getSettings, activeEvents, startOfDay, toISO, reminderTimestamp,
      fmtCN, dayDiff, fromISO, addDays, lunarOccurrence, solarOccurrence,
      lastWorkdayOnOrBefore, workdaysBefore, quarterOf, quarterEnd
    } = deps;

    function collectNativeReminders() {
          const list = [];
          if (!settings.notificationsEnabled) return list;
          const today = startOfDay(new Date());
          const addOne = (ev, due, fireDate, suffix, phase) => {
            const fire = startOfDay(fireDate);
            const key = [ev.id, suffix || '', phase, toISO(due), toISO(fire)].join('|');
            list.push({
              key,
              requestCode: 0,
              at: reminderTimestamp(fire, key),
              localDate: toISO(fire),
              localHour: Number(settings.reminderHour) || 0,
              localMinute: Number(settings.reminderMinute) || 0,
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
      
    }

    return Object.freeze({ collectNativeReminders });
  }

  window.KeduReminderPlanner = Object.freeze({ create: createReminderPlanner });
})();
