const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync('reminder-utils.js', 'utf8'), sandbox);
const pad = (n) => String(n).padStart(2, '0');
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = (s) => { const [y,m,d] = s.split('-').map(Number); return new Date(y,m-1,d); };
const startOfDay = (d) => new Date(d.getFullYear(),d.getMonth(),d.getDate());
const addDays = (d,n) => { const x=new Date(d); x.setDate(x.getDate()+n); return x; };
const dayDiff = (a,b) => Math.round((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/86400000);
let current = new Date(2030,0,1,8,0,0);
const settings = { notificationsEnabled: true, reminderHour: 9, reminderMinute: 0, extraWorkdays: ['2101-01-03'], extraHolidays: ['2101-01-04'] };
const state = { settings, events: [] };
const storageMap = new Map();
const firedReminderKeys = new Set();
const storage = { getItem:k=>storageMap.has(k)?storageMap.get(k):null, setItem:(k,v)=>storageMap.set(k,v) };
const workday = (d) => startOfDay(d);
const cycleSandbox = { window: {} };
vm.runInNewContext(fs.readFileSync('task-cycle-utils.js', 'utf8'), cycleSandbox);
const taskCycles = cycleSandbox.window.KeduTaskCycle.create({
  fromISO, startOfDay, addDays, dayDiff,
  daysInSolarMonth: (y,m) => new Date(y,m,0).getDate(),
  lastWorkdayOnOrBefore: workday
});
const utils = sandbox.window.KeduReminderUtils.create({
  getState:()=>state, getToday:()=>startOfDay(current), getCurrentDate:()=>new Date(current),
  getNow:()=>current.getTime(), getActiveEvents:()=>state.events.filter(e=>!e.archived),
  getStorage:()=>storage, startOfDay, toISO, fromISO, addDays, dayDiff,
  fmtCN:toISO, lunarOccurrence:()=>null, solarOccurrence:(ev,y)=>new Date(y,ev.month-1,ev.day),
  lastWorkdayOnOrBefore:workday, workdaysBefore:(d,n)=>addDays(d,-n),
  quarterOf:(d)=>Math.ceil((d.getMonth()+1)/3), quarterEnd:(y,q)=>new Date(y,q*3,0),
  nextTaskOccurrences: taskCycles.nextOccurrences,
  isWorkday: (date) => toISO(date) === '2030-01-05'
    || (toISO(date) !== '2030-01-04' && date.getDay() !== 0 && date.getDay() !== 6),
  isReminderFired: (key) => firedReminderKeys.has(key)
});

state.events.push({id:'countdown-1',title:'旅行',kind:'countdown',date:'2030-01-10',leadDays:2});
let payload = utils.collectNativeReminders();
let reminders = payload.items;
assert.equal(reminders.length,2,'countdown must create a lead reminder and a due-day reminder');
assert.deepEqual(Array.from(reminders, x=>x.localDate).sort(),['2030-01-08','2030-01-10']);
assert.equal(new Set(reminders.map(x=>x.requestCode)).size,2,'request codes must be unique');
assert.ok(reminders.every(x=>x.title==='刻度 · 旅行'));
assert.equal(payload.version,2,'native reminder payload must be versioned');


state.events.push({id:'task-1',title:'交付',kind:'task',taskRule:'custom',date:'2030-01-15',leadWorkdays:2});
payload = utils.collectNativeReminders();
reminders = payload.items;
assert.ok(reminders.some(x=>x.body.startsWith('工作事务今天截止：')), 'task must get a distinct due-day reminder');

state.events.push({id:'task-daily',title:'每日巡检',kind:'task',taskRule:'daily',date:'2030-01-02',leadWorkdays:1});
payload = utils.collectNativeReminders();
reminders = payload.items;
assert.equal(reminders.filter(x=>x.title==='刻度 · 每日巡检').length,2,
  'daily recurring task must schedule one lead and one due alarm; native delivery replenishes the chain');
assert.ok(reminders.filter(x=>x.title==='刻度 · 每日巡检').every(x=>
  x.recurrence && x.recurrence.version===1 && x.recurrence.rule==='daily' && x.key),
  'recurring alarms must retain stable semantic keys and recurrence descriptors');
assert.ok(payload.calendar && payload.calendar.version===1,
  'recurring alarm payload must carry a workday calendar snapshot');
assert.ok(payload.calendar.forceWorkdays.includes('2030-01-05'),
  'calendar snapshot must preserve user-added weekend workdays');
assert.ok(payload.calendar.forceHolidays.includes('2030-01-04'),
  'calendar snapshot must preserve user-added weekday holidays');
assert.ok(payload.calendar.forceWorkdays.includes('2101-01-03')
  && payload.calendar.forceHolidays.includes('2101-01-04'),
  'personal overrides must survive beyond the bundled calendar range');

const dailyItems = reminders.filter(x=>x.title==='刻度 · 每日巡检');
const dailyLead = dailyItems.find(x=>x.recurrence.phase==='lead');
const dailyDue = dailyItems.find(x=>x.recurrence.phase==='due');
firedReminderKeys.add(dailyLead.key);
payload = utils.collectNativeReminders();
reminders = payload.items;
const afterLead = reminders.filter(x=>x.title==='刻度 · 每日巡检');
assert.ok(afterLead.some(x=>x.recurrence.phase==='due' && x.recurrence.currentDueDate==='2030-01-02'),
  'sync after lead delivery must preserve the still-pending due phase');
assert.ok(afterLead.some(x=>x.recurrence.phase==='lead' && x.recurrence.currentDueDate==='2030-01-03'),
  'sync after lead delivery must preserve the next lead chain');
firedReminderKeys.add(dailyDue.key);
payload = utils.collectNativeReminders();
reminders = payload.items;
const afterBoth = reminders.filter(x=>x.title==='刻度 · 每日巡检');
assert.ok(afterBoth.some(x=>x.recurrence.phase==='lead' && x.recurrence.currentDueDate==='2030-01-03'),
  'sync after both phases must move the lead chain forward');
assert.ok(afterBoth.some(x=>x.recurrence.phase==='due' && x.recurrence.currentDueDate==='2030-01-03'),
  'sync after both phases must move the due chain forward');

state.events.push({id:'task-overlap',kind:'task',taskRule:'daily',date:'2030-01-02',
  leadWorkdays:5,title:'重叠提前提醒'});
payload = utils.collectNativeReminders();
reminders = payload.items;
const overlap = reminders.filter(x=>x.title==='刻度 · 重叠提前提醒');
const overlapLead = overlap.find(x=>x.recurrence.phase==='lead');
assert.equal(overlapLead.recurrence.currentDueDate,'2030-01-02');
firedReminderKeys.add(overlapLead.key);
payload = utils.collectNativeReminders();
reminders = payload.items;
const overlapAfterLead = reminders.filter(x=>x.title==='刻度 · 重叠提前提醒');
assert.ok(overlapAfterLead.some(x=>x.recurrence.phase==='due'
  && x.recurrence.currentDueDate==='2030-01-02'),
  'overlapping lead windows must not remove the current due phase');
assert.ok(overlapAfterLead.some(x=>x.recurrence.phase==='lead'
  && x.recurrence.currentDueDate==='2030-01-06'),
  'overlapping lead windows must skip already-past lead dates instead of firing repeatedly');


settings.notificationsEnabled = false;
assert.equal(utils.collectNativeReminders().items.length,0, 'disabled notifications must produce no alarms');


current = new Date(2030,0,1,10,0,0);
settings.notificationsEnabled = true;
state.events = [{id:'catchup',title:'当天事项',kind:'countdown',date:'2030-01-01',leadDays:0}];
const blockedWriteUtils = sandbox.window.KeduReminderUtils.create({
  getState:()=>state, getToday:()=>startOfDay(current), getCurrentDate:()=>new Date(current),
  getNow:()=>current.getTime(), getActiveEvents:()=>state.events,
  getStorage:()=>({getItem:()=>null,setItem:()=>{throw new Error('storage quota');}}),
  startOfDay,toISO,fromISO,addDays,dayDiff,fmtCN:toISO,lunarOccurrence:()=>null,
  solarOccurrence:(ev,y)=>new Date(y,ev.month-1,ev.day),lastWorkdayOnOrBefore:workday,
  workdaysBefore:(d,n)=>addDays(d,-n),quarterOf:(d)=>Math.ceil((d.getMonth()+1)/3),
  quarterEnd:(y,q)=>new Date(y,q*3,0), nextTaskOccurrences: taskCycles.nextOccurrences
});
const firstCatchup = blockedWriteUtils.collectNativeReminders().items[0].at;
const secondCatchup = blockedWriteUtils.collectNativeReminders().items[0].at;
assert.equal(secondCatchup,firstCatchup,'same-day catch-up must remain stable when storage writes fail');

const blockedReadUtils = sandbox.window.KeduReminderUtils.create({
  getState:()=>state, getToday:()=>startOfDay(current), getCurrentDate:()=>new Date(current),
  getNow:()=>current.getTime(), getActiveEvents:()=>state.events,
  getStorage:()=>({getItem:()=>{throw new Error('storage unavailable');},setItem:()=>{throw new Error('storage unavailable');}}),
  startOfDay,toISO,fromISO,addDays,dayDiff,fmtCN:toISO,lunarOccurrence:()=>null,
  solarOccurrence:(ev,y)=>new Date(y,ev.month-1,ev.day),lastWorkdayOnOrBefore:workday,
  workdaysBefore:(d,n)=>addDays(d,-n),quarterOf:(d)=>Math.ceil((d.getMonth()+1)/3),
  quarterEnd:(y,q)=>new Date(y,q*3,0)
});
const firstReadFailureCatchup = blockedReadUtils.collectNativeReminders().items[0].at;
const secondReadFailureCatchup = blockedReadUtils.collectNativeReminders().items[0].at;
assert.equal(secondReadFailureCatchup,firstReadFailureCatchup,'same-day catch-up must remain stable when storage reads fail');

console.log('Reminder planning lead/due, task, catch-up, request-code and disabled-state tests passed.');
