// Minimal static server for the production build with SPA fallback, used by the e2e tests.
// Service workers need a real HTTP origin, so `ng serve` (no service worker) is not enough.
// `/api/**` is answered by an in-memory mock of the sync backend (see mock-api.mjs).
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { handleMockApi } from './mock-api.mjs';

const root = resolve(import.meta.dirname, '../dist/poultry-pal-plus-web/browser');
const port = Number(process.env.PORT ?? 4300);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function resolveFile(urlPath) {
  const file = normalize(join(root, decodeURIComponent(urlPath)));
  if (!file.startsWith(root)) return null;
  try {
    return statSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

// A test-only deployment fixture. Each mock tenant gets its own new version of the real
// production shell, including the corresponding Angular service-worker integrity hash.
const updatedTenants = new Set();
const originalIndex = readFileSync(join(root, 'index.html'), 'utf8');
const updatedIndex = originalIndex.replace(
  '<head>',
  '<head><meta name="pp-test-version" content="updated">',
);
const updatedManifest = JSON.parse(readFileSync(join(root, 'ngsw.json'), 'utf8'));
updatedManifest.timestamp += 1;
updatedManifest.hashTable['/index.html'] = createHash('sha1').update(updatedIndex).digest('hex');

createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  const tenant = /(?:^|;\s*)pp_mock_tenant=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
  if (pathname === '/__mock/app-version' && req.method === 'POST' && tenant) {
    updatedTenants.add(tenant);
    res.writeHead(204).end();
    return;
  }
  const updated = tenant && updatedTenants.has(tenant);
  if (updated && pathname === '/ngsw.json') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' });
    res.end(JSON.stringify(updatedManifest));
    return;
  }
  try {
    if (await handleMockApi(req, res)) return;
  } catch (err) {
    console.error(err);
    res.writeHead(500, { 'content-type': 'application/json' });
    res.end('{"success":false,"message":"Mock API error"}');
    return;
  }
  const file = resolveFile(pathname) ?? (extname(pathname) ? null : join(root, 'index.html'));
  if (!file) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    'content-type': types[extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-cache',
  });
  if (updated && file === join(root, 'index.html')) res.end(updatedIndex);
  else createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Serving ${root} on http://localhost:${port}`));
