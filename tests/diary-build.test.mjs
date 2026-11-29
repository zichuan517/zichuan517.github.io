import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { buildDiary } from '../scripts/build-diary.mjs';

async function fixture(t) {
  const rootDir = await mkdtemp(path.join(tmpdir(), 'zichuan-diary-test-'));
  t.after(async () => {
    assert.equal(path.dirname(rootDir), path.resolve(tmpdir()));
    assert(path.basename(rootDir).startsWith('zichuan-diary-test-'));
    await rm(rootDir, { recursive: true, force: true });
  });
  await mkdir(path.join(rootDir, 'diary', 'entries'), { recursive: true });
  return {
    rootDir,
    source: (name, text) => writeFile(path.join(rootDir, 'diary', 'entries', name), text),
    read: name => readFile(path.join(rootDir, 'diary', name), 'utf8'),
  };
}

test('starts with a genuinely empty diary and executable empty calendar index', async t => {
  const f = await fixture(t);
  await f.source('.gitkeep', '');
  assert.deepEqual(await buildDiary({ rootDir: f.rootDir }), []);
  const context = {};
  vm.runInNewContext(await f.read('entries.js'), context);
  assert.equal(context.DIARY_ENTRIES.length, 0);
});

test('publishes occasional entries months apart with direct article and return links', async t => {
  const f = await fixture(t);
  await f.source('2026-01-03.md', '# A winter thought\n\nFirst entry.');
  await f.source('2026-11-29.md', '# 随想\n\n你好，世界。\n\n- One\n- Two\n\n> A quote\n\n```js\nconst x = 1;\n```');
  const entries = await buildDiary({ rootDir: f.rootDir });
  assert.deepEqual(entries.map(entry => entry.date), ['2026-01-03', '2026-11-29']);
  assert.equal(entries[1].url, 'posts/2026-11-29.html');
  const article = await f.read('posts/2026-11-29.html');
  assert.match(article, /<h1[^>]*>随想<\/h1>/);
  assert.match(article, /你好，世界。/);
  assert.match(article, /<blockquote>/);
  assert.match(article, /<pre><code/);
  assert.match(article, /href="\.\.\/index\.html\?month=2026-11"/);
  assert.match(article, /datetime="2026-11-29"/);
  assert.equal((article.match(/<h1/g) || []).length, 1);
});

test('uses the date as a title fallback and escapes title metadata and executable index strings', async t => {
  const f = await fixture(t);
  await f.source('2026-11-28.md', 'Just a paragraph.');
  await f.source('2026-11-29.md', '# </script><img src=x onerror=alert(1)> & "hello"\n\nA **bold** thought.');
  const entries = await buildDiary({ rootDir: f.rootDir });
  assert.equal(entries[0].title, 'November 28, 2026');
  const context = {};
  const script = await f.read('entries.js');
  assert(!script.includes('</script>'));
  vm.runInNewContext(script, context);
  assert.equal(context.DIARY_ENTRIES[1].title, entries[1].title);
  const article = await f.read('posts/2026-11-29.html');
  assert(!article.includes('<img src=x'));
  assert.match(article, /<strong>bold<\/strong>/);
});

test('keeps raw HTML inert and prevents executable Markdown links', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Safe text\n\n<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n[website](https://example.com)\n\n`<img onerror=alert(1)>`');
  await buildDiary({ rootDir: f.rootDir });
  const article = await f.read('posts/2026-11-29.html');
  assert(!article.includes('<script>'));
  assert(!article.includes('href="javascript:'));
  assert.match(article, /href="https:\/\/example.com"/);
  assert.match(article, /&lt;script&gt;/);
});

test('rejects invalid filenames before touching published pages', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Existing entry');
  await buildDiary({ rootDir: f.rootDir });
  const beforeIndex = await f.read('entries.js');
  const beforePost = await f.read('posts/2026-11-29.html');
  for (const filename of ['2025-02-29.md', 'notes.md', '2026-11-31.md']) {
    await f.source(filename, '# Invalid');
    await assert.rejects(buildDiary({ rootDir: f.rootDir }), error => error.message.includes(filename));
    assert.equal(await f.read('entries.js'), beforeIndex);
    assert.equal(await f.read('posts/2026-11-29.html'), beforePost);
    await unlink(path.join(f.rootDir, 'diary', 'entries', filename));
  }
});

test('rebuilds edited entries deterministically and prunes only obsolete generated articles', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Old title\n\nOld text.');
  await f.source('2026-01-03.md', '# Removed later');
  await buildDiary({ rootDir: f.rootDir });
  const firstIndex = await f.read('entries.js');
  await buildDiary({ rootDir: f.rootDir });
  assert.equal(await f.read('entries.js'), firstIndex);
  await writeFile(path.join(f.rootDir, 'diary', 'posts', 'notes.html'), 'Keep this handmade file.');
  await writeFile(path.join(f.rootDir, 'diary', 'posts', '2026-02-01.html'), 'An unrelated handmade dated page.');
  await unlink(path.join(f.rootDir, 'diary', 'entries', '2026-01-03.md'));
  await f.source('2026-11-29.md', '# New title\n\nNew text.');
  await buildDiary({ rootDir: f.rootDir });
  const posts = await readdir(path.join(f.rootDir, 'diary', 'posts'));
  assert(!posts.includes('2026-01-03.html'));
  assert(posts.includes('notes.html'));
  assert(posts.includes('2026-02-01.html'));
  assert.match(await f.read('posts/2026-11-29.html'), /New text/);
  assert.equal(await f.read('entries/2026-11-29.md'), '# New title\n\nNew text.');
});

test('recognizes its generated pages after a Windows checkout changes line endings', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Original');
  await buildDiary({ rootDir: f.rootDir });
  const file = path.join(f.rootDir, 'diary', 'posts', '2026-11-29.html');
  await writeFile(file, (await f.read('posts/2026-11-29.html')).replace(/\n/g, '\r\n'));
  await f.source('2026-11-29.md', '# Updated');
  await buildDiary({ rootDir: f.rootDir });
  assert.match(await f.read('posts/2026-11-29.html'), /<h1>Updated<\/h1>/);
});

test('refuses differently cased handmade destination files before publishing anything', async t => {
  const f = await fixture(t);
  await f.source('2026-11-29.md', '# Existing entry');
  await buildDiary({ rootDir: f.rootDir });
  const beforeIndex = await f.read('entries.js');
  const handmade = path.join(f.rootDir, 'diary', 'posts', '2026-11-28.HTML');
  await writeFile(handmade, 'Handmade page: never overwrite.');
  await f.source('2026-11-28.md', '# New entry');
  await assert.rejects(buildDiary({ rootDir: f.rootDir }), /Refusing to overwrite/);
  assert.equal(await readFile(handmade, 'utf8'), 'Handmade page: never overwrite.');
  assert.equal(await f.read('entries.js'), beforeIndex);
});

test('browser fixtures exclude preexisting diary content from their asset source', async t => {
  const f = await fixture(t);
  await f.source('2001-01-01.md', '# An existing source entry');
  await buildDiary({ rootDir: f.rootDir });
  for (const name of ['index.html', 'styles.css', 'me.jpg', 'favicon.png', 'diary/index.html', 'diary/diary.css', 'diary/calendar.js', 'diary/calendar-model.js']) {
    await writeFile(path.join(f.rootDir, name), 'Static asset fixture.');
  }
  const { createDiaryFixture } = await import('./helpers/diary-fixture.mjs');
  const emptyRoot = path.join(f.rootDir, 'empty-fixture');
  await createDiaryFixture({ sourceRoot: f.rootDir, destination: emptyRoot });
  assert.deepEqual(await readdir(path.join(emptyRoot, 'diary', 'entries')), []);
  assert.deepEqual(await readdir(path.join(emptyRoot, 'diary', 'posts')), []);
  const context = {};
  vm.runInNewContext(await readFile(path.join(emptyRoot, 'diary', 'entries.js'), 'utf8'), context);
  assert.equal(context.DIARY_ENTRIES.length, 0);
  assert.equal(await f.read('entries/2001-01-01.md'), '# An existing source entry');
});
