import { mkdir, readFile, readdir, lstat, writeFile, copyFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkPrivateSources, checkLegacyPosts, readArchive, publicIndex, optionalRead } from './diary-files.mjs';
import { withDiaryLock } from './diary-lock.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const marker = '.managed-public-site';
const markerText = 'zichuan-homepage-public-v1\n';
export const PUBLIC_FILES = [
  'index.html', 'styles.css', 'me.jpg', 'favicon.png', '.nojekyll',
  'diary/index.html', 'diary/diary.css', 'diary/calendar.js', 'diary/calendar-model.js',
  'diary/crypto.js', 'diary/reader.js', 'diary/entries.js', 'diary/encrypted.json',
  'diary/vendor/purify.min.js', 'diary/vendor/DOMPurify-LICENSE',
];

export async function checkPublicSite({ rootDir = projectRoot } = {}) {
  return withDiaryLock(rootDir, () => checkUnlocked(rootDir));
}

async function checkUnlocked(rootDir) {
  await checkPrivateSources(rootDir);
  await checkLegacyPosts(rootDir);
  async function checkPath(relative, directory = false) {
    const parts = relative.split(/[\\/]/);
    let current = path.resolve(rootDir);
    for (let i = 0; i < parts.length; i++) {
      current = path.join(current, parts[i]);
      const info = await lstat(current);
      if (info.isSymbolicLink()) throw new Error('Public assets and their parent directories must not contain symlinks.');
      if (i < parts.length - 1 || directory) {
        if (!info.isDirectory()) throw new Error('Expected a public asset directory.');
      } else if (!info.isFile()) throw new Error('Each named public asset must be a regular file.');
    }
  }
  async function checkUploads(relative) {
    const info = await lstat(path.join(rootDir, relative));
    if (info.isSymbolicLink()) throw new Error('Public uploads must not contain symlinks.');
    if (info.isDirectory()) {
      for (const name of await readdir(path.join(rootDir, relative))) await checkUploads(path.join(relative, name));
    } else if (!info.isFile()) throw new Error('Public uploads must be regular files.');
  }
  for (const file of PUBLIC_FILES) await checkPath(file);
  await checkPath('uploads', true);
  await checkUploads('uploads');
  const archive = await readArchive(rootDir);
  const script = await readFile(path.join(rootDir, 'diary/entries.js'), 'utf8');
  if (script.replace(/\r\n/g, '\n') !== publicIndex(archive)) {
    throw new Error('Public diary index contains inconsistent metadata. Run npm run diary:build before publishing.');
  }
  return archive;
}

export async function stageSite({ rootDir = projectRoot } = {}) {
  return withDiaryLock(rootDir, () => stageUnlocked(rootDir));
}

async function stageUnlocked(rootDir) {
  const archive = await checkUnlocked(rootDir);
  const base = path.resolve(rootDir);
  const output = path.resolve(base, 'dist');
  if (path.dirname(output) !== base || path.basename(output) !== 'dist') throw new Error('Unsafe deployment output path.');
  let info;
  try { info = await lstat(output); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (info) {
    if (!info.isDirectory() || info.isSymbolicLink() || await optionalRead(path.join(output, marker)) !== markerText) {
      throw new Error('Refusing to overwrite an unmanaged dist directory.');
    }
    // Only this known, marked generated directory can be replaced recursively.
    await rm(output, { recursive: true });
  }
  await mkdir(output);
  await writeFile(path.join(output, marker), markerText);
  async function copy(relative, allowDirectory = false) {
    const source = path.join(base, relative);
    const target = path.join(output, relative);
    const info = await lstat(source);
    if (info.isSymbolicLink()) throw new Error('Refusing to publish a symlink.');
    if (info.isDirectory()) {
      if (!allowDirectory) throw new Error('Each named public asset must remain a regular file.');
      await mkdir(target, { recursive: true });
      for (const name of await readdir(source)) await copy(path.join(relative, name), true);
    } else {
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(source, target);
    }
  }
  for (const file of PUBLIC_FILES) {
    if (file === 'diary/encrypted.json' || file === 'diary/entries.js') {
      await mkdir(path.join(output, 'diary'), { recursive: true });
      const text = file.endsWith('.json') ? JSON.stringify(archive, null, 2) + '\n' : publicIndex(archive);
      await writeFile(path.join(output, file), text);
    } else await copy(file);
  }
  await copy('uploads', true);
  return output;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    if (process.argv.includes('--check')) { await checkPublicSite(); console.log('Public site checks passed.'); }
    else console.log('Public deployment files prepared in ' + await stageSite());
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
