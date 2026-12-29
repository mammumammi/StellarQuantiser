import { homepage } from './homepage.js';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

const output = '.vercel/output';
const files = join(output, 'static');
const planner = join(output, 'functions/plan.func');
await Promise.all([
  mkdir(files, { recursive: true }),
  mkdir(planner, { recursive: true }),
]);

const source = 'vault/src/lib.rs';
const assets = {
  '/horizon.webp': 'web/horizon.webp',
  '/style.css': 'web/style.css',
  '/app.js': 'web/app.js',
  '/source': source,
  '/evidence': 'testnet-evidence.json',
  '/recorded-testnet.json': 'testnet-evidence.json',
  '/vault.wasm': 'target/wasm32v1-none/release/vault.wasm',
  '/account.wasm': 'target/wasm32v1-none/release/account.wasm',
  '/geist.woff2':
    'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
  '/serif.woff2':
    'node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2',
};
const json = (file, data) => writeFile(file, JSON.stringify(data) + '\n');

await Promise.all([
  writeFile(join(files, 'index.html'), homepage()),
  ...Object.entries(assets).map(([dest, from]) =>
    copyFile(from, join(files, dest)),
  ),
  copyFile(source, join(planner, 'source')),
  rm(join(files, 'config'), { force: true }),
  json(join(planner, '.vc-config.json'), {
    runtime: 'nodejs24.x',
    handler: 'index.mjs',
    launcherType: 'Nodejs',
    maxDuration: 200,
  }),
  json(join(output, 'config.json'), {
    version: 3,
    routes: [
      {
        src: '/(.*)',
        headers: {
          'Content-Security-Policy':
            "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; " +
            "connect-src 'self' https://soroban-testnet.stellar.org https://friendbot.stellar.org; " +
            "worker-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          'X-Content-Type-Options': 'nosniff',
        },
        continue: true,
      },
      { src: '^/$', dest: '/index.html' },
      { src: '^/config$', dest: '/plan', methods: ['GET'] },
      { handle: 'filesystem' },
    ],
  }),
  build({
    entryPoints: [
      'web/import.js',
      'web/hosted.js',
      'web/worker.js',
      'web/story.js',
    ],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    minify: true,
    outdir: files,
  }),
  build({
    entryPoints: ['vercel-plan.js'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: join(planner, 'index.mjs'),
  }),
]);
