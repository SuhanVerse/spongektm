// Local development and preview server. Serves the workspace at /spongektm/
// so relative URLs behave like the deployed static path.
import { createServer } from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Optional release-preview root (for example SPONGEKTM_ROOT=dist).
const ROOT = process.env.SPONGEKTM_ROOT ? path.resolve(process.env.SPONGEKTM_ROOT) : PROJECT_ROOT;
const PREFIX = '/spongektm';
const requestedPort = Number(process.env.SPONGEKTM_PORT ?? 8099);
const PORT = Number.isInteger(requestedPort) && requestedPort > 0 ? requestedPort : 8099;
const HOST = process.env.SPONGEKTM_HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    let pathname = decodeURIComponent(url.pathname);

    if (pathname === '/') {
      res.writeHead(302, { Location: `${PREFIX}/` });
      res.end();
      return;
    }
    if (pathname === PREFIX) {
      res.writeHead(302, { Location: `${PREFIX}/` });
      res.end();
      return;
    }
    if (!pathname.startsWith(`${PREFIX}/`)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    pathname = pathname.slice(PREFIX.length);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const target = path.resolve(ROOT, `.${pathname}`);
    if (target !== ROOT && !target.startsWith(`${ROOT}${path.sep}`)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const stat = await fs.stat(target).catch(() => null);
    if (!stat || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const body = await fs.readFile(target);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(target).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(body);
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Server error: ${error.message}`);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`SpongeKTM dev server: http://${HOST}:${PORT}${PREFIX}/`);
  console.log(`Serving ${ROOT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
