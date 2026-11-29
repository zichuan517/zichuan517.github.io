import { mkdir, open, unlink } from 'node:fs/promises';
import path from 'node:path';

export async function withDiaryLock(rootDir, operation) {
  const directory = path.join(rootDir, 'diary');
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, '.build.lock');
  let lock;
  try { lock = await open(file, 'wx'); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('A diary build or staging operation is already in progress (.build.lock).');
    throw error;
  }
  try { return await operation(); }
  finally {
    await lock.close();
    await unlink(file);
  }
}
