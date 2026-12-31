const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync('event-renderer.js', 'utf8'), sandbox);
assert.equal(typeof sandbox.window.KeduEventRenderer.create, 'function');
const renderer = sandbox.window.KeduEventRenderer.create({
  escapeHtml: (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]),
  formatDate: (date) => `日期-${date.getDate()}`
});
const countdown = renderer.rowHTML({
  id: 'x<1', title: '<重要日>', kind: 'countdown', days: 12345,
  dateText: '2030-01-02', dueDate: new Date(2030, 0, 2), ev: {}
});
assert.match(countdown, /data-id="x&lt;1"/);
assert.match(countdown, /&lt;重要日&gt;/);
assert.match(countdown, /num-long/);
assert.match(countdown, />12345</);
assert.match(countdown, /日期-2/);
const anniversary = renderer.rowHTML({
  id: 'a', title: '周年', kind: 'anniversary', days: 0, ordinal: 3,
  dateText: '2030-01-02', dueDate: new Date(2030, 0, 2), ev: {}
});
assert.match(anniversary, /第 3 周年/);
assert.match(anniversary, />今天</);
const archived = renderer.rowHTML({
  id: 'old', title: '旧事项', kind: 'countdown', days: -2,
  dateText: '2029-12-30', dueDate: new Date(2029, 11, 30), ev: { archived: true }
});
assert.match(archived, /row-block archived/);
assert.doesNotMatch(archived, /还有|已经/);
const task = renderer.rowHTML({
  id: 'task', title: '事务', kind: 'task', overdue: true, days: 4,
  workdaysLeft: 0, dateText: '2030-01-02', dueDate: new Date(2030, 0, 2), ev: {}
});
assert.match(task, /逾期天/);
assert.match(task, /已经/);
const dailyTask = renderer.rowHTML({ id: 'daily', title: '每日任务', kind: 'task', overdue: false, days: 2, workdaysLeft: 2, ev: { taskRule: 'daily' } });
assert.match(dailyTask, /<span class="unit">天<\/span>/);
assert.doesNotMatch(dailyTask, /工作日/);
const book = renderer.bookRow('all<', '📚', '<全部>', 2, '最近事项', '');
assert.match(book, /data-book="all&lt;"/);
assert.match(book, /&lt;全部&gt;/);
assert.match(book, /最近事项/);
assert.match(book, /background:#F0F1F3/);
console.log('Event renderer row and book HTML tests passed.');
