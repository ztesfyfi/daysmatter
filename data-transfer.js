/* Local backup integrity and offline sync-code helpers. No network access. */
(() => {
  'use strict';
  const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;
  const MAX_SYNC_CODE_CHARS = 4 * 1024 * 1024;
  const byteLength = (text) => new TextEncoder().encode(text).byteLength;
  const assertPayloadSize = (text) => {
    if (byteLength(text) > MAX_PAYLOAD_BYTES) throw new Error('备份数据超过 2 MB 限制');
  };
  const checksum = (text) => {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  };
  const makeEnvelope = (format, data, schemaVersion) => {
    const payload = JSON.parse(JSON.stringify(data));
    const serialized = JSON.stringify(payload);
    // Exports and sync codes must obey the same limit enforced by import.
    // Otherwise the app could create a backup that it cannot later restore.
    assertPayloadSize(serialized);
    return {
      format,
      schemaVersion,
      exportedAt: new Date().toISOString(),
      checksum: checksum(serialized),
      data: payload
    };
  };
  const unwrap = (value, expectedFormat) => {
    if (!value || typeof value !== 'object') throw new Error('备份内容不是有效对象');
    if (value.format !== 'daysmatter-backup' && value.format !== 'daysmatter-sync') return value;
    if (expectedFormat && value.format !== expectedFormat) throw new Error('文件类型不匹配');
    if (!Number.isInteger(value.schemaVersion) || value.schemaVersion < 1) throw new Error('备份版本号无效');
    if (value.schemaVersion > 2) throw new Error('备份来自更新版本，请先升级刻度 APP');
    // 兼容早期 v1 导出：数据字段曾直接铺在 envelope 根节点。
    if (!value.data && value.schemaVersion === 1 && Array.isArray(value.events)) {
      return { events: value.events, settings: value.settings, books: value.books };
    }
    if (!value.data || typeof value.data !== 'object') throw new Error('备份缺少数据主体');
    const serializedData = JSON.stringify(value.data);
    assertPayloadSize(serializedData);
    if (value.checksum && checksum(serializedData) !== value.checksum) {
      throw new Error('完整性校验失败，数据可能已损坏或被修改');
    }
    if (value.schemaVersion >= 2 && !value.checksum) throw new Error('备份缺少完整性校验值');
    return value.data;
  };
  const bytesToBase64 = (bytes) => {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  };
  const textToBase64 = (text) => bytesToBase64(new TextEncoder().encode(text));
  const base64ToBytes = (value) => {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };
  const base64ToText = (value) => new TextDecoder().decode(base64ToBytes(value));
  const transformBytes = async (input, Constructor) => {
    const stream = new Blob([input]).stream().pipeThrough(new Constructor('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };
  // Enforce the decompressed limit while reading, not after allocating the full
  // output buffer. This prevents a tiny gzip sync code from exhausting WebView RAM.
  const readBounded = async (stream, maxBytes) => {
    const reader = stream.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error('解压后的备份超过 2 MB 限制');
        }
        chunks.push(part.value);
      }
    } finally {
      reader.releaseLock();
    }
    const output = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return output;
  };
  const encodeSyncCode = async (data) => {
    const envelope = makeEnvelope('daysmatter-sync', data, 2);
    const text = JSON.stringify(envelope);
    if (typeof CompressionStream !== 'undefined') {
      try {
        const compressed = await transformBytes(text, CompressionStream);
        return 'KD2G:' + bytesToBase64(compressed);
      } catch (e) { /* older WebView: fall back to plain Base64 */ }
    }
    return 'KD2:' + textToBase64(text);
  };
  const decodeSyncCode = async (code) => {
    const value = String(code || '').trim();
    if (value.length > MAX_SYNC_CODE_CHARS) throw new Error('同步码过大，请改用 JSON 文件备份');
    if (value.startsWith('KD2G:')) {
      if (typeof DecompressionStream === 'undefined') throw new Error('当前设备不支持解压此同步码，请在较新设备生成普通同步码或使用 JSON 备份');
      const compressedBytes = base64ToBytes(value.slice(5));
      const stream = new Blob([compressedBytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const buffer = await readBounded(stream, MAX_PAYLOAD_BYTES);
      const text = new TextDecoder().decode(buffer);
      return unwrap(JSON.parse(text), 'daysmatter-sync');
    }
    if (value.startsWith('KD2:')) {
      const text = base64ToText(value.slice(4));
      assertPayloadSize(text);
      return unwrap(JSON.parse(text), 'daysmatter-sync');
    }
    throw new Error('同步码格式不正确，应以 KD2: 或 KD2G: 开头');
  };
  window.DataTransferKit = { checksum, makeEnvelope, unwrap, encodeSyncCode, decodeSyncCode };
})();
