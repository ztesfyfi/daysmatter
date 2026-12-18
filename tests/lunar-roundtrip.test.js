const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('lunar-data.js', 'utf8') + '\n' +
  fs.readFileSync('lunar.js', 'utf8') + '\nglobalThis.LunarCN = LunarCN;';
const context = {};
vm.runInNewContext(source, context, { filename: 'lunar-conversion.js' });
const lunar = context.LunarCN;

assert.equal(lunar.START, 1979);
assert.equal(lunar.END, 2050);
assert.equal(lunar.supports(1980), true);
assert.equal(lunar.supports(2050), true);
assert.equal(lunar.supports(1979), true); // 内部保留 1979 年用于 1980 年年初衔接
assert.equal(lunar.supports(2051), false);

let checked = 0;
for (let year = 1980; year <= 2050; year++) {
  const leap = lunar.leapMonth(year);
  for (let month = 1; month <= 12; month++) {
    for (const isLeap of [false, true]) {
      if (isLeap && leap !== month) continue;
      const length = lunar.daysInMonth(year, month, isLeap);
      if (!length) continue;
      for (let day = 1; day <= length; day++) {
        const solar = lunar.lunarToSolar(year, month, day, isLeap);
        assert.ok(solar, `missing solar date: ${year}-${month}-${day} leap=${isLeap}`);
        const back = lunar.solarToLunar(solar.y, solar.m, solar.d);
        assert.ok(back, `missing lunar date for ${JSON.stringify(solar)}`);
        assert.equal(back.year, year, 'year round-trip');
        assert.equal(back.month, month, 'month round-trip');
        assert.equal(back.day, day, 'day round-trip');
        assert.equal(back.isLeap, isLeap, 'leap-month round-trip');
        checked++;
      }
    }
  }
}
assert.ok(checked > 25000, `expected full-range coverage, got ${checked}`);
console.log(`Lunar conversion round-trip passed: ${checked} days (1980–2050).`);
