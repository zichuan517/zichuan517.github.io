import { createServer } from 'node:http';
import { readFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stageSite } from './stage-site.mjs';

export function createPreviewServer({ directory }) {
  const root = path.resolve(directory);
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.pdf': 'application/pdf', '.py': 'text/plain', '.ipynb': 'application/json' };
  return createServer(async (request, response) => {
    try {
      if (!['GET', 'HEAD'].includes(request.method)) { response.writeHead(405).end(); return; }
      let relative = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).replace(/^\/+/, '');
      if (!relative || relative.endsWith('/')) relative += 'index.html';
      const file = path.resolve(root, relative);
      const pathFromRoot = path.relative(root, file);
      if (pathFromRoot.startsWith('..') || path.isAbsolute(pathFromRoot) || pathFromRoot.split(/[\\/]/).some(part => part.startsWith('.'))) throw new Error('Not found');
      const info = await lstat(file);
      if (!info.isFile() || info.isSymbolicLink()) throw new Error('Not found');
      const data = await readFile(file);
      response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(request.method === 'HEAD' ? undefined : data);
    } catch { response.writeHead(404).end('Not found'); }
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const directory = await stageSite();
    const server = createPreviewServer({ directory });
    server.on('error', error => { console.error(error.message); process.exitCode = 1; });
    server.listen(4173, '127.0.0.1', () => console.log('Private-safe local preview: http://127.0.0.1:4173/ (Ctrl+C to stop)'));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
