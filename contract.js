import {
  Address,
  Contract,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  hash,
  nativeToScVal,
  rpc,
  scValToNative,
} from '@stellar/stellar-sdk';

export const networkPassphrase = Networks.TESTNET;
const server = new rpc.Server('https://soroban-testnet.stellar.org');
export const digest = (bytes) =>
  Array.from(hash(bytes), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
export const roles = ['admin', 'upgrader'];

export async function describeFile(bytes, rust, reference) {
  const sha = digest(bytes);
  if (rust) {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const methods = Array.from(
      source.matchAll(/\bpub\s+fn\s+(\w+)\s*\(/g),
      (match) => match[1],
    );
    if (!methods.length)
      throw Error(
        'No public Rust functions found. Choose a Soroban contract source file.',
      );
    return {
      sha,
      methods,
      supported: sha === reference.source,
      signals: [
        'require_auth',
        'require_auth_for_args',
        'ed25519_verify',
        'ml_dsa_44_verify',
        'ml_dsa_65_verify',
        'ml_dsa_87_verify',
        'update_current_contract_wasm',
      ].filter((name) => source.includes(name + '(')),
    };
  }
  // Read the export table without instantiating or running the uploaded code.
  const module = await WebAssembly.compile(bytes);
  const methods = WebAssembly.Module.exports(module)
    .filter((item) => item.kind === 'function')
    .map((item) => item.name);
  return { sha, methods, supported: sha === reference.vault };
}

async function instance(id) {
  if (!StrKey.isValidContract(id))
    throw Error(
      'Invalid contract ID. Paste the full 56-character Stellar address starting with C and check for typos.',
    );
  const data = await server.getContractInstance(id).catch((error) => {
    if (error.code === 404)
      throw Error(
        'No active contract found on Stellar Testnet. Check the ID and network. Mainnet contracts and expired Testnet entries may be unavailable.',
      );
    throw error;
  });
  if (data.executable.type === 'contractExecutableExternalRef')
    return { external: true };
  if (!data.executable.wasmHash)
    throw Error('This native contract has no Soroban Wasm module.');
  return {
    sha: Array.from(data.executable.wasmHash.value, (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join(''),
    storage: data.storage ?? [],
  };
}

function field(data, name) {
  const entry = data.storage.find((e) => scValToNative(e.key) === name);
  if (!entry) throw Error('Missing contract field: ' + name);
  return scValToNative(entry.val);
}

export async function inspectVault(id, reference) {
  const data = await instance(id);
  const file = await describeFile(
    await server.getContractWasmByContractId(id),
    false,
    reference,
  );
  // A mutable external code reference cannot pin the authorization logic.
  if (data.external) return { id, ...file, external: true, supported: false };
  if (file.sha !== data.sha)
    throw Error('Deployed code changed. Inspect again.');
  if (!file.supported) return { id, ...file };
  const permissions = {};
  const signers = new Map();
  for (const role of roles) {
    const address = field(data, role);
    if (!signers.has(address)) {
      signers.set(address, await inspectSigner(address, reference));
    }
    permissions[role] = signers.get(address);
  }
  return { id, ...file, permissions };
}

async function inspectSigner(address, reference) {
  if (StrKey.isValidEd25519PublicKey(address))
    return {
      address,
      status: 'Classic account · ML-DSA requirement unverified',
    };
  const signer = await instance(address).catch(() => null);
  if (!signer)
    return { address, status: 'Account lookup inconclusive · retry' };
  if (signer.sha !== reference.account)
    return { address, status: 'Custom account · manual review' };
  const key = field(signer, 'key');
  if (!(key instanceof Uint8Array) || key.length !== 1952)
    throw Error('Unexpected ML-DSA public key format.');
  return {
    address,
    status: 'ML-DSA-65 account',
    algorithm: 'ML-DSA-65',
    keyFingerprint: digest(key),
    accountHash: signer.sha,
  };
}

async function submit(owner, op, sign, log) {
  const source = await server.getAccount(owner);
  const tx = new TransactionBuilder(source, { fee: '1000', networkPassphrase })
    .addOperation(op)
    .setTimeout(120)
    .build();
  const prepared = await server.prepareTransaction(tx);
  const signed = await sign(prepared);
  if (digest(signed.hash()) !== digest(prepared.hash()))
    throw Error('Wallet changed the transaction.');
  const sent = await server.sendTransaction(signed);
  log('Transaction ' + sent.hash);
  if (!['PENDING', 'DUPLICATE'].includes(sent.status))
    throw Error('Submission: ' + sent.status);
  for (let attempt = 0; attempt < 50; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const receipt = await server.getTransaction(sent.hash);
    if (receipt.status === 'SUCCESS') {
      log('Confirmed at ledger ' + receipt.ledger);
      return receipt;
    }
    if (receipt.status !== 'NOT_FOUND') throw Error('Transaction failed.');
  }
  throw Error('Confirmation pending. Check the receipt and inspect again.');
}

// A previous partial migration is resumable only with the same public key.
export async function migrate({
  id,
  reference,
  owner,
  publicKey,
  accountWasm,
  sign,
  log,
}) {
  const before = await inspectVault(id, reference);
  if (!before.supported || digest(accountWasm) !== reference.account)
    throw Error('Unrecognized contract build.');
  const holders = roles.map((role) => before.permissions[role].address);
  if (!holders.includes(owner))
    throw Error('The connected wallet does not control either role.');
  let target = holders.find((address) => address !== owner);
  if (!target) {
    log('Approve upload of the ML-DSA account code in your wallet.');
    await submit(
      owner,
      Operation.uploadContractWasm({ wasm: accountWasm }),
      sign,
      log,
    );
    log('Approve deployment with your ML-DSA public key.');
    const receipt = await submit(
      owner,
      Operation.createCustomContract({
        address: Address.fromString(owner),
        wasmHash: hash(accountWasm),
        constructorArgs: [nativeToScVal(publicKey)],
      }),
      sign,
      log,
    );
    target = scValToNative(receipt.returnValue);
  }
  const account = await instance(target);
  if (
    account.sha !== reference.account ||
    digest(field(account, 'key')) !== digest(publicKey)
  )
    throw Error(
      'The other role belongs to a different account. Manual review required.',
    );
  log('Verified target ' + target);
  for (const role of roles) {
    const current = await inspectVault(id, reference);
    if (!current.supported) throw Error('Vault code changed.');
    const holder = current.permissions[role].address;
    if (holder === target) continue;
    if (holder !== owner) throw Error('Role owner changed. Inspect again.');
    log('Approve ' + role + ': ' + owner + ' → ' + target);
    await submit(
      owner,
      new Contract(id).call(
        'set_' + role,
        Address.fromString(target).toScVal(),
      ),
      sign,
      log,
    );
    log(role + ' transfer confirmed');
  }
  const after = await inspectVault(id, reference);
  if (
    !after.supported ||
    roles.some((role) => after.permissions[role].address !== target)
  )
    throw Error('Unexpected final permissions. Inspect again.');
  return after;
}
