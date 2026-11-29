import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import crypto from '../diary/crypto.js';
import { buildDiary } from '../scripts/build-diary.mjs';

const PASSWORD = 'public-test-only-password-2026';
const NEW_PASSWORD = 'another-public-test-password-2026';
async function fixture(t) {
  const rootDir = await mkdtemp(path.join(tmpdir(), 'zichuan-diary-test-'));
  t.after(async () => {
    assert.equal(path.dirname(rootDir), path.resolve(tmpdir()));
    assert(path.basename(rootDir).startsWith('zichuan-diary-test-'));
    await rm(rootDir, { recursive: true, force: true });
  });
  await mkdir(path.join(rootDir, 'diary', 'entries'), { recursive: true });
  const read = name => readFile(path.join(rootDir, 'diary', name), 'utf8');
  return {
    rootDir, read,
    source: (name, text) => writeFile(path.join(rootDir, 'diary', 'entries', name), text),
    build: options => buildDiary({ rootDir, password: PASSWORD, ...options }),
    async decrypt(date, password = PASSWORD) {
      const archive = JSON.parse(await read('encrypted.json'));
      const config = archive.config;
      const payload = archive.entries.find(entry => entry.date === date);
      return crypto.decryptEntry(payload, await crypto.deriveKey(password, config), date);
    },
  };
}

test('an empty new diary needs no password and emits no sample/config', async t => {
  const f = await fixture(t);
  assert.deepEqual(await buildDiary({ rootDir: f.rootDir }), []);
  const context = {};
  vm.runInNewContext(await f.read('entries.js'), context);
  assert.equal(context.DIARY_ENTRIES.length, 0);
  assert.deepEqual(JSON.parse(await f.read('encrypted.json')).entries, []);
});

test('publishes dates without exposing occasional entries titles, bodies or raw HTML', async t => {
  const f = await fixture(t);
  await f.source('2026-01-03.md', '# Winter private title\n\nWinter private text.');
  await f.source('2026-11-29.md', '# 随想不能公开\n\n你好，隐秘世界。\n\n> A quote\n\n```js\nconst x = 1;\n```');
  const entries = await f.build();
  assert.deepEqual(entries.map(entry => entry.date), ['2026-01-03', '2026-11-29']);
  assert.equal(entries[1].url, 'index.html?month=2026-11&entry=2026-11-29');
  assert(entries.every(entry => !('title' in entry)));
  const index = await f.read('entries.js');
  assert(!index.includes('Winter private') && !index.includes('随想不能公开'));
  const encrypted = await f.read('encrypted.json');
  assert(!encrypted.includes('你好') && !encrypted.includes('<p>'));
  const plaintext = await f.decrypt('2026-11-29');
  assert.equal(plaintext.title, '随想不能公开');
  assert.match(plaintext.html, /你好，隐秘世界/);
  assert.match(plaintext.html, /<blockquote>/);
  assert.match(plaintext.html, /<pre><code/);
  assert(!plaintext.html.includes('<h1>'));
  await assert.rejects(f.read('posts/2026-11-29.html'), { code: 'ENOENT' });
});

test('fails closed without a strong password and preserves files on wrong passwords', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Secret');
  await assert.rejects(buildDiary({ rootDir: f.rootDir }), /password/i);
  await assert.rejects(f.build({ password: 'short' }), /20/);
  await f.build();
  const before = await f.read('encrypted.json');
  const config = await f.read('encrypted.json');
  await f.source('2026-11-29.md', '# Edited secret');
  await assert.rejects(f.build({ password: NEW_PASSWORD }), /password|unlock/i);
  assert.equal(await f.read('encrypted.json'), before);
  assert.equal(await f.read('encrypted.json'), config);
});

test('rejects invalid filenames and image references without modifying output', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Existing entry');
  await f.build();
  const before = await f.read('encrypted.json');
  for (const name of ['2025-02-29.md', 'notes.md', '2026-11-31.md']) {
    await f.source(name, '# Invalid');
    await assert.rejects(f.build(), error => error.message.includes(name));
    assert.equal(await f.read('encrypted.json'), before);
    await unlink(path.join(f.rootDir, 'diary', 'entries', name));
  }
  await f.source('2026-11-29.md', '# Photo\n\n![Private image](../../uploads/private.jpg)');
  await assert.rejects(f.build(), /image|attachment/i);
  assert.equal(await f.read('encrypted.json'), before);
});

test('sanitizes Markdown before encryption and falls back to the date for a title', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n[site](https://example.com)\n\n**Bold**');
  await f.build();
  const entry = await f.decrypt('2026-11-29');
  assert.equal(entry.title, 'November 29, 2026');
  assert(!entry.html.includes('<script>'));
  assert(!entry.html.includes('href="javascript:'));
  assert.match(entry.html, /&lt;script&gt;/);
  assert.match(entry.html, /<strong>Bold<\/strong>/);
});

test('preserves entries without local drafts and prunes only when explicitly requested', async t => {
  const f = await fixture(t);
  await f.source('2026-01-03.md', '# Keep if absent locally');
  await f.source('2026-11-29.md', '# Another entry');
  await f.build();
  const original = await f.read('encrypted.json');
  await unlink(path.join(f.rootDir, 'diary', 'entries', '2026-01-03.md'));
  let entries = await f.build();
  assert.equal(entries.length, 2);
  assert.equal(await f.read('encrypted.json'), original);
  entries = await f.build({ prune: true });
  assert.deepEqual(entries.map(entry => entry.date), ['2026-11-29']);
  assert(!JSON.parse(await f.read('encrypted.json')).entries.some(entry => entry.date === '2026-01-03'));
});

test('rotates passwords and salt even when local drafts are absent', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Keep this private\n\nSaved thought.');
  await f.build();
  const oldConfig = JSON.parse(await f.read('encrypted.json')).config;
  const oldPayload = JSON.parse(await f.read('encrypted.json')).entries[0];
  await unlink(path.join(f.rootDir, 'diary', 'entries', '2026-11-29.md'));
  await f.build({ newPassword: NEW_PASSWORD });
  const nextConfig = JSON.parse(await f.read('encrypted.json')).config;
  assert.notEqual(nextConfig.kdf.salt, oldConfig.kdf.salt);
  assert.equal((await f.decrypt('2026-11-29', NEW_PASSWORD)).title, 'Keep this private');
  await assert.rejects(f.decrypt('2026-11-29', PASSWORD));
  assert.equal((await crypto.decryptEntry(oldPayload, await crypto.deriveKey(PASSWORD, oldConfig), '2026-11-29')).title, 'Keep this private');
});

test('blocks legacy plaintext and unknown output files instead of publishing them', async t => {
  const f = await fixture(t);
  await mkdir(path.join(f.rootDir, 'diary', 'posts'));
  await writeFile(path.join(f.rootDir, 'diary', 'posts', '2026-11-29.HTML'), '<h1>Legacy private text</h1>');
  await assert.rejects(f.build(), /plaintext|legacy/i);
  assert.equal(await f.read('posts/2026-11-29.HTML'), '<h1>Legacy private text</h1>');
  await unlink(path.join(f.rootDir, 'diary', 'posts', '2026-11-29.HTML'));
  await f.source('2026-11-29.md', '# Existing');
  await f.build();
  const malformed = JSON.parse(await f.read('encrypted.json'));
  malformed.html = 'Do not publish me';
  await writeFile(path.join(f.rootDir, 'diary', 'encrypted.json'), JSON.stringify(malformed));
  await assert.rejects(f.build(), /unexpected|unknown/i);
});

test('unchanged entries retain ciphertext and edits get new encryption', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Original');
  await f.build();
  const before = await f.read('encrypted.json');
  await f.build();
  assert.equal(await f.read('encrypted.json'), before);
  await f.source('2026-11-29.md', '# Changed');
  await f.build();
  assert.notEqual(await f.read('encrypted.json'), before);
});

test('serializes concurrent builds so password rotation cannot be silently undone', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Original');
  await f.build();
  const results = await Promise.allSettled([f.build(), f.build({ newPassword: NEW_PASSWORD })]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  const failed = results.find(result => result.status === 'rejected');
  assert.match(failed.reason.message, /lock|in progress/i);
  const activePassword = results[0].status === 'fulfilled' ? PASSWORD : NEW_PASSWORD;
  assert.equal((await f.decrypt('2026-11-29', activePassword)).title, 'Original');
});

test('missing archive never silently reinitializes an existing public diary', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Original');
  await f.build();
  const index = await f.read('entries.js');
  await unlink(path.join(f.rootDir, 'diary/encrypted.json'));
  await unlink(path.join(f.rootDir, 'diary/entries/2026-11-29.md'));
  await assert.rejects(f.build(), /missing.*archive|archive.*missing/i);
  assert.equal(await f.read('entries.js'), index);
});

test('pruning the last entry clears unverified password settings', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Original');
  await f.build();
  await unlink(path.join(f.rootDir, 'diary/entries/2026-11-29.md'));
  await f.build({ prune: true });
  assert.equal(JSON.parse(await f.read('encrypted.json')).config, null);
  await assert.rejects(f.build({ newPassword: NEW_PASSWORD }), /empty/i);
});
