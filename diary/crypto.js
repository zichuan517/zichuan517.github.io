(function (root) {
  'use strict';
  const calendar = typeof module !== 'undefined' && module.exports ? require('./calendar-model.js') : root.DiaryCalendar;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const format = 'zichuan-diary';
  const maxBytes = 4 * 1024 * 1024;
  const minimumPasswordLength = 15;

  function exactKeys(value, keys) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).sort().join(',') !== keys.slice().sort().join(',')) {
      throw new Error('Unexpected encrypted data fields.');
    }
  }
  function base64(bytes) {
    let result = '';
    for (let i = 0; i < bytes.length; i += 8192) result += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(result);
  }
  function fromBase64(value, length) {
    if (typeof value !== 'string' || value.length > maxBytes * 2 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
      throw new Error('Invalid encrypted data encoding.');
    }
    const bytes = Uint8Array.from(atob(value), char => char.charCodeAt(0));
    if (base64(bytes) !== value || (length && bytes.length !== length)) throw new Error('Invalid encrypted data length.');
    return bytes;
  }
  function validateConfig(config) {
    exactKeys(config, ['format', 'version', 'kdf']);
    exactKeys(config.kdf, ['name', 'hash', 'iterations', 'salt']);
    if (config.format !== format || config.version !== 1 || config.kdf.name !== 'PBKDF2' ||
      config.kdf.hash !== 'SHA-256' || config.kdf.iterations !== 600000) throw new Error('Unsupported encryption configuration.');
    fromBase64(config.kdf.salt, 32);
  }
  function validatePayload(payload) {
    exactKeys(payload, ['format', 'version', 'date', 'iv', 'ciphertext']);
    if (payload.format !== format || payload.version !== 1 || !calendar.isValidDate(payload.date)) throw new Error('Invalid encrypted diary entry.');
    fromBase64(payload.iv, 12);
    const data = fromBase64(payload.ciphertext);
    if (data.length < 17 || data.length > maxBytes) throw new Error('Invalid encrypted diary size.');
  }
  function validateArchive(archive) {
    exactKeys(archive, ['format', 'version', 'config', 'entries']);
    if (archive.format !== 'zichuan-diary-archive' || archive.version !== 1 || !Array.isArray(archive.entries)) throw new Error('Unsupported diary archive.');
    if (archive.config !== null) validateConfig(archive.config);
    if (archive.entries.length && !archive.config) throw new Error('Missing encryption configuration.');
    const dates = new Set();
    for (const entry of archive.entries) {
      validatePayload(entry);
      if (dates.has(entry.date)) throw new Error('Duplicate encrypted date.');
      dates.add(entry.date);
    }
  }
  function createConfig() {
    return { format, version: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: base64(root.crypto.getRandomValues(new Uint8Array(32))) } };
  }
  async function deriveKey(password, config) {
    validateConfig(config);
    if (typeof password !== 'string' || [...password].length < minimumPasswordLength || encoder.encode(password).length > 1024) {
      throw new Error(`Use a diary password with at least ${minimumPasswordLength} characters (at most 1024 UTF-8 bytes).`);
    }
    const material = await root.crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
    return root.crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(config.kdf.salt, 32), iterations: config.kdf.iterations },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  function validatePlaintext(value) {
    exactKeys(value, ['title', 'html']);
    if (typeof value.title !== 'string' || !value.title || value.title.length > 10000 || typeof value.html !== 'string') throw new Error('Invalid decrypted diary entry.');
  }
  function parameters(date, iv) {
    return { name: 'AES-GCM', iv, tagLength: 128, additionalData: encoder.encode('zichuan-diary:v1:' + date) };
  }
  async function encryptEntry(entry, key) {
    if (!calendar.isValidDate(entry.date)) throw new Error('Invalid diary date.');
    const content = { title: entry.title, html: entry.html };
    validatePlaintext(content);
    const plaintext = encoder.encode(JSON.stringify(content));
    if (plaintext.length > maxBytes - 16) throw new Error('Diary entry is too large.');
    const iv = root.crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await root.crypto.subtle.encrypt(parameters(entry.date, iv), key, plaintext);
    return { format, version: 1, date: entry.date, iv: base64(iv), ciphertext: base64(new Uint8Array(encrypted)) };
  }
  async function decryptEntry(payload, key, expectedDate) {
    validatePayload(payload);
    if (payload.date !== expectedDate) throw new Error('Encrypted date mismatch.');
    const plaintext = await root.crypto.subtle.decrypt(parameters(expectedDate, fromBase64(payload.iv, 12)), key, fromBase64(payload.ciphertext));
    const result = JSON.parse(decoder.decode(plaintext));
    validatePlaintext(result);
    return result;
  }
  const api = Object.freeze({ minimumPasswordLength, createConfig, deriveKey, encryptEntry, decryptEntry, validateConfig, validatePayload, validateArchive });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DiaryCrypto = api;
})(globalThis);
