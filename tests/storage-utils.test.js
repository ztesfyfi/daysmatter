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


const normalizeIdentity = (v) => { if (!v || !Array.isArray(v.events)) throw new Error('invalid state'); return v; };
const primaryValid = memoryStorage({ main: JSON.stringify({ events: [{ id: 'p' }] }), backup: JSON.stringify({ events: [{ id: 'b' }] }) });
assert.equal(context.window.KeduStorage.restore(primaryValid, 'main', 'backup', normalizeIdentity).source, 'primary');
const brokenPrimary = memoryStorage({ main: '{broken', backup: JSON.stringify({ events: [{ id: 'restored' }] }) });
const restored = context.window.KeduStorage.restore(brokenPrimary, 'main', 'backup', normalizeIdentity);
assert.equal(restored.source, 'backup');
assert.equal(restored.value.events[0].id, 'restored');
assert.equal(JSON.parse(brokenPrimary.data.get('main')).events[0].id, 'restored');
const brokenBoth = memoryStorage({ main: '{broken', backup: '{also-broken' });
const unavailable = context.window.KeduStorage.restore(brokenBoth, 'main', 'backup', normalizeIdentity);
assert.equal(unavailable.source, 'empty');
assert.ok(unavailable.primaryError);
assert.ok(unavailable.backupError);
const getterDenied = context.window.KeduStorage.restoreFrom(() => { throw new Error('SecurityError: localStorage getter'); }, 'main', 'backup', normalizeIdentity);
assert.equal(getterDenied.source, 'empty');
assert.ok(getterDenied.primaryError);
const denied = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); } };
const deniedResult = context.window.KeduStorage.restore(denied, 'main', 'backup', normalizeIdentity);
assert.equal(deniedResult.source, 'empty');
assert.ok(deniedResult.primaryError);
assert.ok(deniedResult.backupError);

const emptyPrimary = memoryStorage({ main: '', backup: JSON.stringify({ events: [{ id: 'from-backup' }] }) });
assert.equal(context.window.KeduStorage.restore(emptyPrimary, 'main', 'backup', normalizeIdentity).source, 'backup');
const backupOnlyCorrupt = memoryStorage({ backup: '' });
const backupOnlyResult = context.window.KeduStorage.restore(backupOnlyCorrupt, 'main', 'backup', normalizeIdentity);
assert.equal(backupOnlyResult.source, 'empty');
assert.ok(backupOnlyResult.backupError, 'an empty backup file must be reported as corrupt');
const restoreWriteDenied = memoryStorage({ main: 'broken', backup: JSON.stringify({ events: [{ id: 'memory-only' }] }) });
restoreWriteDenied.setItem = () => { throw new Error('QuotaExceededError'); };
const memoryRecovered = context.window.KeduStorage.restore(restoreWriteDenied, 'main', 'backup', normalizeIdentity);
assert.equal(memoryRecovered.source, 'backup');
assert.equal(memoryRecovered.value.events[0].id, 'memory-only');

const readBackup = context.window.KeduStorage.readBackup;
assert.deepEqual(readBackup(memoryStorage({ backup: JSON.stringify({ events: [{ id: 'b' }] }) }),
  'backup', normalizeIdentity).value.events[0].id, 'b');
assert.equal(readBackup(memoryStorage({}), 'backup', normalizeIdentity).value, null);
assert.ok(readBackup(memoryStorage({ backup: '{broken' }), 'backup', normalizeIdentity).error);
assert.ok(readBackup(memoryStorage({ backup: JSON.stringify({ wrong: true }) }), 'backup', normalizeIdentity).error);

console.log('Storage persistence and recovery tests passed.');
