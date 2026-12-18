const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = { window: {} };
vm.runInNewContext(fs.readFileSync('security-utils.js', 'utf8'), context);
const security = context.window.KeduSecurity;
assert.equal(security.escapeHtml(`<&>"' hello`), '&lt;&amp;&gt;&quot;&#39; hello');
assert.equal(security.escapeHtml(null), '');
for (const id of ['eabc123', 'legacy_ID-9', 'a']) assert.equal(security.isSafeRecordId(id), true, id);
for (const id of ['', 'a b', 'x" onclick="alert(1)', '<svg>', 'x'.repeat(81), null, 12]) {
  assert.equal(security.isSafeRecordId(id), false, String(id));
}
console.log('Security utility tests passed.');
