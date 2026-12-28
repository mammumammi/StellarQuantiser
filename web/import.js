import { TransactionBuilder } from '@stellar/stellar-sdk';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import {
  requestAccess,
  signTransaction,
  getNetwork,
  isConnected,
} from '@stellar/varial-sdk';
import {
  inspectVault,
  describeFile,
  migrate,
  digest,
  networkPassphrase,
  roles,
} from '../contract.js';

const byId = (id) => document.getElementById(id);
const status = byId('status');
const analysis = byId('analysis');
const controls = byId('import').querySelectorAll('button,input');
let selected;
let reference;
let accountWasm;

async function loadBuild() {
  const [source, vault, account] = await Promise.all(
    ['/source', '/vault.wasm', '/account.wasm'].map(async (path) => {
      const response = await fetch(path);
      if (!response.ok) throw Error('Could not load the reference build.');
      return new Uint8Array(await response.arrayBuffer());
    }),
  );
  reference = {
    source: digest(source),
    vault: digest(vault),
    account: digest(account),
  };
  accountWasm = account;
}

function add(parent, tag, text) {
  const item = document.createElement(tag);
  item.textContent = text;
  parent.append(item);
  return item;
}

function log(text) {
  byId('progress').hidden = false;
  const step = add(byId('timeline'), 'li', text);
  if (/^Transaction [0-9a-f]{64}$/.test(text)) {
    const link = add(step, 'a', ' View receipt ↗');
    link.href = 'https://stellar.expert/explorer/testnet/tx/' + text.slice(12);
    link.target = '_blank';
    link.rel = 'noopener';
  }
}

function render(result) {
  selected = result;
  analysis.replaceChildren();
  add(analysis, 'h3', result.id ? 'Deployed Wasm' : 'Local inspection');
  add(analysis, 'p', result.id || result.name);
  add(analysis, 'code', 'SHA-256 · ' + result.sha);
  add(analysis, 'h3', 'Public functions');
  add(
    analysis,
    'p',
    result.methods.slice(0, 40).join(' · ') || 'No exported functions',
  );
  if (result.signals) {
    add(analysis, 'h3', 'Source indicators');
    add(analysis, 'p', result.signals.join(' · ') || 'No recognized calls');
    add(
      analysis,
      'p',
      'Text matches can include comments. They do not establish runtime behavior.',
    );
  }
  if (!result.supported) {
    status.textContent = 'Manual review required';
    add(analysis, 'h3', 'Unverified permissions');
    if (result.external) {
      add(
        analysis,
        'p',
        'An external reference manages this code. Its interface is available for inspection only.',
      );
      return;
    }
    add(
      analysis,
      'p',
      'The build differs from the supported vault. Confirm how withdrawals and upgrades are authorized before planning any role changes.',
    );
    return;
  }
  if (!result.id) {
    status.textContent = 'Vault template matched';
    add(analysis, 'h3', 'Next step');
    add(
      analysis,
      'p',
      'Enter the deployed ID to independently verify the live Wasm and read both role addresses.',
    );
    return;
  }
  status.textContent = 'Live permissions';
  const classic = roles.filter((role) =>
    result.permissions[role].address.startsWith('G'),
  );
  for (const role of roles) {
    const { address, status } = result.permissions[role];
    add(
      analysis,
      'h3',
      role === 'admin'
        ? 'Withdrawals & admin transfer'
        : 'Upgrades & upgrader transfer',
    );
    add(analysis, 'code', address);
    add(analysis, 'p', status);
    if (classic.includes(role)) {
      add(
        analysis,
        'p',
        role === 'admin'
          ? 'The vault delegates spending to a classic account. Proposed change → require an ML-DSA signature for withdrawals and admin changes.'
          : 'This authority can replace the code governing withdrawals. Proposed change → move upgrade control to the same ML-DSA account.',
      );
    }
  }
  const eligible =
    classic.length &&
    new Set(classic.map((role) => result.permissions[role].address)).size ===
      1 &&
    roles.every(
      (role) =>
        classic.includes(role) ||
        result.permissions[role].status === 'ML-DSA-65 account',
    );
  byId('change').hidden = !eligible;
  if (!eligible && classic.length)
    add(analysis, 'p', 'Split ownership needs manual coordination.');
}

async function perform(action) {
  controls.forEach((control) => (control.disabled = true));
  try {
    await action();
  } catch (error) {
    status.textContent = 'Action stopped';
    log(error.message || 'Unable to complete this request.');
  } finally {
    controls.forEach((control) => (control.disabled = false));
  }
}

function reset() {
  selected = null;
  byId('change').hidden = true;
  byId('key').value = '';
  byId('timeline').replaceChildren();
  byId('progress').hidden = true;
  analysis.replaceChildren();
  status.textContent = 'Inspecting…';
}

byId('contract').oninput = () => {
  reset();
  status.textContent = 'Ready to fetch';
};
byId('lookup').onsubmit = (event) => {
  event.preventDefault();
  perform(async () => {
    reset();
    byId('upload').value = '';
    const id = byId('contract').value.trim();
    log('Looking up ' + id + ' on Stellar Testnet');
    await loadBuild();
    const result = await inspectVault(id, reference);
    render(result);
    log(
      result.supported
        ? 'Verified the vault code and read both role holders.'
        : 'Only public interface information is available for this build.',
    );
  });
};
byId('example').onclick = async () => {
  await perform(async () => {
    const example = await (await fetch('/evidence')).json();
    byId('contract').value = example.vault;
  });
  byId('lookup').requestSubmit();
};
byId('upload').onchange = () =>
  perform(async () => {
    const file = byId('upload').files[0];
    if (!file) return;
    reset();
    byId('contract').value = '';
    if (!/\.(rs|wasm)$/i.test(file.name) || file.size > 2 * 1024 * 1024)
      throw Error('Choose a .rs or .wasm file up to 2 MB.');
    await loadBuild();
    const result = await describeFile(
      new Uint8Array(await file.arrayBuffer()),
      /\.rs$/i.test(file.name),
      reference,
    );
    render({ ...result, name: file.name });
  });

const prefix = 'StellarQuantiser-Testnet-ML-DSA-65:';
byId('backup').onclick = () => {
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([prefix, seed]));
  link.download = 'StellarQuantiser-' + digest(seed).slice(0, 10) + '.sqkey';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
};

async function walletReply(request, timeout = 120000) {
  let timer;
  try {
    return await Promise.race([
      request,
      new Promise((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              Error(
                'Varial did not respond. Check the extension and try again.',
              ),
            ),
          timeout,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

byId('handoff').onclick = () =>
  perform(async () => {
    const file = byId('key').files[0];
    if (
      !file ||
      file.size !== prefix.length + 32 ||
      (await file.slice(0, prefix.length).text()) !== prefix
    )
      throw Error('Select the saved StellarQuantiser Testnet backup first.');
    const seed = new Uint8Array(await file.slice(prefix.length).arrayBuffer());
    const { publicKey, secretKey } = ml_dsa65.keygen(seed);
    seed.fill(0);
    secretKey.fill(0);
    if (!(await walletReply(isConnected(), 4000)).isConnected)
      throw Error('Install or enable the Varial wallet before migrating.');
    const { address: owner, error } = await walletReply(requestAccess());
    if (error || !owner)
      throw Error('Enable Varial and approve wallet connection.');
    if (
      (await walletReply(getNetwork())).networkPassphrase !== networkPassphrase
    )
      throw Error('Switch Varial to Stellar Testnet.');
    log('Connected ' + owner);
    const sign = async (tx) => {
      const signed = await walletReply(
        signTransaction(tx.toXDR(), {
          address: owner,
          networkPassphrase,
        }),
      );
      if (signed.error || !signed.signedTxXdr)
        throw Error(
          'Wallet signature unavailable. Inspect the vault again before retrying.',
        );
      return TransactionBuilder.fromXDR(signed.signedTxXdr, networkPassphrase);
    };
    const after = await migrate({
      id: selected.id,
      reference,
      owner,
      publicKey,
      accountWasm,
      sign,
      log,
    });
    render(after);
    byId('key').value = '';
    log(
      'Re-read the vault. Both roles now point to the verified ML-DSA account.',
    );
  });
