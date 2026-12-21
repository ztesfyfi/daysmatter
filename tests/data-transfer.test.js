const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const context = {
  window: {},
  TextEncoder,
  TextDecoder,
  Uint8Array,
  ArrayBuffer,
  Blob,
  Response,
  CompressionStream: globalThis.CompressionStream,
  DecompressionStream: globalThis.DecompressionStream,
  btoa: (value) => Buffer.from(value, 'binary').toString('base64'),
  atob: (value) => Buffer.from(value, 'base64').toString('binary')
};
vm.runInNewContext(fs.readFileSync('data-transfer.js', 'utf8'), context);
const kit = context.window.DataTransferKit;
const state = { events: [{ id: 'one', title: '测试🌙' }], settings: { notificationsEnabled: true }, books: null };
const envelope = kit.makeEnvelope('daysmatter-backup', state, 2);
assert.deepEqual(JSON.parse(JSON.stringify(kit.unwrap(envelope))), state);
assert.throws(() => kit.makeEnvelope('daysmatter-backup', {
  events: [{ id: 'too-large', title: 'x'.repeat(2 * 1024 * 1024) }]
}, 2), /超过 2 MB/, 'export must reject payloads that import would reject');
const corrupted = JSON.parse(JSON.stringify(envelope));
corrupted.data.events[0].title = '被篡改';
assert.throws(() => kit.unwrap(corrupted), /完整性校验失败/);
assert.throws(() => kit.unwrap({ ...envelope, schemaVersion: 3 }), /更新版本/);
const oversizedData = { events: [{ id: 'large', title: 'x'.repeat(2 * 1024 * 1024) }] };
assert.throws(() => kit.unwrap({
  format: 'daysmatter-backup', schemaVersion: 2, data: oversizedData, checksum: '00000000'
}), /超过 2 MB/);
const oversizedSyncPayload = JSON.stringify({
  format: 'daysmatter-sync', schemaVersion: 2,
  data: { events: [{ id: 'large', title: 'x'.repeat(2 * 1024 * 1024) }] },
  checksum: '00000000'
});
const oversizedSyncCode = 'KD2:' + Buffer.from(oversizedSyncPayload, 'utf8').toString('base64');
const legacy = { format: 'daysmatter-backup', schemaVersion: 1, events: state.events, settings: state.settings, books: null };
assert.deepEqual(JSON.parse(JSON.stringify(kit.unwrap(legacy))), state);
(async () => {
  const code = await kit.encodeSyncCode(state);
  assert.ok(code.startsWith('KD2:') || code.startsWith('KD2G:'));
  const restored = await kit.decodeSyncCode(code);
  assert.deepEqual(JSON.parse(JSON.stringify(restored)), state);
  await assert.rejects(() => kit.decodeSyncCode('INVALID'), /同步码格式不正确/);
  await assert.rejects(() => kit.decodeSyncCode(oversizedSyncCode), /超过 2 MB/);
  if (typeof CompressionStream !== 'undefined') {
    // Build an oversized but checksummed payload directly: makeEnvelope now
    // correctly refuses to create payloads that the import path would reject.
    const bombData = { events: [{ id: 'bomb', title: 'z'.repeat(2 * 1024 * 1024 + 64) }] };
    const bombEnvelope = {
      format: 'daysmatter-sync', schemaVersion: 2,
      data: bombData, checksum: kit.checksum(JSON.stringify(bombData))
    };
    const bombText = JSON.stringify(bombEnvelope);
    const compressed = await new Response(new Blob([bombText]).stream()
      .pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    const bombCode = 'KD2G:' + Buffer.from(compressed).toString('base64');
    await assert.rejects(() => kit.decodeSyncCode(bombCode), /解压后的备份超过 2 MB/);
  }
  await assert.rejects(() => kit.decodeSyncCode('KD2:' + 'A'.repeat(4 * 1024 * 1024 + 1)), /同步码过大/);
  console.log('Backup integrity and offline sync-code tests passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
