import { explainRun, explainStages } from './ai.js';

// Only successful, fixed-size demo outcomes reach the model. Never forward
// caller text, contract files, account addresses or raw transaction logs.
const summaries = new Map();

export async function recap(res, query, env) {
  const draft = query.get('draft');
  if (!['complete', 'admin', 'upgrader', 'guide'].includes(draft))
    return res.writeHead(400).end();
  const existing = summaries.get(draft);
  if (!existing || existing.expires < Date.now()) {
    const result = (
      draft === 'guide' ? explainStages(env) : explainRun(draft, env)
    ).catch((error) => {
      summaries.delete(draft);
      throw error;
    });
    summaries.set(draft, { result, expires: Date.now() + 300000 });
  }
  try {
    const summary = await summaries.get(draft).result;
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify({ summary }));
  } catch {
    res.writeHead(503).end('Summary unavailable');
  }
}
