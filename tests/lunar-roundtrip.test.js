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
assert.equal(lunar.supports(1979), true); // 内部衔接数据，APP 对外选择范围从 1980 年开始
assert.equal(lunar.supports(2051), false);

let checked = 0;
for (let timestamp = Date.UTC(1980, 0, 1); timestamp <= Date.UTC(2050, 11, 31); timestamp += 86400000) {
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
assert.equal(checked, 25933, 'full Gregorian date coverage');
console.log(`Lunar conversion round-trip passed: ${checked} days (1980–2050).`);
