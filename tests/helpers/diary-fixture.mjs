import { cp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildDiary } from '../../scripts/build-diary.mjs';
import { PUBLIC_FILES, stageSite } from '../../scripts/stage-site.mjs';

// Copy only implementation assets, never the author's entries, posts or index.
export async function createDiaryFixture({ sourceRoot, destination, entries = {} }) {
  await mkdir(path.join(destination, 'diary', 'entries'), { recursive: true });
  await mkdir(path.join(destination, 'uploads'), { recursive: true });
  for (const item of PUBLIC_FILES.filter(item => !['diary/entries.js', 'diary/encrypted.json'].includes(item))) {
    await mkdir(path.dirname(path.join(destination, item)), { recursive: true });
    await cp(path.join(sourceRoot, item), path.join(destination, item));
  }
  for (const [date, content] of Object.entries(entries)) {
    await writeFile(path.join(destination, 'diary', 'entries', date + '.md'), content);
  }
  await buildDiary({ rootDir: destination, password: 'public-test-only-password-2026' });
  await stageSite({ rootDir: destination });
}
