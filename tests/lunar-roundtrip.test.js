const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('lunar-data.js', 'utf8') + '\n' +
  fs.readFileSync('lunar.js', 'utf8') + '\nglobalThis.LunarCN = LunarCN;';
const context = {};
vm.runInNewContext(source, context, { filename: 'lunar-conversion.js' });
const lunar = context.LunarCN;

assert.equal(lunar.START, 1900); // 1900 年末仅作为 1901 年初衔接数据
assert.equal(lunar.END, 2100);
assert.equal(lunar.supports(1900), true);
assert.equal(lunar.supports(1901), true);
assert.equal(lunar.supports(2100), true);
assert.equal(lunar.supports(2101), false);
assert.equal(lunar.leapMonth(2033), 11);

// 边界：1901-01-01 落在 1900 年农历十一月；2100 农历十二月延伸至 2101-01-28。
assert.deepEqual(
  JSON.parse(JSON.stringify(lunar.solarToLunar(1901, 1, 1))),
  { year: 1900, month: 11, day: 11, isLeap: false }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(lunar.lunarToSolar(1901, 1, 1))),
  { y: 1901, m: 2, d: 19 }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(lunar.lunarToSolar(2100, 12, 29))),
  { y: 2101, m: 1, d: 28 }
);

// HKO 官方对照表抽查：2027 年春节为 2 月 6 日；2 月 5 日仍是腊月廿九。
// 2027 年春节为 2 月 6 日；2 月 5 日仍是上一农历年的腊月廿九。
assert.deepEqual(
  JSON.parse(JSON.stringify(lunar.solarToLunar(2027, 2, 6))),
  { year: 2027, month: 1, day: 1, isLeap: false }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(lunar.solarToLunar(2027, 2, 5))),
  { year: 2026, month: 12, day: 29, isLeap: false }
);

// HKO 2033 年对照表：1 月 31 日为正月初一，12 月 22 日再次进入十一月（闰十一月）。
assert.deepEqual(
  JSON.parse(JSON.stringify(lunar.solarToLunar(2033, 1, 31))),
  { year: 2033, month: 1, day: 1, isLeap: false }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(lunar.solarToLunar(2033, 11, 22))),
  { year: 2033, month: 11, day: 1, isLeap: false }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(lunar.solarToLunar(2033, 12, 22))),
  { year: 2033, month: 11, day: 1, isLeap: true }
);
assert.deepEqual(
  JSON.parse(JSON.stringify(lunar.lunarToSolar(2033, 11, 1, true))),
  { y: 2033, m: 12, d: 22 }
);

let checked = 0;
for (let timestamp = Date.UTC(1901, 0, 1); timestamp <= Date.UTC(2100, 11, 31); timestamp += 86400000) {
  const date = new Date(timestamp);
  const solar = { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
  const lunarDate = lunar.solarToLunar(solar.y, solar.m, solar.d);
  assert.ok(lunarDate, `missing lunar date for ${JSON.stringify(solar)}`);
  const back = lunar.lunarToSolar(lunarDate.year, lunarDate.month, lunarDate.day, lunarDate.isLeap);
  assert.ok(back, `missing solar date for ${JSON.stringify(lunarDate)}`);
  assert.deepEqual(
    [back.y, back.m, back.d],
    [solar.y, solar.m, solar.d],
    `round-trip mismatch for ${JSON.stringify(solar)}`
  );
  checked++;
}
assert.equal(checked, 73049, 'full Gregorian date coverage 1901-2100');
console.log(`Lunar conversion round-trip passed: ${checked} days (1901–2100).`);
