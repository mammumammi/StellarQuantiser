import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import {
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  authorizeEntry,
  hash,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

const server = new rpc.Server('https://soroban-testnet.stellar.org');
const networkPassphrase = Networks.TESTNET;
const feePayer = Keypair.random();
const keys = ml_dsa65.keygen();
export const owner = feePayer.publicKey();
export const asset = Asset.native().contractId(networkPassphrase);
export const address = (id) => Address.fromString(id).toScVal();
export const amount = (xlm) =>
  nativeToScVal(BigInt(xlm) * 10_000_000n, { type: 'i128' });
export const call = (id, method, ...args) =>
  new Contract(id).call(method, ...args);
export const transactions = [];

export async function start() {
  const network = await server.getNetwork();
  if (network.passphrase !== networkPassphrase || network.protocolVersion < 30)
    throw Error('Expected Stellar Testnet with Protocol 30 or later');
  await server.fundAddress(owner);
}

async function transaction(op) {
  const source = await server.getAccount(owner);
  return new TransactionBuilder(source, { fee: '1000', networkPassphrase })
    .addOperation(op)
    .setTimeout(120)
    .build();
}

async function simulate(tx, mode) {
  const result = await server.simulateTransaction(tx, undefined, mode);
  if (!rpc.Api.isSimulationSuccess(result))
    throw Error(result.error ?? 'Simulation failed');
  return result;
}

export async function read(op) {
  return scValToNative(
    (await simulate(await transaction(op), 'enforce')).result.retval,
  );
}

async function submit(label, tx, simulation) {
  const prepared = rpc.assembleTransaction(tx, simulation).build();
  prepared.sign(feePayer);
  const sent = await server.sendTransaction(prepared);
  if (!['PENDING', 'DUPLICATE'].includes(sent.status))
    throw Error(
      label + ': ' + sent.status + ' ' + sent.errorResult?.result?.type,
    );
  for (let attempt = 0; attempt < 45; attempt++) {
    await wait(1500);
    const receipt = await server.getTransaction(sent.hash);
    if (receipt.status === 'NOT_FOUND') continue;
    if (receipt.status !== 'SUCCESS')
      throw Error(label + ' failed: ' + sent.hash);
    transactions.push({ label, hash: sent.hash, ledger: receipt.ledger });
    console.log(label, sent.hash);
    return receipt;
  }
  throw Error('Confirmation timed out: ' + sent.hash);
}

export async function send(label, op) {
  const tx = await transaction(op);
  const recorded = await simulate(tx, 'record');
  if (
    recorded.result.auth.some(
      (entry) => entry.credentials.type !== 'sorobanCredentialsSourceAccount',
    )
  )
    throw Error('Expected only transaction source authorization');
  const receipt = await submit(label, tx, recorded);
  return scValToNative(receipt.returnValue);
}

export async function deploy(name, args) {
  const wasm = readFileSync('target/wasm32v1-none/release/' + name + '.wasm');
  const wasmHash = hash(wasm);
  await send('Upload ' + name, Operation.uploadContractWasm({ wasm }));
  const id = await send(
    'Deploy ' + name,
    Operation.createCustomContract({
      address: Address.fromString(owner),
      wasmHash,
      constructorArgs: args,
    }),
  );
  console.log(name, id);
  return { id, wasmHash };
}

export const deployAccount = () =>
  deploy('account', [nativeToScVal(keys.publicKey)]);

// The fee payer is the old admin. Enforce mode checks the actual authorization
// supplied, whereas recording mode only tells us which entries to sign.
export async function checkAction(account, op, execute = false) {
  const unsigned = await transaction(op);
  const recorded = await simulate(unsigned, 'record');
  if (recorded.result.auth.length !== 1)
    throw Error('Expected one authorization');
  const sourceEntry = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: recorded.result.auth[0].rootInvocation,
  });
  const legacy = await transaction(
    Operation.invokeHostFunction({
      func: unsigned.operations[0].func,
      auth: [sourceEntry],
    }),
  );
  const denial = await server.simulateTransaction(legacy, undefined, 'enforce');
  if (
    !rpc.Api.isSimulationError(denial) ||
    !/Auth, InvalidAction|Auth, InvalidInput/.test(denial.error)
  )
    throw Error(
      'Expected an authorization rejection: ' + (denial.error ?? 'accepted'),
    );
  const signed = await authorizeEntry(
    recorded.result.auth[0],
    async (_, payload) => ({
      signatureScVal: nativeToScVal(ml_dsa65.sign(payload, keys.secretKey)),
    }),
    recorded.latestLedger + 60,
    networkPassphrase,
    account,
  );
  const tx = await transaction(
    Operation.invokeHostFunction({
      func: unsigned.operations[0].func,
      auth: [signed],
    }),
  );
  const verified = await simulate(tx, 'enforce');
  const receipt = execute ? await submit('Withdraw 10 XLM', tx, verified) : null;
  return {
    oldAdmin: 'rejected',
    mlDsa65: execute ? 'confirmed' : 'simulated',
    ledger: receipt?.ledger ?? verified.latestLedger,
  };
}
