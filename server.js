import { homepage } from './homepage.js';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { recap } from './recap.js';

const assets = new Map([
  ['/horizon.webp', ['web/horizon.webp', 'image/webp']],
  ['/style.css', ['web/style.css', 'text/css']],
  ['/app.js', ['web/app.js', 'text/javascript']],
  ['/import.js', ['target/import.js', 'text/javascript']],
  [
    '/vault.wasm',
    ['target/wasm32v1-none/release/vault.wasm', 'application/wasm'],
  ],
  [
    '/account.wasm',
    ['target/wasm32v1-none/release/account.wasm', 'application/wasm'],
  ],
  ['/story.js', ['target/story.js', 'text/javascript']],
  [
    '/geist.woff2',
    [
      'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
      'font/woff2',
    ],
  ],
  [
    '/serif.woff2',
    [
      'node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2',
      'font/woff2',
    ],
  ],
  ['/evidence', ['testnet-evidence.json', 'application/json']],
  ['/recorded-testnet.json', ['testnet-evidence.json', 'application/json']],
  ['/source', ['vault/src/lib.rs', 'text/plain']],
]);
const provider = process.env.AI_PROVIDER || '';
let busy = false;

function run(res, mode, ai) {
  if (busy)
    return res
      .writeHead(409)
      .end('Another run is active. Try again when it finishes.');
  if (ai && !provider)
    return res.writeHead(400).end('Configure an AI provider first.');
  busy = true;
  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson',
    'X-Accel-Buffering': 'no',
  });
  const emit = (data) => res.write(JSON.stringify(data) + '\n');
  emit({ line: 'Starting ' + mode + '…' });
  const job = spawn(process.execPath, [mode + '.js'], {
    env: { ...process.env, AI_PROVIDER: ai ? provider : '' },
    timeout: 420000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let vault;
  createInterface({ input: job.stdout }).on('line', (line) => {
    const match = /^vault (C[A-Z2-7]{55})$/.exec(line);
    if (match) vault = match[1];
    emit({ line });
  });
  job.stderr.on('data', (chunk) => console.error(chunk.toString()));
  job.on('error', (error) => console.error(error.message));
  job.on('close', (code) => {
    busy = false;
    try {
      if (code !== 0) throw Error();
      const report =
        mode === 'demo'
          ? JSON.parse(readFileSync('run/' + vault + '.json'))
          : null;
      emit({ done: true, report });
    } catch {
      emit({
        error: 'Run stopped. Check the server logs or try rule-based planning.',
      });
    }
    res.end();
  });
}

createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://soroban-testnet.stellar.org; object-src 'none'; base-uri 'none'",
  );
  const url = URL.parse(req.url, 'http://localhost');
  if (!url) return res.writeHead(400).end();
  if (req.method === 'GET' && url.pathname === '/')
    return res
      .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      .end(homepage());
  if (req.method === 'GET' && assets.has(url.pathname)) {
    const [file, type] = assets.get(url.pathname);
    return res.writeHead(200, { 'Content-Type': type }).end(readFileSync(file));
  }
  if (req.method === 'GET' && url.pathname === '/config')
    return res
      .writeHead(200, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ provider }));
  if (
    req.method === 'POST' &&
    req.headers['x-sq-run'] === '1' &&
    ['/plan', '/demo'].includes(url.pathname)
  ) {
    if (url.pathname === '/plan' && url.searchParams.has('draft'))
      return recap(res, url.searchParams, process.env);
    return run(res, url.pathname.slice(1), url.searchParams.get('ai') === '1');
  }
  res.writeHead(404).end();
}).listen(3000, '127.0.0.1', () =>
  console.log('StellarQuantiser listening on port 3000'),
);
