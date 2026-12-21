const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('workday-data.js', 'utf8') + '\nglobalThis.WORKDAY_CN = WORKDAY_CN;';
const context = {};
vm.runInNewContext(source, context, { filename: 'workday-data.js' });
const calendar = context.WORKDAY_CN;

for (const [date, expected] of [
  ['2023-04-05', true], ['2023-04-23', false], ['2023-06-25', false], ['2023-10-07', false],
  ['2024-02-10', true], ['2024-02-04', false], ['2024-09-14', false], ['2024-10-12', false],
  ['2025-01-28', true], ['2025-01-26', false], ['2025-04-27', false], ['2025-10-08', true],
  ['2026-02-15', true], ['2026-02-14', false], ['2026-05-09', false], ['2026-10-10', false],
  ['2027-01-01', true], ['2027-02-05', true], ['2027-04-05', true], ['2027-06-09', true], ['2027-10-07', true]
]) {
  assert.equal(calendar.isHoliday(date), expected, date + ' holiday flag');
}
for (const date of [
  '2023-01-28','2023-04-23','2024-02-04','2024-09-14','2025-01-26',
  '2025-09-28','2026-01-04','2026-02-28','2026-09-20','2026-10-10','2027-01-31','2027-02-14','2027-05-08','2027-09-26','2027-10-09'
]) {
  assert.equal(calendar.isWorkday(date), true, date + ' make-up workday flag');
  assert.equal(calendar.isHoliday(date), false, date + ' must not be a holiday');
}
assert.equal(calendar.coverageStart, 2023);
assert.equal(calendar.coverageEnd, 2027);
console.log('Official workday calendar checks passed (2023–2027).');
