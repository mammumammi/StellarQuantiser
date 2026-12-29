import { nativeToScVal } from '@stellar/stellar-sdk';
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

function assertEqual(actual, expected) {
  if (actual !== expected)
    throw Error('Expected ' + expected + ', received ' + actual);
}

export async function runDemo(proposal, readWasm, savePlan = () => {}) {
  console.log('Step: fund');
  await start();
  const legacy = address(owner);
  const vault = await deploy('vault', await readWasm('vault'), [
    legacy,
    legacy,
    address(asset),
  ]);
  const contract = address(vault.id);
  const balance = async () =>
    Number(await read(call(asset, 'balance', contract))) / 1e7;
  await send(
    'Fund vault',
    call(asset, 'transfer', legacy, contract, amount(100)),
  );
  const before = await balance();
  assertEqual(before, 100);
  console.log('Step: account');
  const account = await deployAccount(await readWasm('account'));
  const steps = handoff(proposal.roles, account.id);
  savePlan({ vault: vault.id, steps });
  for (const role of proposal.roles)
    assertEqual(await read(call(vault.id, role)), owner);
  for (const { method, target } of steps) {
    console.log('Step: ' + method);
    await send(method, call(vault.id, method, address(target)));
  }
  console.log('Step: check');
  for (const role of proposal.roles)
    assertEqual(await read(call(vault.id, role)), account.id);
  const after = await balance();
  assertEqual(after, before);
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
    if (method === 'withdraw') console.log('Step: withdraw');
    console.log('Authorization: ' + method + ' testing');
    checks[method] = await checkAction(
      account.id,
      call(vault.id, method, ...args[method]),
      method === 'withdraw',
      () => console.log('Authorization: ' + method + ' rejected'),
    );
    console.log('Authorization: ' + method + ' ' + checks[method].mlDsa65);
    console.log(method, checks[method]);
  }
  const final = await balance();
  assertEqual(final, 90);
  console.log('Verified. Final vault balance:', final, 'Testnet XLM');
  return {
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
}
