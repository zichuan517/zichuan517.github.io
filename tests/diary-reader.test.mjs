import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createDiaryFixture } from './helpers/diary-fixture.mjs';
import { createPreviewServer } from '../scripts/preview.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const password = 'public-test-only-password-2026';
let browser, rootDir, server, base;
before(async () => {
  browser = await chromium.launch({ channel: process.env.DIARY_BROWSER_CHANNEL || 'chrome', headless: true, timeout: 15000 });
  rootDir = await mkdtemp(path.join(tmpdir(), 'zichuan-reader-browser-'));
  await createDiaryFixture({ sourceRoot: projectRoot, destination: rootDir, entries: {
    '2026-11-29': '# Private November title\n\nprivate November body 72941',
    '2026-10-03': '# Private October title\n\nprivate October body 33821',
  } });
  server = createPreviewServer({ directory: path.join(rootDir, 'dist') });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  if (rootDir) {
    assert.equal(path.dirname(rootDir), path.resolve(tmpdir()));
    assert(path.basename(rootDir).startsWith('zichuan-reader-browser-'));
    await rm(rootDir, { recursive: true, force: true });
  }
});
async function pageFor(t) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  return page;
}
async function unlock(page, value = password) {
  await page.getByLabel('Diary password', { exact: true }).fill(value);
  await page.getByRole('button', { name: 'Unlock entry', exact: true }).click();
}

test('calendar exposes written dates without leaking titles into labels, HTML or public index', async t => {
  const page = await pageFor(t);
  await page.goto(base + '/diary/index.html?month=2026-11');
  assert.equal(await page.locator('a[data-date="2026-11-29"]').count(), 1);
  assert(!await page.content().then(text => text.includes('Private November')));
  assert(!await page.locator('a[data-date="2026-11-29"]').getAttribute('aria-label').then(text => text.includes('Private')));
  const index = await (await fetch(base + '/diary/entries.js')).text();
  assert(!index.includes('Private November') && !index.includes('private November body'));
  await page.locator('a[data-date="2026-11-29"]').click();
  assert.equal(await page.locator('#unlock-form').isVisible(), true);
  assert.equal(await page.locator('.entry-prose').innerText(), '');
  assert.equal((await fetch(base + '/diary/entries/2026-11-29.md')).status, 404);
});

test('wrong password reveals nothing; correct password decrypts without sending it or storing it', async t => {
  const page = await pageFor(t);
  const requests = [];
  page.on('request', request => requests.push({ url: request.url(), method: request.method(), body: request.postData() }));
  await page.goto(base + '/diary/index.html?month=2026-11&entry=2026-11-29');
  await unlock(page, 'wrong-public-test-password-2026');
  await page.waitForFunction(() => document.getElementById('unlock-message').textContent.startsWith('Unable to unlock') && !document.getElementById('unlock-button').disabled);
  assert.equal(await page.locator('.entry-prose').innerText(), '');
  await unlock(page);
  await page.locator('#entry-heading').filter({ hasText: 'Private November title' }).waitFor();
  assert.match(await page.locator('.entry-prose').innerText(), /private November body 72941/);
  assert.equal(await page.title(), 'Diary · Zichuan Wang');
  assert.equal(await page.getByLabel('Diary password', { exact: true }).inputValue(), '');
  assert.deepEqual(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie })), { local: 0, session: 0, cookie: '' });
  assert(requests.every(request => request.method === 'GET' && !request.body && !request.url.includes(password)));
  assert(requests.every(request => request.url.startsWith(base)));
});

test('same-tab navigation retains unlock; explicit lock and refresh remove the decrypted content', async t => {
  const page = await pageFor(t);
  await page.goto(base + '/diary/index.html?month=2026-11&entry=2026-11-29');
  await unlock(page);
  await page.locator('#entry-heading').filter({ hasText: 'Private November title' }).waitFor();
  await page.getByRole('link', { name: 'Back to diary' }).click();
  assert.equal(await page.locator('.entry-prose').innerText(), '');
  await page.getByRole('button', { name: 'Previous month' }).click();
  await page.locator('a[data-date="2026-10-03"]').click();
  await page.locator('#entry-heading').filter({ hasText: 'Private October title' }).waitFor();
  await page.getByRole('button', { name: 'Lock diary', exact: true }).click();
  assert.equal(await page.locator('#unlock-form').isVisible(), true);
  assert.equal(await page.locator('.entry-prose').innerText(), '');
  assert(!await page.content().then(text => text.includes('Private October title')));
  await unlock(page);
  await page.locator('#entry-heading').filter({ hasText: 'Private October title' }).waitFor();
  await page.reload();
  assert.equal(await page.locator('#unlock-form').isVisible(), true);
  assert.equal(await page.locator('.entry-prose').innerText(), '');
});

test('tampered ciphertext fails authentication and displays no partial diary content', async t => {
  const page = await pageFor(t);
  await page.route('**/diary/encrypted.json', async route => {
    const response = await route.fetch();
    const archive = await response.json();
    const item = archive.entries.find(entry => entry.date === '2026-11-29');
    const bytes = Buffer.from(item.ciphertext, 'base64');
    bytes[0] ^= 1;
    item.ciphertext = bytes.toString('base64');
    await route.fulfill({ response, json: archive });
  });
  await page.goto(base + '/diary/index.html?month=2026-11&entry=2026-11-29');
  await unlock(page);
  await page.waitForFunction(() => document.getElementById('unlock-message').textContent.startsWith('Unable to unlock') && !document.getElementById('unlock-button').disabled);
  assert.equal(await page.locator('.entry-prose').innerText(), '');
  assert(!await page.content().then(text => text.includes('Private November title')));
});

test('leaving the reader while unlock is pending prevents late plaintext and key retention', async t => {
  const page = await pageFor(t);
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  let seen;
  const requested = new Promise(resolve => { seen = resolve; });
  await page.route('**/diary/encrypted.json', async route => {
    seen();
    await wait;
    try { await route.continue(); } catch { /* Request may be aborted by navigation. */ }
  });
  await page.goto(base + '/diary/index.html?month=2026-11&entry=2026-11-29');
  await unlock(page);
  await requested;
  await page.getByRole('link', { name: 'Back to diary' }).click();
  release();
  assert.equal(await page.locator('#calendar-view').isVisible(), true);
  assert.equal(await page.locator('.entry-prose').innerText(), '');
  await page.locator('a[data-date="2026-11-29"]').click();
  assert.equal(await page.locator('#unlock-form').isVisible(), true);
});
