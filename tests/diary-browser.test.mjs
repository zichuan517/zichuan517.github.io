import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { createDiaryFixture } from './helpers/diary-fixture.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let browser, server, rootDir, emptyRoot, base;

before(async () => {
  browser = await chromium.launch({ channel: process.env.DIARY_BROWSER_CHANNEL || 'chrome', headless: true, timeout: 15000 });
  rootDir = await mkdtemp(path.join(tmpdir(), 'zichuan-diary-browser-'));
  await createDiaryFixture({ sourceRoot: projectRoot, destination: rootDir, entries: {
    '2026-11-29': '# A quiet thought\n\n你好，世界。 A paragraph with **emphasis**.',
    '2026-01-03': '# Months apart\n\nNo daily writing requirement.',
    '2024-02-29': '# Leap day\n\nA rare date.',
  } });
  emptyRoot = path.join(rootDir, 'empty-fixture');
  await createDiaryFixture({ sourceRoot: projectRoot, destination: emptyRoot });
  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png' };
  server = createServer(async (request, response) => {
    try {
      let relative = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).replace(/^\/+/, '');
      if (!relative || relative.endsWith('/')) relative += 'index.html';
      const filename = path.resolve(rootDir, 'dist', relative);
      assert(filename.startsWith(rootDir + path.sep));
      const data = await readFile(filename);
      response.writeHead(200, { 'Content-Type': mime[path.extname(filename)] || 'application/octet-stream' });
      response.end(data);
    } catch {
      response.writeHead(404).end('Not found');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  if (rootDir) {
    assert.equal(path.dirname(rootDir), path.resolve(tmpdir()));
    assert(path.basename(rootDir).startsWith('zichuan-diary-browser-'));
    await rm(rootDir, { recursive: true, force: true });
  }
});

async function pageFor(t, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Shanghai', ...options });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(2500);
  await page.clock.setFixedTime(new Date('2026-11-29T12:00:00+08:00'));
  return page;
}

async function unlock(page) {
  await page.getByLabel('Diary password', { exact: true }).fill('public-test-only-password-2026');
  await page.getByRole('button', { name: 'Unlock entry', exact: true }).click();
  await page.locator('#entry-heading').filter({ hasText: 'A quiet thought' }).waitFor();
}

test('only the sun enters the diary at desktop and mobile avatar sizes', async t => {
  const page = await pageFor(t);
  for (const [width, avatarWidth] of [[1440, 176], [390, 112]]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(base + '/');
    const image = await page.locator('.profile-image').boundingBox();
    assert.equal(image.width, avatarWidth);
    await page.mouse.click(image.x + image.width * 0.25, image.y + image.height * 0.25);
    assert.equal(new URL(page.url()).pathname, '/');
    assert.equal(await page.locator('.navigation a').filter({ hasText: 'Diary' }).count(), 0);
    await page.mouse.click(image.x + image.width * 0.495, image.y + image.height * 0.493);
    await page.waitForURL('**/diary/index.html*');
    assert.equal(await page.title(), 'Diary · Zichuan Wang');
    await page.goto(base + '/');
    await page.getByRole('link', { name: 'Open diary', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/diary/index.html*');
  }
});

test('opens the local month, changes year boundaries, handles Back and returns to Today', async t => {
  const page = await pageFor(t);
  await page.goto(base + '/diary/index.html');
  assert.equal(await page.locator('#month-heading').innerText(), 'November 2026');
  await page.goto(base + '/diary/index.html?month=2026-12');
  await page.getByRole('button', { name: 'Next month' }).click();
  assert.equal(await page.locator('#month-heading').innerText(), 'January 2027');
  assert.equal(new URL(page.url()).searchParams.get('month'), '2027-01');
  await page.getByRole('button', { name: 'Previous month' }).click();
  await page.goBack();
  assert.equal(await page.locator('#month-heading').innerText(), 'January 2027');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  assert.equal(await page.locator('#month-heading').innerText(), 'November 2026');
  assert.equal(await page.locator('[aria-current="date"]').getAttribute('data-date'), '2026-11-29');
});

test('links only written dates and returns from an article to the same calendar month', async t => {
  const page = await pageFor(t);
  await page.goto(base + '/diary/index.html?month=2026-11');
  assert.equal(await page.locator('#calendar-days a').count(), 1);
  assert.equal(await page.locator('a[data-date="2026-11-28"]').count(), 0);
  await page.locator('a[data-date="2026-11-29"]').click();
  await page.waitForURL('**/*entry=2026-11-29');
  await unlock(page);
  assert.equal(await page.locator('#entry-heading').innerText(), 'A quiet thought');
  assert.match(await page.locator('.entry-prose').innerText(), /你好，世界/);
  await page.getByRole('link', { name: 'Back to diary' }).click();
  assert.equal(await page.locator('#month-heading').innerText(), 'November 2026');
  await page.goto(base + '/diary/index.html?month=2024-02');
  assert.equal(await page.locator('.calendar-day[data-date]').count(), 29);
  assert.equal(await page.locator('a[data-date="2024-02-29"]').count(), 1);
  await page.goto(base + '/diary/index.html?month=2026-02');
  assert.equal(await page.locator('#calendar-days a').count(), 0);
  assert.match(await page.locator('#month-note').innerText(), /No entries/);
});

test('falls back for invalid month URLs and disables navigation beyond valid years', async t => {
  const page = await pageFor(t);
  await page.goto(base + '/diary/index.html?month=2026-99');
  assert.equal(await page.locator('#month-heading').innerText(), 'November 2026');
  await page.goto(base + '/diary/index.html?month=0001-01');
  assert.equal(await page.getByRole('button', { name: 'Previous month' }).isDisabled(), true);
  await page.goto(base + '/diary/index.html?month=9999-12');
  assert.equal(await page.getByRole('button', { name: 'Next month' }).isDisabled(), true);
});

async function swipe(page, start, end) {
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x, y: start.y }] });
  for (let i = 1; i <= 5; i++) {
    // A real gesture takes time; an instantaneous injected drag can leave
    // Chromium's native gesture recognizer suppressing the following tap.
    await new Promise(resolve => setTimeout(resolve, 40));
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{
      x: start.x + (end.x - start.x) * i / 5, y: start.y + (end.y - start.y) * i / 5,
    }] });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await session.detach();
}

test('horizontal touch changes month while vertical touch remains scrolling', async t => {
  const page = await pageFor(t, { viewport: { width: 390, height: 640 }, isMobile: true, hasTouch: true });
  await page.goto(base + '/diary/index.html?month=2026-11');
  const surface = await page.locator('.calendar-surface').boundingBox();
  const y = Math.min(surface.y + 110, 540);
  await swipe(page, { x: 300, y }, { x: 100, y });
  assert.equal(await page.locator('#month-heading').innerText(), 'December 2026');
  await swipe(page, { x: 180, y: y + 40 }, { x: 180, y: y - 80 });
  assert.equal(await page.locator('#month-heading').innerText(), 'December 2026');
  assert((await page.evaluate(() => window.scrollY)) > 0);
});

test('a swipe starting on a written date does not open it, but a touch tap does', async t => {
  const page = await pageFor(t, { viewport: { width: 390, height: 900 }, isMobile: true, hasTouch: true });
  await page.goto(base + '/diary/index.html?month=2026-11');
  await page.locator('a[data-date="2026-11-29"]').tap();
  await page.waitForURL('**/*entry=2026-11-29');
  await page.goto(base + '/diary/index.html?month=2026-11');
  const entry = await page.locator('a[data-date="2026-11-29"]').boundingBox();
  const start = { x: entry.x + entry.width / 2, y: entry.y + entry.height / 2 };
  await swipe(page, start, { x: start.x - 150, y: start.y });
  assert.equal(new URL(page.url()).pathname, '/diary/index.html');
  assert.equal(await page.locator('#month-heading').innerText(), 'December 2026');
  await page.getByRole('button', { name: 'Previous month' }).tap();
  await page.locator('a[data-date="2026-11-29"]').tap();
  await page.waitForURL('**/*entry=2026-11-29');
  await unlock(page);
  assert.equal(await page.locator('#entry-heading').innerText(), 'A quiet thought');
});

test('an empty archive also works when opened directly as a local HTML file', async t => {
  const page = await pageFor(t);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(path.join(emptyRoot, 'dist/diary/index.html')).href);
  assert.equal(await page.locator('#month-heading').innerText(), 'November 2026');
  assert.equal(await page.locator('#calendar-days a').count(), 0);
  assert.equal(await page.locator('#empty-state').isVisible(), true);
  await page.getByRole('button', { name: 'Previous month' }).click();
  assert.equal(await page.locator('#month-heading').innerText(), 'October 2026');
  assert.deepEqual(errors, []);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(pathToFileURL(path.join(emptyRoot, 'dist/diary/index.html')).href);
  await mkdir(path.join(projectRoot, 'docs/diary-work'), { recursive: true });
  await page.screenshot({ path: path.join(projectRoot, 'docs/diary-work/diary-empty-desktop.png'), fullPage: true });
});

test('keeps narrow pages readable and saves desktop and phone previews', async t => {
  const page = await pageFor(t);
  const screenshots = path.join(projectRoot, 'docs/diary-work');
  await mkdir(screenshots, { recursive: true });
  for (const [name, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844], ['narrow', 320, 780]]) {
    await page.setViewportSize({ width, height });
    await page.goto(base + '/diary/index.html?month=2026-11');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await page.locator('#calendar-days a').count(), 1);
    await page.screenshot({ path: path.join(screenshots, `diary-${name}.png`), fullPage: true });
  }
  await page.goto(base + '/diary/index.html?month=2026-11&entry=2026-11-29');
  await unlock(page);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.screenshot({ path: path.join(screenshots, 'diary-article-mobile.png'), fullPage: true });
});

test('all existing course links still point to local files', async () => {
  const html = await readFile(path.join(projectRoot, 'index.html'), 'utf8');
  const links = [...html.matchAll(/href="(uploads\/[^"#?]+)"/g)].map(match => match[1]);
  assert(links.length > 0);
  for (const link of links) assert((await stat(path.join(projectRoot, link))).isFile(), link);
});
