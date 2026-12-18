/* Local backup integrity and offline sync-code helpers. No network access. */
(() => {
  'use strict';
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
    return {
      format,
      schemaVersion,
      exportedAt: new Date().toISOString(),
      checksum: checksum(JSON.stringify(payload)),
      data: payload
    };
  };
  const unwrap = (value, expectedFormat) => {
    if (!value || typeof value !== 'object') throw new Error('备份内容不是有效对象');
    if (value.format !== 'daysmatter-backup' && value.format !== 'daysmatter-sync') return value;
    if (expectedFormat && value.format !== expectedFormat) throw new Error('文件类型不匹配');
    if (!Number.isInteger(value.schemaVersion) || value.schemaVersion < 1) throw new Error('备份版本号无效');
    if (value.schemaVersion > 2) throw new Error('备份来自更新版本，请先升级刻度 APP');
    if (!value.data || typeof value.data !== 'object') throw new Error('备份缺少数据主体');
    if (value.checksum && checksum(JSON.stringify(value.data)) !== value.checksum) {
      throw new Error('完整性校验失败，数据可能已损坏或被修改');
    }
    if (value.schemaVersion >= 2 && !value.checksum) throw new Error('备份缺少完整性校验值');
    return value.data;
  };
  const toBase64 = (text) => {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  };
  const fromBase64 = (value) => {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  };
  const transform = async (text, Constructor, mode) => {
    const stream = new Blob([text]).stream().pipeThrough(new Constructor('gzip'));
    return await new Response(stream).text();
  };
  const encodeSyncCode = async (data) => {
    const envelope = makeEnvelope('daysmatter-sync', data, 2);
    const text = JSON.stringify(envelope);
    if (typeof CompressionStream !== 'undefined') {
      try {
        const compressed = await transform(text, CompressionStream, 'compress');
        return 'KD2G:' + toBase64(compressed);
      } catch (e) { /* older WebView: fall back to plain Base64 */ }
    }
    return 'KD2:' + toBase64(text);
  };
  const decodeSyncCode = async (code) => {
    const value = String(code || '').trim();
    if (value.startsWith('KD2G:')) {
      if (typeof DecompressionStream === 'undefined') throw new Error('当前设备不支持解压此同步码，请在较新设备生成普通同步码或使用 JSON 备份');
      const bytesText = fromBase64(value.slice(5));
      const stream = new Blob([bytesText]).stream().pipeThrough(new DecompressionStream('gzip'));
      const text = await new Response(stream).text();
      return unwrap(JSON.parse(text), 'daysmatter-sync');
    }
    if (value.startsWith('KD2:')) return unwrap(JSON.parse(fromBase64(value.slice(4))), 'daysmatter-sync');
    throw new Error('同步码格式不正确，应以 KD2: 或 KD2G: 开头');
  };
  window.DataTransferKit = { checksum, makeEnvelope, unwrap, encodeSyncCode, decodeSyncCode };
})();
