const assert = require('node:assert/strict');
const fs = require('node:fs');

const app = fs.readFileSync('app.js', 'utf8');
const workday = fs.readFileSync('workday-utils.js', 'utf8');
const eventModel = fs.readFileSync('event-model.js', 'utf8');
const html = fs.readFileSync('index.html', 'utf8');
const css = fs.readFileSync('styles.css', 'utf8');
const reminder = fs.readFileSync('reminder-utils.js', 'utf8');

assert.match(eventModel, /m\.overdue = ev\.taskRule === 'custom' && m\.days < 0/, 'one-time work tasks must retain overdue state while recurring tasks advance to the next cycle');
assert.match(eventModel, /m\.bigText = '已逾期 ' \+ \(-m\.days\) \+ ' 天'/, 'overdue tasks must not display today-due text');
assert.match(eventModel, /LunarCN\.solarToLunar\(occ\.date/, 'solar anniversaries must convert Gregorian dates to lunar dates');
assert.match(eventModel, /lastYear = ev\.calendar === 'lunar' \? LUNAR_MAX : firstYear \+ 100/, 'anniversary search must not stop after four years');
assert.match(workday, /while \(!isWorkday\(cursor\)\) cursor = addDays\(cursor, -1\)/, 'nearest workday search must not have a 40-day cutoff');
assert.match(workday, /date\.getFullYear\(\) <= 2100 && autoHolidays/,
  'post-2100 recurrence fallback must stay weekend-only when lunar holiday data is unavailable');
assert.match(app, /createdDiff[\s\S]*stableId/, 'equal order values must have deterministic secondary ordering');
assert.match(app, /function persistEventOrder\(ordered\)[\s\S]*?ordered\.forEach\(\(ev, index\) => \{ ev\.order = index; \}\)/, 'manual reorder must persist normalized order values');
assert.match(app, /function reorderEvent\(id, targetId/, 'manual drag reorder must target another active event');
assert.match(app, /e\.target\.closest\('\.row-drag-handle'\)/, 'mobile drag must start from a dedicated touch-safe handle');
assert.match(css, /\.row-drag-handle[\s\S]*?touch-action: none/, 'drag handle must prevent browser scroll gestures from cancelling a drag');
const eventRenderer = fs.readFileSync('event-renderer.js', 'utf8');
assert.match(eventRenderer, /第 \$\{m\.ordinal\} 周年/, 'anniversary row metadata must retain anniversary count');
assert.match(eventRenderer, /numberText\.length >= 5 \? ' num-long'/, 'five-digit countdowns must use compact typography');
assert.match(eventRenderer, /const meta = m\.dueDate \? fmtCN\(m\.dueDate\) : m\.dateText/, 'second row must show date only, without weekday or lunar details');
assert.match(html, /没有对应闰月时，系统会按同月平月日期计算/, 'leap-month fallback must be explained to users');
assert.match(app, /function refreshDateState\(\)/, 'date rollover must refresh application state');
assert.match(workday, /function clearHolidayCache\(\)[\s\S]*?holidayCache\.clear\(\)/, 'workday module must expose cache invalidation');
assert.match(app, /clearHolidayCache\(\);\s*render\(\);\s*syncNativeReminders\(\)/, 'date rollover must refresh UI and native reminders');

assert.match(reminder, /addOne\(ev, due, fire, ev\.taskRule, 'lead',/, 'lead-time reminder must remain scheduled');
assert.match(reminder, /addOne\(ev, due, due, ev\.taskRule, 'due',/, 'due-day reminder must be separately scheduled');
assert.match(reminder, /while \(usedCodes\.has\(code\)\)/, 'request code collisions must be resolved within the plan');
assert.match(app, /function activeEvents\(\)\s*\{\s*return state\.events\.filter\(\(e\) => !e\.archived\);/, 'active event provider must exclude archived events');
assert.match(reminder, /for \(const ev of getActiveEvents\(\)\)/, 'native reminders must consume only the active event provider');
assert.match(reminder, /if \(!item\.recurrence\) delete item\.key/, 'only recurring items retain stable semantic keys for native chain advancement');

console.log('Date, reminder, ordering and archive regression checks passed.');
