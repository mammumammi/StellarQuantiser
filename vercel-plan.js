import { readFileSync } from 'node:fs';
import { planMigration } from './planning.js';
import { recap } from './recap.js';

const source = readFileSync(new URL('./source', import.meta.url), 'utf8');
let cachedPlan;
let expiresAt = 0;

// Every visitor plans the same immutable sample. Share in-flight requests too.
function aiPlan() {
  if (!cachedPlan || Date.now() >= expiresAt) {
    expiresAt = Date.now() + 300_000;
    cachedPlan = planMigration(source, {
      AI_PROVIDER: 'openrouter',
      OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    }).catch((error) => {
      cachedPlan = undefined;
      throw error;
    });
  }
  return cachedPlan;
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const provider = process.env.OPENROUTER_API_KEY?.trim() ? 'OpenRouter' : '';
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    return res.end(JSON.stringify({ hosted: true, provider }));
  }
  if (req.method !== 'POST') {
    return res.writeHead(405, { Allow: 'GET, POST' }).end();
  }
  const query = new URL(req.url, 'https://localhost').searchParams;
  const ai = query.get('ai') === '1';
  if ((ai || query.has('draft')) && req.headers['x-sq-run'] !== '1')
    return res.writeHead(403).end();
  if (query.has('draft'))
    return recap(res, query, {
      AI_PROVIDER: 'openrouter',
      OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    });
  let proposal;
  try {
    proposal = await (ai ? aiPlan() : planMigration(source, {}));
  } catch {
    return res.writeHead(503).end('Planning unavailable');
  }
  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(proposal));
}
