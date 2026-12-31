const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync('event-model.js', 'utf8'), sandbox);
assert.equal(typeof sandbox.window.KeduEventModel.create, 'function');

const pad = (n) => String(n).padStart(2, '0');
const toISO = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const fromISO = (value) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
};
const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date, amount) => {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
};
const dayDiff = (from, to) => Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 86400000);
const workdaysBetween = (from, to) => {
  let count = 0;
  for (let cursor = addDays(startOfDay(from), 1); cursor <= startOfDay(to); cursor = addDays(cursor, 1)) {
    if (cursor.getDay() !== 0 && cursor.getDay() !== 6) count++;
  }
  return count;
};
const workdaysBefore = (date, amount) => {
  let cursor = startOfDay(date);
  let count = 0;
  while (count < amount) {
    cursor = addDays(cursor, -1);
    if (cursor.getDay() !== 0 && cursor.getDay() !== 6) count++;
  }
  return cursor;
};
const lunar = {
  supports: () => true,
  leapMonth: () => 0,
  lunarToSolar: () => null,
  daysInMonth: () => 30,
  describe: () => '农历文案',
  solarToLunar: () => null
};
const model = sandbox.window.KeduEventModel.create({
  CAT_COLORS: { 其他: '#888', 工作: '#08f', 爱情: '#f08' },
  LUNAR_MAX: 2100,
  LunarCN: lunar,
  daysInSolarMonth: (year, month) => new Date(year, month, 0).getDate(),
  dayDiff,
  fmtCN: toISO,
  weekday: (date) => ['日', '一', '二', '三', '四', '五', '六'][date.getDay()],
  addDays,
  fromISO,
  lastWorkdayOnOrBefore: (date) => startOfDay(date),
  workdaysBetween,
  workdaysBefore,
  startOfDay,
  nextTaskDue: (ev) => fromISO(ev.date)
});

const today = new Date(2030, 0, 1);
const countdown = model.buildModel({
  id: 'countdown', title: '目标日', kind: 'countdown', category: '其他',
  date: '2030-01-10', leadDays: 0
}, today);
assert.equal(countdown.days, 9);
assert.equal(countdown.bigText, '9');
assert.equal(toISO(countdown.dueDate), '2030-01-10');

const anniversary = model.buildModel({
  id: 'anniversary', title: '十周年', kind: 'anniversary', calendar: 'solar',
  month: 1, day: 2, startYear: 2020, category: '爱情', leadDays: 0
}, today);
assert.equal(anniversary.ordinal, 10);
assert.equal(anniversary.special, true);
assert.equal(anniversary.days, 1);

const task = model.buildModel({
  id: 'task', title: '已过期事务', kind: 'task', taskRule: 'custom',
  date: '2029-12-30', leadWorkdays: 2, category: '工作'
}, today);
assert.equal(task.overdue, true);
assert.equal(task.bigText, '已逾期 2 天');
assert.equal(task.stateKind, 'done');

const recurring = model.buildModel({
  id: 'daily', title: '每日巡檢', kind: 'task', taskRule: 'daily',
  date: '2030-01-03', leadWorkdays: 1, category: '工作'
}, today);
assert.equal(toISO(recurring.dueDate), '2030-01-03');
assert.equal(recurring.overdue, false);
assert.match(recurring.leadText, /每天/);
assert.equal(recurring.workdaysLeft, 2, 'daily task countdown must use calendar days');
assert.equal(recurring.daysUnit, '天');
assert.match(recurring.stateText, /1 天后开始提醒/);

const quarter = model.currentQuarter(today);
assert.equal(quarter.q, 1);
assert.equal(toISO(quarter.end), '2030-03-31');
assert.equal(typeof model.solarOccurrence, 'function');
assert.equal(typeof model.lunarOccurrence, 'function');

console.log('Event model countdown, anniversary, task and quarter tests passed.');
