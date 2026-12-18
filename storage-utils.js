/* Resilient local persistence: the primary record is authoritative; backup failure is reported separately. */
(() => {
  'use strict';
  function persist(storage, primaryKey, backupKey, value) {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    let previous = null;
    let backupRead = true;
    try { previous = storage.getItem(primaryKey); }
    catch (error) { backupRead = false; }
    try {
      // localStorage.setItem is atomic for a single key. Write primary first so
      // a full quota cannot block the user's latest data behind a backup write.
      storage.setItem(primaryKey, serialized);
    } catch (error) {
      return { ok: false, backupUpdated: false, error };
    }
    if (previous && backupRead) {
      try {
        storage.setItem(backupKey, previous);
        return { ok: true, backupUpdated: true, error: null };
      } catch (error) {
        return { ok: true, backupUpdated: false, error };
      }
    }
    return { ok: true, backupUpdated: false, error: backupRead ? null : new Error('无法读取旧数据用于备份') };
  }
  window.KeduStorage = Object.freeze({ persist });
})();
