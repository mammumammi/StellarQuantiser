import { TransactionBuilder } from '@stellar/stellar-sdk';
import { compareReport, coverage, inventory } from '../inventory.js';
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
const controls = document.querySelectorAll(
  '#import button,#import input,#workspace input,#workspace button,#mode',
);
const message = byId('lookup-message');
const evidence = byId('inspection-data');
let selected;
let reference;
let accountWasm;

function showWorkspace(imported) {
  byId('workspace-title').textContent = imported
    ? 'Contract review'
    : 'Migrate to PQC';
  byId('inspection').hidden = !imported;
  byId('inspection-proof').hidden = !imported;
  byId('demo').hidden = imported;
  byId('demo-proof').hidden = imported;
  byId('show-demo').setAttribute('aria-pressed', String(!imported));
  byId('show-import').setAttribute('aria-pressed', String(imported));
}

byId('show-import').onclick = () => showWorkspace(true);
byId('show-demo').onclick = () => showWorkspace(false);
for (const link of document.querySelectorAll('a[href="#workspace"]'))
  link.onclick = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    if (!byId('show-demo').disabled) showWorkspace(false);
    openWorkspace(true);
  };

function explain(result) {
  if (!result.permissions) {
    if (result.supported)
      return 'This file matches the supported vault. Fetch its deployed address to check who can spend funds or change the code.';
    return 'The interface alone cannot tell us which keys are required. Review the authorization checks and role storage in the original source before making a change.';
  }
  const { admin, upgrader } = result.permissions;
  const protectedRoles = roles.filter(
    (role) => result.permissions[role].algorithm === 'ML-DSA-65',
  );
  if (protectedRoles.length === 2)
    return admin.keyFingerprint === upgrader.keyFingerprint
      ? 'One ML-DSA key controls spending and code changes. Losing that key could block both actions.'
      : 'Spending and code changes require separate ML-DSA keys.';
  if (protectedRoles.length)
    return protectedRoles[0] === 'admin'
      ? 'Spending requires ML-DSA. The upgrader can still replace those spending rules, and its signing requirements need review.'
      : 'Upgrades require ML-DSA. The account that controls withdrawals and admin changes still needs review.';
  return 'We could not verify an ML-DSA requirement for either role. Check who can spend funds and who can replace the code before handing over control.';
}

function guide(key, id = 'inspection-guide') {
  byId(id).dispatchEvent(
    new CustomEvent('vault-stage', { bubbles: true, detail: key }),
  );
}

function showInventory(parent, result) {
  const count = coverage(result);
  add(
    parent,
    'h3',
    count
      ? count.verified + ' of ' + count.total + ' actions require ML-DSA-65'
      : 'Live signature requirements unknown',
  );
  add(
    parent,
    'p',
    count
      ? 'Based on the vault and signer code for withdrawals, upgrades and both role transfers. Transaction fees are outside this check.'
      : 'The inventory lists available evidence. Only a matching deployed vault can establish role coverage.',
  );
  const link = add(parent, 'a', 'Download crypto inventory · CycloneDX 1.6 ↓');
  link.className = 'link';
  link.download = 'stellar-' + result.sha.slice(0, 12) + '.cdx.json';
  link.href =
    'data:application/json;charset=utf-8,' +
    encodeURIComponent(JSON.stringify(inventory(result), null, 2));
}

function showInspection(result) {
  guide('', 'lookup-guide');
  let stage = result.id ? 'permissions' : 'matched';
  if (!result.supported) stage = 'manual';
  else if (
    result.permissions &&
    roles.every(
      (role) => result.permissions[role].status === 'ML-DSA-65 account',
    )
  )
    stage = 'protected';
  guide(stage);
  byId('show-import').hidden = false;
  showWorkspace(true);
  message.textContent = '';
  byId('file-actions').hidden = Boolean(result.id);
  byId('matched-build').hidden = !result.supported;
  byId('insight').textContent = explain(result);
  evidence.replaceChildren();
  showInventory(evidence, result);
  add(
    evidence,
    'h3',
    result.id ? 'Live Testnet snapshot' : 'Local file snapshot',
  );
  if (result.id) {
    const link = add(evidence, 'a', result.id + ' ↗');
    link.className = 'link';
    link.target = '_blank';
    link.rel = 'noopener';
    link.href = 'https://stellar.expert/explorer/testnet/contract/' + result.id;
  } else add(evidence, 'p', result.name);
  add(
    evidence,
    'p',
    result.methods.length +
      ' public functions · ' +
      (result.supported ? 'Supported vault build' : 'Manual review required'),
  );
  add(evidence, 'code', 'SHA-256 · ' + result.sha);
  if (result.permissions) {
    for (const role of roles) {
      const { address, status } = result.permissions[role];
      add(evidence, 'p', role + ' · ' + status);
      add(evidence, 'code', address);
      if (result.permissions[role].keyFingerprint)
        add(
          evidence,
          'p',
          'Public key SHA-256 · ' + result.permissions[role].keyFingerprint,
        );
    }
  }
  appendReceipts();
  openWorkspace();
}

function appendReceipts() {
  for (const link of byId('timeline').querySelectorAll('a')) {
    const copy = link.cloneNode(true);
    copy.className = 'link';
    copy.textContent = 'Transaction ' + link.href.split('/').pop() + ' ↗';
    add(evidence, 'p', '').append(copy);
  }
}

function openWorkspace(fromLink = false) {
  const workspace = byId('workspace');
  if (location.hash !== '#workspace') {
    if (fromLink) history.pushState(null, '', '#workspace');
    else history.replaceState(null, '', '#workspace');
  }
  workspace.focus({ preventScroll: true });
  requestAnimationFrame(() =>
    workspace.scrollIntoView({ behavior: 'instant' }),
  );
}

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
  if (text.startsWith('Approve deployment')) guide('account');
  for (const role of roles)
    if (text.startsWith('Approve ' + role + ':')) guide('set_' + role);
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
  showInspection(result);
  analysis.replaceChildren();
  add(analysis, 'h3', result.id ? 'Deployed Wasm' : 'Local inspection');
  add(analysis, 'p', result.id || result.name);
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

async function perform(action, onError) {
  controls.forEach((control) => (control.disabled = true));
  try {
    await action();
  } catch (error) {
    if (onError) return onError(error);
    guide('', 'lookup-guide');
    status.textContent = 'Action stopped';
    if (!selected)
      message.textContent = error.message || 'Unable to inspect this contract.';
    log(error.message || 'Unable to complete this request.');
  } finally {
    controls.forEach((control) => (control.disabled = false));
  }
}

function reset() {
  guide('', 'lookup-guide');
  guide('');
  selected = null;
  showWorkspace(false);
  byId('show-import').hidden = true;
  byId('upload-message').textContent = '';
  message.textContent = 'Inspecting…';
  byId('change').hidden = true;
  byId('key').value = '';
  byId('timeline').replaceChildren();
  byId('progress').hidden = true;
  analysis.replaceChildren();
  status.textContent = 'Inspecting…';
}

byId('contract').oninput = () => {
  reset();
  message.textContent = '';
  status.textContent = 'Ready to fetch';
};
byId('lookup').onsubmit = (event) => {
  event.preventDefault();
  perform(async () => {
    reset();
    byId('upload').value = '';
    const id = byId('contract').value.trim();
    guide('lookup', 'lookup-guide');
    log('Looking up ' + id + ' on Stellar Testnet');
    await loadBuild();
    const result = await inspectVault(id, reference);
    log('Wasm SHA-256 · ' + result.sha);
    log('Exports · ' + result.methods.join(', '));
    render(result);
    log(
      result.supported
        ? 'Verified the vault code and read both role holders.'
        : 'Only public interface information is available for this build.',
    );
  });
};
byId('classic-example').onclick = () => {
  byId('contract').value =
    'CBPKDE2K5JLJ7EH2LW7QRTOUV5BIQVIPAJCR6PE26XDONZELXLHMCXUG';
  byId('lookup').requestSubmit();
};
byId('example').onclick = async () => {
  await perform(async () => {
    reset();
    const example = await (await fetch('/evidence')).json();
    byId('contract').value = example.vault;
  });
  if (message.textContent === 'Inspecting…') byId('lookup').requestSubmit();
};
byId('recheck').onclick = async (event) => {
  const button = event.currentTarget;
  const panel = byId('comparison');
  // A new demo may finish while the RPC request is in flight.
  const output = document.createElement('div');
  panel.replaceChildren(output);
  output.textContent = 'Reading current Testnet permissions…';
  button.disabled = true;
  try {
    const ids = byId('ids').dataset;
    const report = ids.vault
      ? { ...ids }
      : await (await fetch('/evidence')).json();
    await loadBuild();
    const snapshot = await inspectVault(report.vault, reference);
    output.replaceChildren();
    add(output, 'p', compareReport(snapshot, report));
    for (const [role, signer] of Object.entries(snapshot.permissions ?? {}))
      add(output, 'p', role + ' · ' + signer.address + ' · ' + signer.status);
    showInventory(output, snapshot);
  } catch {
    output.textContent =
      'Inconclusive. Check your connection and retry. If the vault expired, run a fresh Testnet demo.';
  } finally {
    button.disabled = false;
  }
};
const upload = byId('upload');
byId('choose-vault').onclick = () => upload.click();
upload.onchange = async () => {
  const file = upload.files[0];
  if (!file) return;
  upload.value = '';
  reset();
  byId('contract').value = '';
  const feedback = byId('upload-message');
  feedback.textContent = message.textContent = 'Inspecting…';
  await perform(
    async () => {
      if (!/\.(rs|wasm)$/i.test(file.name) || file.size > 2 * 1024 * 1024)
        throw Error('Choose a .rs or .wasm file up to 2 MB.');
      guide('file', 'lookup-guide');
      await loadBuild();
      const result = await describeFile(
        new Uint8Array(await file.arrayBuffer()),
        /\.rs$/i.test(file.name),
        reference,
      );
      render({ ...result, name: file.name });
      log('Local inspection · ' + file.name + ' · ' + file.size + ' bytes');
      log('SHA-256 · ' + result.sha);
      log('Functions · ' + result.methods.slice(0, 40).join(', '));
      log(
        result.supported
          ? 'Reference build matched.'
          : 'Manual review required.',
      );
    },
    (error) => {
      guide('', 'lookup-guide');
      feedback.textContent = message.textContent =
        error instanceof WebAssembly.CompileError
          ? 'Invalid Wasm. Choose a compiled Stellar contract.'
          : error.message || 'Unable to inspect this file.';
    },
  );
};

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
    let after;
    try {
      after = await migrate({
        id: selected.id,
        reference,
        owner,
        publicKey,
        accountWasm,
        sign,
        log,
      });
    } catch (error) {
      // Each role settles independently, even if a later signature is declined.
      try {
        render(await inspectVault(selected.id, reference));
      } catch {
        const warning =
          'Could not refresh permissions. Fetch the vault again before retrying.';
        byId('change').hidden = true;
        byId('insight').textContent = warning;
        analysis.replaceChildren();
        evidence.replaceChildren();
        add(evidence, 'h3', selected.id);
        add(evidence, 'p', warning);
        appendReceipts();
      }
      throw error;
    }
    render(after);
    byId('key').value = '';
    log(
      'Re-read the vault. Both roles now point to the verified ML-DSA account.',
    );
  });
