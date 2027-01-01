/* Validates and upgrades persisted/imported DaysMatter state without mutating source records. */
(() => {
  'use strict';
  const isValidISODate = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parts = value.split('-').map(Number);
    const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return date.getUTCFullYear() === parts[0] && date.getUTCMonth() === parts[1] - 1 && date.getUTCDate() === parts[2];
  };
  function normalize(d, DEFAULT_SETTINGS, KeduSecurity) {
      if (!d || typeof d !== 'object' || Array.isArray(d) || !Array.isArray(d.events)) {
        throw new Error('备份缺少有效的 events 数组');
      }
      // Normalize a private copy: validation must never mutate the caller's imported or persisted object.
      d = { ...d, events: d.events.map((ev) => ev && typeof ev === 'object' && !Array.isArray(ev) ? { ...ev } : ev),
        books: Array.isArray(d.books) ? d.books.map((book) => book && typeof book === 'object' ? { ...book } : book) : d.books };
      if (d.events.length > 5000) throw new Error('事件数量超过 5000 条限制');
      if (Array.isArray(d.books) && d.books.length > 100) throw new Error('倒数本数量超过 100 个限制');
      const ids = new Set();
      d.events.forEach((ev, index) => {
        if (ev && typeof ev === 'object') {
          ev.pinned = ev.pinned === true;
          if (ev.order == null) ev.order = index;
          if (!Number.isFinite(Number(ev.order))) throw new Error('事件排序值无效：' + (ev.title || ev.id || '未知事件'));
          ev.order = Number(ev.order);
        }
      });
      for (const ev of d.events) {
        if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
          throw new Error('事件记录格式不正确');
        }
        if (!KeduSecurity.isSafeRecordId(ev.id)) {
          throw new Error('事件 ID 格式无效');
        }
        if (ids.has(ev.id)) throw new Error('存在重复的事件 ID：' + ev.id);
        ids.add(ev.id);
        if (typeof ev.title !== 'string' || !ev.title.trim() || ev.title.length > 200) {
          throw new Error('事件名称为空或超过 200 个字符');
        }
        if (!['countdown', 'anniversary', 'task'].includes(ev.kind)) {
          throw new Error('存在无法识别的事件类型：' + ev.title);
        }
        if (ev.kind === 'countdown' && !isValidISODate(ev.date)) {
          throw new Error('倒数日期无效：' + ev.title);
        }
        if (ev.kind === 'anniversary' &&
            (!['solar', 'lunar'].includes(ev.calendar) ||
             !Number.isInteger(ev.month) || ev.month < 1 || ev.month > 12 ||
             !Number.isInteger(ev.day) || ev.day < 1 || ev.day > (ev.calendar === 'solar' ? 31 : 30))) {
          throw new Error('纪念日日期格式无效：' + ev.title);
        }
        if (ev.kind !== 'task' && ev.leadDays != null &&
            (!Number.isInteger(Number(ev.leadDays)) || Number(ev.leadDays) < 0 || Number(ev.leadDays) > 30)) {
          throw new Error('提前提醒天数无效：' + ev.title);
        }
        if (ev.kind === 'task') {
          if (!['daily', 'weekly', 'monthly', 'quarter', 'yearly', 'custom'].includes(ev.taskRule)) {
            throw new Error('工作事务规则无效：' + ev.title);
          }
          if (ev.taskRule !== 'quarter' && !isValidISODate(ev.date)) {
            throw new Error('工作事务首次截止日期无效：' + ev.title);
          }
          if (ev.leadWorkdays != null &&
              (!Number.isInteger(Number(ev.leadWorkdays)) || Number(ev.leadWorkdays) < 0 || Number(ev.leadWorkdays) > 10)) {
            throw new Error('工作事务提前提醒工作日数无效：' + ev.title);
          }
        }
      }
      if (d.books != null && (!Array.isArray(d.books) ||
          d.books.some((b) => !b || typeof b !== 'object' || typeof b.name !== 'string' || !b.name.trim()))) {
        throw new Error('倒数本数据格式不正确');
      }
      if (d.settings != null && (typeof d.settings !== 'object' || Array.isArray(d.settings))) {
        throw new Error('设置数据格式不正确');
      }
      const settings = { ...DEFAULT_SETTINGS };
      // Only accept known settings keys; ignore arbitrary imported properties (including prototype keys).
      for (const key of Object.keys(DEFAULT_SETTINGS)) {
        if (d.settings && Object.prototype.hasOwnProperty.call(d.settings, key)) {
          settings[key] = d.settings[key];
        }
      }
      if (d.settings == null || d.settings.workdayMode == null || !['weekends', 'china', 'custom'].includes(settings.workdayMode)) {
        settings.workdayMode = d.settings && d.settings.useAutoHolidays === false ? 'weekends' : 'china';
      }
      settings.useAutoHolidays = settings.workdayMode === 'china';
      if (!['system', 'light', 'dark'].includes(settings.themeMode)) settings.themeMode = 'system';
      if (settings.listLayout !== 'card' && settings.listLayout !== 'list') settings.listLayout = 'list';
      if (!Number.isInteger(Number(settings.quarterLeadWorkdays)) ||
          Number(settings.quarterLeadWorkdays) < 0 || Number(settings.quarterLeadWorkdays) > 365) {
        throw new Error('季度提醒提前工作日数无效');
      }
      settings.quarterLeadWorkdays = Number(settings.quarterLeadWorkdays);
      if (typeof settings.notificationsEnabled !== 'boolean') throw new Error('提醒开关设置格式不正确');
      if (!Number.isInteger(Number(settings.reminderHour)) || Number(settings.reminderHour) < 0 || Number(settings.reminderHour) > 23 ||
          !Number.isInteger(Number(settings.reminderMinute)) || Number(settings.reminderMinute) < 0 || Number(settings.reminderMinute) > 59) {
        throw new Error('提醒时间格式不正确');
      }
      settings.reminderHour = Number(settings.reminderHour);
      settings.reminderMinute = Number(settings.reminderMinute);
      if (typeof settings.useAutoHolidays !== 'boolean') {
        throw new Error('自动节假日设置格式不正确');
      }
      for (const key of ['extraHolidays', 'extraWorkdays']) {
        if (!Array.isArray(settings[key]) || settings[key].length > 5000 ||
            settings[key].some((v) => !isValidISODate(v))) {
          throw new Error('设置中的日期列表格式不正确或超过 5000 项：' + key);
        }
        settings[key] = Array.from(new Set(settings[key]));
      }
      return {
        events: d.events,
        settings,
        books: Array.isArray(d.books) ? d.books : null
      };
  }
  window.KeduState = Object.freeze({ normalize });
})();
