const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync('reminder-planner.js', 'utf8'), sandbox);
assert.equal(typeof sandbox.window.KeduReminderPlanner.create, 'function');

const pad = value => String(value).padStart(2, '0');
const toISO = date => date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
const fromISO = value => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
};
const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date, amount) => {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
};
const dayDiff = (from, to) => Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 86400000);
const workdaysBefore = (date, amount) => {
  let cursor = startOfDay(date);
  let remaining = amount;
  while (remaining > 0) {
    cursor = addDays(cursor, -1);
    if (cursor.getDay() !== 0 && cursor.getDay() !== 6) remaining--;
  }
  return cursor;
};
const lastWorkdayOnOrBefore = date => {
  let cursor = startOfDay(date);
  while (cursor.getDay() === 0 || cursor.getDay() === 6) cursor = addDays(cursor, -1);
  return cursor;
};
const today = startOfDay(new Date());
const countdownDue = addDays(today, 10);
const taskDue = addDays(today, 20);
const events = [
  { id: 'countdown', title: '旅行', kind: 'countdown', date: toISO(countdownDue), leadDays: 3 },
  { id: 'task', title: '交付', kind: 'task', taskRule: 'custom', date: toISO(taskDue), leadWorkdays: 2 }
];
const planner = sandbox.window.KeduReminderPlanner.create({
  getSettings: () => ({ notificationsEnabled: true, reminderHour: 9, reminderMinute: 30 }),
  activeEvents: () => events,
  startOfDay,
  toISO,
  reminderTimestamp: date => date.getTime(),
  reminderRequestCode: () => 100,
  fmtCN: toISO,
  dayDiff,
  fromISO,
  addDays,
  lunarOccurrence: () => null,
  solarOccurrence: () => null,
  lastWorkdayOnOrBefore,
  workdaysBefore,
  quarterOf: () => 1,
  quarterEnd: (year, quarter) => new Date(year, quarter * 3, 0)
});

const plan = planner.collectNativeReminders();
assert.equal(plan.length, 4, 'countdown and task should each have lead-day and due-day reminders');
assert.equal(new Set(plan.map(item => item.requestCode)).size, plan.length, 'request-code collisions must be resolved');
assert.ok(plan.every(item => item.localHour === 9 && item.localMinute === 30));
assert.ok(plan.every(item => item.title.startsWith('刻度 · ')));
assert.ok(plan.some(item => item.body.includes('工作事务截止日')));
assert.ok(plan.some(item => item.body.includes('工作事务今天截止')));

const disabledPlanner = sandbox.window.KeduReminderPlanner.create({
  getSettings: () => ({ notificationsEnabled: false }),
  activeEvents: () => events
});
assert.deepEqual(Array.from(disabledPlanner.collectNativeReminders()), []);

console.log('Reminder planner countdown, task, lead/due and collision tests passed.');
