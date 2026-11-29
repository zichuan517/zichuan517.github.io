import { cp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildDiary } from '../../scripts/build-diary.mjs';

// Copy only implementation assets, never the author's entries, posts or index.
export async function createDiaryFixture({ sourceRoot, destination, entries = {} }) {
  await mkdir(path.join(destination, 'diary', 'entries'), { recursive: true });
  for (const item of [
    'index.html', 'styles.css', 'me.jpg', 'favicon.png',
    'diary/index.html', 'diary/diary.css', 'diary/calendar.js', 'diary/calendar-model.js',
  ]) {
    await cp(path.join(sourceRoot, item), path.join(destination, item));
  }
  for (const [date, content] of Object.entries(entries)) {
    await writeFile(path.join(destination, 'diary', 'entries', date + '.md'), content);
  }
  await buildDiary({ rootDir: destination });
}
