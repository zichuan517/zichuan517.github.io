import { mkdir, readFile, readdir, writeFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import MarkdownIt from 'markdown-it';
import sanitizeHtml from 'sanitize-html';
import calendar from '../diary/calendar-model.js';
import crypto from '../diary/crypto.js';
import { checkPrivateSources, checkLegacyPosts, readArchive, publicEntries, publicIndex } from './diary-files.mjs';
import { withDiaryLock } from './diary-lock.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const markdown = new MarkdownIt({ html: false, breaks: false, linkify: false });

function renderEntry(source, date) {
  const tokens = markdown.parse(source.replace(/^\uFEFF/, ''), {});
  function checkImages(tokens) {
    for (const token of tokens) {
      if (token.type === 'image') throw new Error('Private image attachments are not supported yet. Remove image references before publishing.');
      if (token.children) checkImages(token.children);
    }
  }
  checkImages(tokens);
  const heading = tokens.findIndex(token => token.type === 'heading_open' && token.tag === 'h1');
  let title = calendar.formatDate(date);
  if (heading !== -1) {
    title = tokens[heading + 1].children.map(token => token.content || '').join('').trim() || title;
    tokens.splice(heading, 3);
  }
  const html = sanitizeHtml(markdown.renderer.render(tokens, markdown.options, {}), {
    allowedTags: sanitizeHtml.defaults.allowedTags,
    allowedAttributes: { ...sanitizeHtml.defaults.allowedAttributes, code: ['class'] },
    allowedSchemes: ['http', 'https', 'mailto'], allowProtocolRelative: false,
  });
  return { title, html };
}

async function atomicWrite(file, text) {
  const temporary = file + '.' + globalThis.crypto.randomUUID() + '.tmp';
  try { await writeFile(temporary, text, { encoding: 'utf8', flag: 'wx' }); await rename(temporary, file); }
  finally { await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
}

export async function buildDiary({ rootDir = projectRoot, password, newPassword, prune = false } = {}) {
  return withDiaryLock(rootDir, () => buildUnlocked({ rootDir, password, newPassword, prune }));
}

async function buildUnlocked({ rootDir, password, newPassword, prune }) {
  await checkPrivateSources(rootDir);
  await checkLegacyPosts(rootDir);
  const previous = await readArchive(rootDir);
  if (newPassword !== undefined && !previous.entries.length) throw new Error('An empty diary has no established password. Build its first entry normally and confirm a new password.');
  const sourceDir = path.join(rootDir, 'diary', 'entries');
  await mkdir(sourceDir, { recursive: true });
  const files = (await readdir(sourceDir, { withFileTypes: true })).filter(item => item.name !== '.gitkeep');
  const drafts = new Map();
  for (const item of files.sort((a, b) => a.name.localeCompare(b.name))) {
    const date = item.name.replace(/\.md$/, '');
    if (!item.isFile() || item.name !== date + '.md' || !calendar.isValidDate(date)) {
      throw new Error(`Invalid diary filename: ${item.name}. Use YYYY-MM-DD.md with a real calendar date.`);
    }
    const source = await readFile(path.join(sourceDir, item.name), 'utf8');
    if (!source.trim()) throw new Error(`Empty diary entry: ${item.name}. Add text or remove the draft.`);
    drafts.set(date, renderEntry(source, date));
  }

  let config = previous.config;
  const originals = new Map();
  let key;
  if (drafts.size || previous.entries.length || newPassword !== undefined) {
    if (!password) throw new Error('A diary password is required. Run npm run diary:build in an interactive terminal.');
    config ||= crypto.createConfig();
    key = await crypto.deriveKey(password, config);
    try {
      for (const entry of previous.entries) originals.set(entry.date, await crypto.decryptEntry(entry, key, entry.date));
    } catch { throw new Error('Unable to unlock the existing diary. Check the current password and archive before rebuilding.'); }
    if (newPassword !== undefined) { config = crypto.createConfig(); key = await crypto.deriveKey(newPassword, config); }
  }
  const prepared = new Map();
  for (const entry of previous.entries) {
    if (!prune || drafts.has(entry.date)) prepared.set(entry.date, entry);
  }
  const content = new Map([...originals, ...drafts]);
  for (const [date, plaintext] of content) {
    if (prune && !drafts.has(date)) continue;
    const old = originals.get(date);
    if (newPassword === undefined && old && old.title === plaintext.title && old.html === plaintext.html) continue;
    prepared.set(date, await crypto.encryptEntry({ date, ...plaintext }, key));
  }
  const archive = { format: 'zichuan-diary-archive', version: 1, config: prepared.size ? config : null, entries: [...prepared.values()].sort((a, b) => a.date.localeCompare(b.date)) };
  crypto.validateArchive(archive);
  const entries = publicEntries(archive);
  const diaryDir = path.join(rootDir, 'diary');
  // Config and every ciphertext are one atomic unit, including password changes.
  await atomicWrite(path.join(diaryDir, 'encrypted.json'), JSON.stringify(archive, null, 2) + '\n');
  await atomicWrite(path.join(diaryDir, 'entries.js'), publicIndex(archive));
  return entries;
}

async function promptPassword(label) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Open an interactive terminal to enter the diary password. Password arguments are not supported.');
  const { emitKeypressEvents } = await import('node:readline');
  emitKeypressEvents(process.stdin);
  const wasRaw = process.stdin.isRaw;
  process.stdout.write(label);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    function finish(error) {
      process.stdin.removeListener('keypress', onKey);
      process.stdin.setRawMode(Boolean(wasRaw));
      process.stdin.pause();
      process.stdout.write('\n');
      error ? reject(error) : resolve(value);
      value = '';
    }
    function onKey(text, key = {}) {
      if (key.ctrl && key.name === 'c') return finish(new Error('Password entry cancelled.'));
      if (key.name === 'return' || key.name === 'enter') return finish();
      if (key.name === 'backspace') { value = [...value].slice(0, -1).join(''); return; }
      if (key.ctrl && key.name === 'u') { value = ''; return; }
      if (!key.ctrl && !key.meta && text && !/[\x00-\x1f\x7f]/.test(text)) value += text;
    }
    process.stdin.on('keypress', onKey);
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    if (args.some(arg => !['--rekey', '--prune'].includes(arg))) throw new Error('Only --rekey and --prune are supported. Never pass a password on the command line.');
    const archive = await readArchive(projectRoot);
    if (args.includes('--rekey') && !archive.entries.length) throw new Error('An empty diary has no established password. Create its first entry with npm run diary:build.');
    const drafts = await readdir(path.join(projectRoot, 'diary', 'entries'));
    let password, newPassword;
    if (archive.entries.length || drafts.some(name => name !== '.gitkeep') || args.includes('--rekey')) {
      password = await promptPassword(archive.config ? 'Current diary password: ' : `New diary password (${crypto.minimumPasswordLength}+ characters): `);
      if (!archive.config && !args.includes('--rekey') && password !== await promptPassword('Confirm password: ')) throw new Error('Passwords do not match.');
      if (args.includes('--rekey')) {
        newPassword = await promptPassword(`New diary password (${crypto.minimumPasswordLength}+ characters): `);
        if (newPassword !== await promptPassword('Confirm new password: ')) throw new Error('Passwords do not match.');
      }
    }
    const entries = await buildDiary({ password, newPassword, prune: args.includes('--prune') });
    password = newPassword = undefined;
    console.log(`Encrypted diary built: ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}.`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
