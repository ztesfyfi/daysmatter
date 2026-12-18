/* Shared input/output safety helpers for untrusted imported and stored data. */
(() => {
  'use strict';
  const escapeHtml = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const isSafeRecordId = (value) =>
    typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
  window.KeduSecurity = Object.freeze({ escapeHtml, isSafeRecordId });
})();
