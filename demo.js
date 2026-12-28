import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { nativeToScVal } from '@stellar/stellar-sdk';
import { plan } from './plan.js';
import { handoff } from './migration.js';
import { policy } from './verification.js';
import {
  address,
  amount,
  asset,
  call,
  checkAction,
  deploy,
  deployAccount,
  owner,
  read,
  send,
  start,
  transactions,
} from './testnet.js';

const proposal = await plan();
await start();
const legacy = address(owner);
const vault = await deploy('vault', [legacy, legacy, address(asset)]);
const contract = address(vault.id);
const balance = async () =>
  Number(await read(call(asset, 'balance', contract))) / 1e7;
await send(
  'Fund vault',
  call(asset, 'transfer', legacy, contract, amount(100)),
);
const before = await balance();
assert.equal(before, 100);
const account = await deployAccount();
const steps = handoff(proposal.roles, account.id);
mkdirSync('run', { recursive: true });
const prefix = 'run/' + vault.id;
writeFileSync(
  prefix + '.plan.json',
  JSON.stringify({ vault: vault.id, steps }, null, 2) + '\n',
);
for (const role of proposal.roles)
  assert.equal(await read(call(vault.id, role)), owner);
for (const { method, target } of steps) {
  await send(method, call(vault.id, method, address(target)));
}
for (const role of proposal.roles)
  assert.equal(await read(call(vault.id, role)), account.id);
const after = await balance();
assert.equal(after, before);
console.log('Vault balance across handoff:', before, '→', after);
const args = {
  set_admin: [legacy],
  set_upgrader: [legacy],
  upgrade: [nativeToScVal(vault.wasmHash)],
  withdraw: [legacy, amount(10)],
};
const checks = {};
// Simulate the control changes before submitting the only state-changing check.
const controls = Object.keys(policy).filter((name) => name !== 'withdraw');
for (const method of [...controls, 'withdraw']) {
  checks[method] = await checkAction(
    account.id,
    call(vault.id, method, ...args[method]),
    method === 'withdraw',
  );
  console.log(method, checks[method]);
}
const final = await balance();
assert.equal(final, 90);
const report = {
  network: 'Testnet',
  owner,
  vault: vault.id,
  account: account.id,
  proposal,
  steps,
  checks,
  balancesXLM: { before, after, final },
  transactions,
};
writeFileSync(prefix + '.json', JSON.stringify(report, null, 2) + '\n');
console.log('Verified. Final vault balance:', final, 'Testnet XLM');
