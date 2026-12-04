import { createServer } from 'node:http';
import { cp, mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { build } from 'esbuild';

const source = 'frontend/prototype';
const files = {
  'index.html': 'text/html; charset=utf-8',
  'auth.html': 'text/html; charset=utf-8',
  'styles.css': 'text/css; charset=utf-8',
  'auth.css': 'text/css; charset=utf-8',
  'auth.js': 'text/javascript; charset=utf-8',
  'app.js': 'text/javascript; charset=utf-8',
  'assets/flowdesk.svg': 'image/svg+xml',
  'assets/contours.svg': 'image/svg+xml',
};

export async function preparePrototype({ testing = false, serve = false } = {}) {
  const output = testing ? 'dist/test' : 'dist/prototype';
  let settings = {};
  if (!testing) {
    try {
      settings = parseEnv(await readFile('.env', 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const url = testing
    ? 'https://flowdesktestfixturex.supabase.co'
    : (process.env.SUPABASE_URL ?? settings.SUPABASE_URL ?? '');
  const publishableKey = testing
    ? 'sb_publishable_automated_test_fixture'
    : (process.env.SUPABASE_PUBLISHABLE_KEY ?? settings.SUPABASE_PUBLISHABLE_KEY ?? '');

  if (url && !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)) {
    throw new Error('SUPABASE_URL deve ser a origem HTTPS do projeto Supabase, sem barra final.');
  }
  if (publishableKey && !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(publishableKey)) {
    throw new Error('SUPABASE_PUBLISHABLE_KEY deve conter uma chave publicável.');
  }

  await mkdir(output, { recursive: true });
  await Promise.all(Object.keys(files).filter((file) => !file.endsWith('.js')).map((file) =>
    cp(resolve(source, file), resolve(output, file))));
  await build({
    entryPoints: [`${source}/auth.js`, `${source}/app.js`],
    outdir: output,
    bundle: true,
    splitting: true,
    format: 'esm',
    target: 'es2022',
    chunkNames: 'chunks/[name]-[hash]',
    define: { __FLOWDESK_AUTH_CONFIG__: JSON.stringify({ url, publishableKey }) },
  });
  if (!serve) return;
  const port = testing ? 4174 : 4173;
  const connection = url ? ` ${url}` : '';
  const policy = [
    "default-src 'self'",
    `connect-src 'self'${connection}`,
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');

  const server = createServer(async (request, response) => {
    const path = request.url.split('?', 1)[0];
    const file = path === '/' ? 'index.html' : path.slice(1);
    const type = Object.hasOwn(files, file) ? files[file]
      : /^chunks\/chunk-[A-Z0-9]+\.js$/.test(file) ? files['app.js'] : null;
    if (!type || !['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const content = await readFile(resolve(output, file));
      response.writeHead(200, {
        'Content-Type': type,
        'Content-Security-Policy': policy,
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      }).end(request.method === 'HEAD' ? undefined : content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await preparePrototype({ serve: process.argv.includes('--serve') });
  if (server) console.log('FlowDesk disponível em http://127.0.0.1:4173');
}
