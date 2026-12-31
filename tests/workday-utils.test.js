const assert = require('node:assert/strict');
const WorkdayUtils = require('../workday-utils.js');
const DateUtils = require('../date-utils.js');

const officialHolidays = new Set(['2026-02-15', '2026-02-16']);
const officialWorkdays = new Set(['2026-02-14']);
const official = {
  holidays: { 2026: true },
  isHoliday: (date) => officialHolidays.has(date),
  isWorkday: (date) => officialWorkdays.has(date)
};
const lunar = {
  lunarToSolar: () => null
};
let settings = {
  workdayMode: 'china',
  extraWorkdays: [],
  extraHolidays: []
};
const rules = WorkdayUtils.create({
  ...DateUtils,
  lunar,
  official,
  getSettings: () => settings
});
const date = (iso) => DateUtils.fromISO(iso);

assert.equal(rules.isWorkday(date('2026-02-14')), true, 'official make-up workday overrides weekend');
assert.equal(rules.isWorkday(date('2026-02-15')), false, 'official holiday overrides weekday');
assert.equal(rules.isWorkday(date('2026-02-16')), false, 'official holiday range');
settings.extraWorkdays = ['2026-02-14'];
settings.extraHolidays = ['2026-02-14'];
assert.equal(rules.isWorkday(date('2026-02-14')), true, 'personal make-up workday has highest priority');
settings.extraWorkdays = [];
settings.extraHolidays = ['2026-02-16'];
assert.equal(rules.isWorkday(date('2026-02-16')), false, 'personal holiday override');
settings = { workdayMode: 'weekends', extraWorkdays: [], extraHolidays: [] };
assert.equal(rules.isWorkday(date('2026-02-14')), false, 'weekends-only mode ignores official make-up days');
assert.equal(rules.isWorkday(date('2026-02-16')), true, 'weekdays-only mode ignores official holidays');
settings = { workdayMode: 'china', extraWorkdays: [], extraHolidays: [] };
assert.equal(rules.workdaysBetween(date('2026-02-13'), date('2026-02-17')), 2, 'range counts make-up workday and regular Tuesday');
assert.equal(DateUtils.toISO(rules.workdaysBefore(date('2026-02-17'), 2)), '2026-02-13', 'workdaysBefore excludes anchor day and counts the preceding make-up workday');
assert.equal(DateUtils.toISO(rules.lastWorkdayOnOrBefore(date('2026-02-15'))), '2026-02-14', 'last workday backs out of holiday/weekend');
assert.ok(rules.autoHolidays(2028).has('2028-01-01'), 'fallback includes New Year');
assert.ok(rules.autoHolidays(2028).has('2028-05-01'), 'fallback includes Labor Day');
rules.clearCache();
console.log('Workday utility checks passed.');
