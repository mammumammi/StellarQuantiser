import test from 'node:test';
import assert from 'node:assert/strict';
import { compareReport, coverage, inventory } from './inventory.js';

const report = { vault: 'vault', account: 'signer' };
const signer = {
  address: report.account,
  status: 'ML-DSA-65 account',
  algorithm: 'ML-DSA-65',
  keyFingerprint: 'fingerprint',
  accountHash: 'account-hash',
};
const snapshot = {
  id: report.vault,
  supported: true,
  permissions: { admin: signer, upgrader: signer },
};

test('shared signer is inventoried once and covers both role transfers', () => {
  assert.deepEqual(coverage(snapshot), { verified: 4, total: 4 });
  assert.equal(inventory(snapshot).components.length, 1);
  assert.match(compareReport(snapshot, report), /Both roles still/);
});

test('account changes and incomplete reads cannot pass a recheck', () => {
  const partial = {
    ...snapshot,
    permissions: { admin: signer, upgrader: { address: 'other' } },
  };
  assert.deepEqual(coverage(partial), { verified: 2, total: 4 });
  assert.match(compareReport(partial, report), /changed.*upgrades/);
  partial.permissions.upgrader.address = signer.address;
  assert.match(compareReport(partial, report), /Inconclusive/);
});

test('source indicators alone cannot establish live coverage', () => {
  const file = { name: 'vault.rs', signals: ['ml_dsa_65_verify'] };
  assert.equal(coverage(file), null);
  assert.deepEqual(inventory(file).components, []);
});
