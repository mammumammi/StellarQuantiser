import { policy } from './verification.js';

export function compareReport(snapshot, report) {
  if (
    snapshot.id !== report.vault ||
    !snapshot.supported ||
    !snapshot.permissions
  )
    return 'Inconclusive. The vault or build could not be matched to this report.';
  const { admin, upgrader } = snapshot.permissions;
  const changes = [];
  if (admin.address !== report.account) changes.push('spending');
  if (upgrader.address !== report.account) changes.push('upgrades');
  if (changes.length)
    return (
      'Control changed since this report for ' +
      changes.join(' and ') +
      '. Review the current addresses below.'
    );
  if ([admin, upgrader].some((role) => role.algorithm !== 'ML-DSA-65'))
    return 'Inconclusive. Both addresses match but the ML-DSA account could not be verified.';
  return 'Both roles still point to the ML-DSA-65 account in this report.';
}

export function coverage(snapshot) {
  if (!snapshot.supported || !snapshot.permissions) return null;
  const actions = Object.entries(policy);
  const verified = actions.filter(
    ([, role]) => snapshot.permissions[role]?.algorithm === 'ML-DSA-65',
  );
  return { verified: verified.length, total: actions.length };
}

export function inventory(snapshot) {
  const properties = [];
  const algorithms = new Set();
  function record(name, value) {
    properties.push({ name: 'stellarquantiser:' + name, value });
  }
  record('scope', snapshot.id ? 'Stellar Testnet' : 'Local file');
  record('build', snapshot.supported ? 'Supported vault' : 'Manual review');
  if (snapshot.external) record('code', 'Mutable external reference');
  for (const signal of snapshot.signals ?? [])
    record('unverified-source-indicator', signal);
  for (const [role, signer] of Object.entries(snapshot.permissions ?? {})) {
    record(role + ':address', signer.address);
    record(role + ':status', signer.status);
    for (const [action, required] of Object.entries(policy))
      if (required === role) record(role + ':action', action);
    if (signer.algorithm) {
      algorithms.add(signer.algorithm);
      record(role + ':algorithm', signer.algorithm);
      record(role + ':public-key-sha256', signer.keyFingerprint);
      record(role + ':signer-wasm-sha256', signer.accountHash);
    }
  }
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    version: 1,
    metadata: {
      timestamp: new Date().toISOString(),
      component: {
        type: snapshot.id ? 'application' : 'file',
        name: snapshot.id || snapshot.name,
        hashes: [{ alg: 'SHA-256', content: snapshot.sha }],
        properties,
      },
    },
    components: Array.from(algorithms, (name) => ({
      type: 'cryptographic-asset',
      name,
      cryptoProperties: {
        assetType: 'algorithm',
        algorithmProperties: {
          primitive: 'signature',
          cryptoFunctions: ['verify'],
        },
      },
    })),
  };
}
