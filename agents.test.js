import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { propose } from './migration.js';
import { review } from './verification.js';
import { plan } from './plan.js';
import { consult } from './ai.js';

const source = readFileSync('vault/src/lib.rs', 'utf8');

test('withdrawal-only draft misses both upgrader actions', () => {
  const roles = propose(source, ['withdraw']);
  assert.deepEqual(review(source, roles), ['upgrade', 'set_upgrader']);
  assert.deepEqual(review(source, propose(source, ['upgrade'], roles)), []);
});

test('unrecognized methods and missing authorization fail review', () => {
  assert.throws(() => review(source + 'pub fn extra()', []), /Unsupported/);
  assert.throws(
    () => review(source.replace('.require_auth();', ';'), []),
    /Unverified/,
  );
});

test('two independent model calls and a revised migration use configured models', async (t) => {
  process.env.AI_PROVIDER = 'openrouter';
  process.env.OPENROUTER_API_KEY = 'test-only';
  process.env.VERIFICATION_MODEL = 'review-model';
  t.after(() => {
    delete process.env.AI_PROVIDER;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.VERIFICATION_MODEL;
  });
  const models = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.hostname, 'openrouter.ai');
    const { model, messages } = JSON.parse(options.body);
    models.push(model);
    assert.equal(messages[1].content, source);
    const actions = models.length === 1 ? ['withdraw'] : ['upgrade'];
    const content = JSON.stringify({ actions, reason: 'fixture' });
    return Response.json({ choices: [{ message: { content } }] });
  });
  assert.deepEqual((await plan()).roles, ['admin', 'upgrader']);
  assert.deepEqual(models, [
    'openrouter/free',
    'review-model',
    'openrouter/free',
  ]);
});

test('Ollama receives no credentials and unsupported actions stop planning', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.hostname, '127.0.0.1');
    assert.equal(options.headers.Authorization, undefined);
    const content = JSON.stringify({ actions: ['unknown'], reason: 'fixture' });
    return Response.json({ choices: [{ message: { content } }] });
  });
  await assert.rejects(
    consult('MIGRATION', source, 'Plan', { AI_PROVIDER: 'ollama' }),
    /Invalid/,
  );
});

test('AI recap accepts only known demo outcomes and omits visitor data', async (t) => {
  const { recap } = await import('./recap.js');
  const env = { AI_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test-only' };
  const summary =
    'Both roles moved to the new account. The old key failed in simulation.';
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    const prompt = JSON.parse(options.body).messages[1].content;
    assert.match(prompt, /missed code changes/);
    assert.doesNotMatch(prompt, /private-input/);
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ summary }) } }],
    });
  });
  const res = {
    writeHead(status) {
      this.status = status;
      return this;
    },
    end(body) {
      this.body = body;
    },
  };
  await recap(res, new URLSearchParams('draft=private-input'), env);
  assert.equal(res.status, 400);
  await recap(res, new URLSearchParams('draft=admin&notes=private-input'), env);
  assert.equal(res.status, 200);
  assert.equal(JSON.parse(res.body).summary, summary);
  assert.equal(request.mock.callCount(), 1);
});

test('initial HTML includes recorded checks and all Testnet receipts', async () => {
  const { homepage } = await import('./homepage.js');
  const html = homepage();
  const report = JSON.parse(readFileSync('testnet-evidence.json', 'utf8'));
  for (const [method, check] of Object.entries(report.checks))
    assert.ok(
      html.includes(
        `<td>${method}</td><td>${check.oldAdmin}</td><td>${check.mlDsa65}</td>`,
      ),
    );
  for (const { hash } of report.transactions)
    assert.ok(
      html.includes('https://stellar.expert/explorer/testnet/tx/' + hash),
    );
});

test('stage guide uses public descriptions and drops invalid model fields', async (t) => {
  const { explainStages } = await import('./ai.js');
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const stages = JSON.parse(JSON.parse(options.body).messages[1].content);
    assert.ok(stages.lookup && stages.check && stages.withdraw);
    const content = JSON.stringify({
      lookup: 'Reading the deployed code on Testnet.',
      check: 'https://invalid.example/',
      unexpected: 'An unsupported stage.',
    });
    return Response.json({ choices: [{ message: { content } }] });
  });
  assert.deepEqual(await explainStages({ AI_PROVIDER: 'ollama' }), {
    lookup: 'Reading the deployed code on Testnet.',
  });
});
