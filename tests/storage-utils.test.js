const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = { window: {} };
vm.runInNewContext(fs.readFileSync('storage-utils.js', 'utf8'), context);
const persist = context.window.KeduStorage.persist;

function memoryStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); }
  };
}

const normal = memoryStorage({ main: '{"old":true}' });
const ok = persist(normal, 'main', 'backup', { current: true });
assert.equal(ok.ok, true);
assert.equal(ok.backupUpdated, true);
assert.equal(normal.data.get('backup'), '{"old":true}');
assert.deepEqual(JSON.parse(normal.data.get('main')), { current: true });

const backupFails = memoryStorage({ main: 'old' });
backupFails.setItem = (key, value) => {
  if (key === 'backup') throw new Error('QuotaExceededError');
  backupFails.data.set(key, String(value));
};
const partial = persist(backupFails, 'main', 'backup', 'new');
assert.equal(partial.ok, true);
assert.equal(partial.backupUpdated, false);
assert.equal(backupFails.data.get('main'), 'new');

const mainFails = memoryStorage({ main: 'old' });
mainFails.setItem = (key, value) => {
  if (key === 'main') throw new Error('QuotaExceededError');
  mainFails.data.set(key, String(value));
};
const failed = persist(mainFails, 'main', 'backup', 'new');
assert.equal(failed.ok, false);
assert.equal(mainFails.data.get('main'), 'old');

const readFails = {
  getItem() { throw new Error('SecurityError'); },
  setItem(key, value) { this.saved = [key, String(value)]; }
};
const readable = persist(readFails, 'main', 'backup', { safe: true });
assert.equal(readable.ok, true);
assert.equal(readable.backupUpdated, false);
assert.equal(readFails.saved[0], 'main');

console.log('Storage persistence tests passed.');
