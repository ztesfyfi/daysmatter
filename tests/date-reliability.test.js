const assert = require('node:assert/strict');
const fs = require('node:fs');

const app = fs.readFileSync('app.js', 'utf8');

const taskBranch = app.slice(app.indexOf('// 大数字'), app.indexOf('// 状态'));
assert.match(taskBranch, /ev\.kind === 'task'[\s\S]*?m\.days < 0[\s\S]*?已过期/, 'Expired tasks must not render as due today');
const stateBranch = app.slice(app.indexOf('// 状态'), app.indexOf('m.sort ='));
assert.match(stateBranch, /ev\.kind === 'task'[\s\S]*?m\.days < 0[\s\S]*?stateKind = 'done'/, 'Expired tasks need an expired state');

const anniversary = app.slice(app.indexOf('function nextAnniversary'), app.indexOf('const isSpecialOrdinal'));
assert.match(anniversary, /lastYear[\s\S]*?y <= lastYear/, 'Anniversary search must cover the supported range, not four years');
const model = app.slice(app.indexOf('function buildModel'), app.indexOf('/* ---------------- 渲染'));
assert.match(model, /LunarCN\.solarToLunar\([\s\S]*?occ\.date\.getFullYear\(\)/, 'Solar anniversaries must convert their occurrence to lunar text');
assert.doesNotMatch(model, /ev\.calendar === 'lunar'[\s\S]*?LunarCN\.lunarToSolar\(occ\.date/, 'Solar anniversary lunar subtitle must not call lunar-to-solar with a solar date');

const workdaySearch = app.slice(app.indexOf('function lastWorkdayOnOrBefore'), app.indexOf('function quarterOf'));
assert.match(workdaySearch, /while \(!isWorkday\(d\)\) d = addDays\(d, -1\)/);
assert.doesNotMatch(workdaySearch, /guard\+\+ < 40/);

assert.match(app, /leapFallback[\s\S]*?保存时将按同月平月计算/, 'Leap-month fallback must be explained before saving');
assert.match(app, /function compareManualOrder/);
assert.match(app, /ordered\.forEach\(\(ev, position\) => \{ ev\.order = \(position \+ 1\) \* 1000; \}\)/, 'Manual reordering must normalize duplicate order values');

const reminders = app.slice(app.indexOf('function collectNativeReminders'), app.indexOf('function syncNativeReminders'));
assert.match(reminders, /requestCode: list\.length \+ 1/);
assert.match(reminders, /addFire\(ev, due, start, .*:lead/);
assert.match(reminders, /toISO\(start\) !== toISO\(due\)[\s\S]*?addFire\(ev, due, due, .*:due/, 'Lead reminder must be followed by a due-day reminder');
assert.match(reminders, /for \(const ev of activeEvents\(\)\)/, 'Archived events must remain excluded from reminders');

const manifest = fs.readFileSync('android/AndroidManifest.xml', 'utf8');
for (const variant of ['CountdownWidgetProvider', 'CountdownWidget2x2Provider', 'CountdownWidget2x4Provider', 'CountdownWidget2x5Provider']) {
  const pos = manifest.indexOf(variant);
  const next = manifest.indexOf('</receiver>', pos);
  const receiver = manifest.slice(pos, next);
  assert.match(receiver, /android\.intent\.action\.DATE_CHANGED/, variant + ' must refresh on date changes');
}
console.log('Date, anniversary, ordering, reminder and rollover regressions passed.');
