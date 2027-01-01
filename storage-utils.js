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
  function restore(storage, primaryKey, backupKey, normalize) {
    let primaryError = null;
    try {
      const raw = storage.getItem(primaryKey);
      if (raw !== null) return { value: normalize(JSON.parse(raw)), source: 'primary', primaryError: null, backupError: null };
    } catch (error) { primaryError = error; }
    let backupError = null;
    try {
      const backup = storage.getItem(backupKey);
      if (backup !== null) {
        const value = normalize(JSON.parse(backup));
        try { storage.setItem(primaryKey, JSON.stringify(value)); } catch (error) { /* recovered value remains usable in memory */ }
        return { value, source: 'backup', primaryError, backupError: null };
      }
    } catch (error) { backupError = error; }
    return { value: null, source: 'empty', primaryError, backupError };
  }
  function restoreFrom(getStorage, primaryKey, backupKey, normalize) {
    try { return restore(getStorage(), primaryKey, backupKey, normalize); }
    catch (error) { return { value: null, source: 'empty', primaryError: error, backupError: null }; }
  }
  function readBackup(storage, backupKey, normalize) {
    try {
      const raw = storage.getItem(backupKey);
      if (raw === null) return { value: null, error: null };
      return { value: normalize(JSON.parse(raw)), error: null };
    } catch (error) {
      return { value: null, error };
    }
  }
  window.KeduStorage = Object.freeze({ persist, restore, restoreFrom, readBackup });
})();
