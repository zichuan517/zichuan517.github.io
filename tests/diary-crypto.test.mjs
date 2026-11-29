import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, pbkdf2Sync } from 'node:crypto';
import crypto from '../diary/crypto.js';

const password = 'public-test-only-password-2026';
const entry = { date: '2026-11-29', title: 'Private title', html: '<p>A private thought.</p>' };

test('encrypts title/body, rejects wrong keys and authenticates date and ciphertext', async () => {
  const config = crypto.createConfig();
  const key = await crypto.deriveKey(password, config);
  const payload = await crypto.encryptEntry(entry, key);
  assert.deepEqual(await crypto.decryptEntry(payload, key, entry.date), { title: entry.title, html: entry.html });
  assert(!JSON.stringify(payload).includes(entry.title));
  assert.deepEqual(Object.keys(payload).sort(), ['ciphertext', 'date', 'format', 'iv', 'version']);
  const wrong = await crypto.deriveKey('wrong-public-test-password-2026', config);
  await assert.rejects(crypto.decryptEntry(payload, wrong, entry.date));
  await assert.rejects(crypto.decryptEntry({ ...payload, date: '2026-11-28' }, key, '2026-11-28'));
  const bytes = Buffer.from(payload.ciphertext, 'base64');
  bytes[0] ^= 1;
  await assert.rejects(crypto.decryptEntry({ ...payload, ciphertext: bytes.toString('base64') }, key, entry.date));
  await assert.rejects(globalThis.crypto.subtle.exportKey('raw', key));
});

test('uses fresh IVs and interoperates with independent Node primitives', async () => {
  const config = crypto.createConfig();
  assert.equal(Buffer.from(config.kdf.salt, 'base64').length, 32);
  assert.equal(config.kdf.iterations, 600000);
  const key = await crypto.deriveKey(password, config);
  const a = await crypto.encryptEntry(entry, key);
  const b = await crypto.encryptEntry(entry, key);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.ciphertext, b.ciphertext);
  assert.equal(Buffer.from(a.iv, 'base64').length, 12);
  const rawKey = pbkdf2Sync(password, Buffer.from(config.kdf.salt, 'base64'), 600000, 32, 'sha256');
  const bytes = Buffer.from(a.ciphertext, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', rawKey, Buffer.from(a.iv, 'base64'));
  decipher.setAAD(Buffer.from('zichuan-diary:v1:2026-11-29'));
  decipher.setAuthTag(bytes.subarray(-16));
  const decoded = Buffer.concat([decipher.update(bytes.subarray(0, -16)), decipher.final()]).toString();
  assert.deepEqual(JSON.parse(decoded), { title: entry.title, html: entry.html });
});

test('rejects weak settings, unknown versions and malformed payloads', async () => {
  const config = crypto.createConfig();
  await assert.rejects(crypto.deriveKey('short', config));
  await assert.rejects(crypto.deriveKey(password, { ...config, kdf: { ...config.kdf, iterations: 1 } }));
  assert.throws(() => crypto.validateConfig({ ...config, version: 2 }));
  assert.throws(() => crypto.validateConfig({ ...config, password }));
  assert.throws(() => crypto.validatePayload({ date: entry.date, html: entry.html }));
});

test('accepts a 15-character password for encryption and decryption but rejects 14', async () => {
  const config = crypto.createConfig();
  const password15 = 'aB3!dE6@gH9#jK2';
  const key = await crypto.deriveKey(password15, config);
  const encrypted = await crypto.encryptEntry(entry, key);
  const unlockKey = await crypto.deriveKey(password15, config);
  assert.deepEqual(await crypto.decryptEntry(encrypted, unlockKey, entry.date), { title: entry.title, html: entry.html });
  await assert.rejects(crypto.deriveKey('aB3!dE6@gH9#jK', config), /15/);
});
