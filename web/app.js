const find = (selector) => document.querySelector(selector);
const state = find('#state');
const logs = find('#logs');
const mode = find('#mode');
let activeReport;
const steps = [...document.querySelectorAll('#steps li')];
let currentStep;

function advance(name) {
  const next = steps.find((step) => step.dataset.step === name);
  if (!next) return;
  if (currentStep) currentStep.dataset.state = 'complete';
  currentStep = next;
  next.dataset.state = 'current';
  state.textContent = next.textContent;
  showGuide(find('#run-guide'), name);
}

async function summarize(report, useAI) {
  activeReport = report;
  const title = find('#recap-title');
  const text = find('#recap-text');
  const { before, after, final } = report.balancesXLM;
  const { checks, proposal } = report;
  const withdrawal = checks.withdraw;
  const passed = ['set_admin', 'set_upgrader', 'upgrade', 'withdraw'].every(
    (action) =>
      checks[action]?.oldAdmin === 'rejected' &&
      checks[action]?.mlDsa65 ===
        (action === 'withdraw' ? 'confirmed' : 'simulated'),
  );
  title.textContent = 'Run summary';
  text.textContent =
    'The vault held ' +
    before +
    ' XLM before the handoff, ' +
    after +
    ' XLM immediately after and ' +
    final +
    ' XLM after the payout.';
  if (!passed || before !== 100 || after !== 100 || final !== 90) return;
  text.textContent =
    'The vault kept all 100 XLM while spending and upgrade control moved to the new account. The old key alone failed all four simulations. A 10 XLM withdrawal approved by the new account left 90 XLM.';
  if (!useAI) return;
  title.textContent = 'Writing AI recap…';
  const draft = proposal.missing.length ? proposal.initial[0] : 'complete';
  try {
    const response = await fetch('/plan?draft=' + draft, {
      method: 'POST',
      headers: { 'X-SQ-Run': '1' },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw Error();
    const { summary } = await response.json();
    if (activeReport !== report) return;
    title.textContent = 'AI recap · withdrawal ledger ' + withdrawal.ledger;
    text.textContent = summary;
    if (latest?.report === report) {
      latest.summary = summary;
      saveLatest();
    }
  } catch {
    if (activeReport === report)
      title.textContent = 'Run summary · AI recap unavailable';
  }
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function link(label, value, type) {
  const row = element('div', label);
  row.className = 'row';
  const anchor = element('a', value + ' ↗');
  anchor.href = 'https://stellar.expert/explorer/testnet/' + type + '/' + value;
  anchor.target = '_blank';
  anchor.rel = 'noopener';
  row.append(anchor);
  return row;
}

function render(report, useAI = false) {
  find('#ids').dataset.vault = report.vault;
  find('#ids').dataset.account = report.account;
  find('#comparison').replaceChildren();
  summarize(report, useAI);
  const { before, after, final } = report.balancesXLM;
  const metrics = [
    ['Before', before],
    ['After handoff', after],
    ['After payout', final],
  ];
  find('#balances').replaceChildren(
    ...metrics.map(([label, value]) => {
      const box = element('div', label);
      box.prepend(element('strong', value + ' XLM'));
      return box;
    }),
  );
  find('#ids').replaceChildren(
    link('Vault', report.vault, 'contract'),
    link('Account', report.account, 'contract'),
  );
  find('tbody').replaceChildren(
    ...Object.entries(report.checks).map(([action, result]) => {
      const row = element('tr', '');
      row.append(
        ...[action, result.oldAdmin, result.mlDsa65].map((value) =>
          element('td', value),
        ),
      );
      return row;
    }),
  );
  find('#receipts').replaceChildren(
    ...report.transactions.map((tx) => link(tx.label, tx.hash, 'tx')),
  );
}

async function configuration() {
  const response = await fetch('/config', {
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error('Unable to load migration settings.');
  const config = await response.json();
  if (config.provider) {
    find('#ai').disabled = false;
    find('#ai').textContent = 'AI · ' + config.provider;
  }
  const availability = config.provider
    ? 'AI planning is available here via ' + config.provider + '.'
    : 'AI is unavailable here. Rule-based planning is available.';
  find('#ai-status').textContent = find('#available-mode').textContent =
    availability;
  return config;
}
function getSettings() {
  return configuration().catch(() => {
    find('#ai-status').textContent = find('#available-mode').textContent =
      'Could not check AI availability. Check your connection.';
    return null;
  });
}
let settings = getSettings();
let guideRequest;
function showGuide(node, key) {
  node.dataset.stage = key;
  node.hidden = true;
  if (!key) return;
  guideRequest ??= settings
    .then(async (config) => {
      if (!config?.provider) return;
      const response = await fetch('/plan?draft=guide', {
        method: 'POST',
        headers: { 'X-SQ-Run': '1' },
        signal: AbortSignal.timeout(30000),
      });
      if (response.ok) return (await response.json()).summary;
    })
    .catch(() => null);
  guideRequest.then((guide) => {
    if (!guide) guideRequest = undefined;
    if (node.dataset.stage !== key || !guide?.[key]) return;
    node.textContent = 'AI guide · ' + guide[key];
    node.hidden = false;
  });
}
document.addEventListener('vault-stage', (event) =>
  showGuide(event.target, event.detail),
);

const actions = {
  set_admin: 'Change admin',
  upgrade: 'Replace code',
  set_upgrader: 'Change upgrader',
  withdraw: 'Withdraw 10 XLM',
};

function resetChecks() {
  const grid = find('#attempts');
  const header = element('div', '');
  header.append(
    ...['Permission', 'Old key alone', 'ML-DSA'].map((label) =>
      element('span', label),
    ),
  );
  grid.replaceChildren(header);
  for (const [method, label] of Object.entries(actions)) {
    const row = element('div', '');
    row.id = 'attempt-' + method;
    row.append(
      element('span', label),
      element('span', 'Waiting'),
      element('span', 'Waiting'),
    );
    grid.append(row);
  }
}

function showCheck(line) {
  const [, method, result] = line.split(' ');
  if (!Object.hasOwn(actions, method)) return;
  const [, oldKey, newKey] = find('#attempt-' + method).children;
  if (result === 'testing') {
    oldKey.textContent = 'Testing…';
    oldKey.dataset.running = '';
  } else if (result === 'rejected') {
    oldKey.textContent = 'Rejected';
    delete oldKey.dataset.running;
    oldKey.dataset.verified = '';
    newKey.textContent = 'Testing…';
    newKey.dataset.running = '';
  } else if (result === 'confirmed' || result === 'simulated') {
    newKey.textContent = result === 'confirmed' ? 'Confirmed' : 'Simulated';
    delete newKey.dataset.running;
    newKey.dataset.verified = '';
  }
}

function displayRun(report, label, useAI) {
  render(report, useAI);
  find('#caption').textContent = 'Your latest Testnet run · ' + label;
  const download = find('#download');
  if (download.href) URL.revokeObjectURL(download.href);
  download.hidden = false;
  download.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
  );
}

// Preserve the last completed public Testnet run across explorer navigation.
// Wallet backups and contract inspections never enter this record.
let latest;
function saveLatest() {
  try {
    sessionStorage.setItem('sq-latest', JSON.stringify(latest));
  } catch {
    // Storage can be disabled in private browsing.
  }
}

function restoreRun(saved) {
  const { report, label, summary, log } = saved;
  displayRun(report, label, false);
  if (summary) {
    find('#recap-title').textContent =
      'AI recap · withdrawal ledger ' + report.checks.withdraw.ledger;
    find('#recap-text').textContent = summary;
  }
  if (log) {
    logs.textContent = log;
    find('#log-panel').hidden = false;
  }
  state.textContent = 'Last completed run · ' + label;
  find('#intro').hidden = true;
  find('#challenge').hidden = false;
  resetChecks();
  for (const [method, check] of Object.entries(report.checks)) {
    showCheck('Authorization: ' + method + ' ' + check.oldAdmin);
    showCheck('Authorization: ' + method + ' ' + check.mlDsa65);
  }
  window.addEventListener(
    'pageshow',
    () => {
      if (location.hash === '#proof')
        requestAnimationFrame(() =>
          find('#proof').scrollIntoView({ behavior: 'instant' }),
        );
    },
    { once: true },
  );
}

try {
  latest = JSON.parse(sessionStorage.getItem('sq-latest'));
  if (latest?.report) restoreRun(latest);
} catch {
  // The recorded report remains available without tab storage.
}

async function run(job) {
  const controls = document.querySelectorAll(
    '#workspace button,#workspace select,#import button,#import input',
  );
  controls.forEach((control) => (control.disabled = true));
  find('#plan-recap').hidden = true;
  find('#intro').hidden = true;
  find('#steps').hidden = false;
  currentStep = null;
  for (const step of steps) {
    step.hidden = job === 'plan' && step.dataset.step !== 'plan';
    delete step.dataset.state;
  }
  find('#failure').hidden = true;
  find('#log-panel').hidden = false;
  logs.textContent = '';
  find('#challenge').hidden = job !== 'demo';
  resetChecks();
  advance('plan');
  try {
    if (!(await settings)) settings = getSettings();
    const config = await settings;
    if (!config)
      throw Error(
        'Could not reach the planning service. Check your connection.',
      );
    const hosted = config.hosted;
    const hostedJob = hosted && (await import('/hosted.js')).requestJob;
    const response = hosted
      ? await hostedJob(job, mode.value === '1')
      : await fetch('/' + job + '?ai=' + mode.value, {
          method: 'POST',
          headers: { 'X-SQ-Run': '1' },
        });
    if (!response.ok) throw Error(await response.text());
    let buffer = '';
    for await (const chunk of response.body.pipeThrough(
      new TextDecoderStream(),
    )) {
      const lines = (buffer + chunk).split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.error) throw Error(event.error);
        if (event.line) {
          if (job === 'demo' && event.line.startsWith('Step: '))
            advance(event.line.slice(6));
          if (event.line.startsWith('Authorization: ')) showCheck(event.line);
          logs.textContent += event.line + '\n';
          logs.scrollTop = logs.scrollHeight;
        }
        if (event.report) {
          const label = mode.selectedOptions[0].textContent;
          displayRun(event.report, label, mode.value === '1');
          latest = { report: event.report, label, log: logs.textContent };
          saveLatest();
        }
        if (event.done) {
          if (job === 'demo' && !event.report)
            throw Error('Testnet report missing.');
          showGuide(find('#run-guide'), '');
          currentStep.dataset.state = 'complete';
          state.textContent = event.report
            ? 'Success · Testnet checks passed'
            : 'Plan approved';
          if (event.report) {
            history.replaceState(null, '', '#proof');
            find('#proof').focus({ preventScroll: true });
            requestAnimationFrame(() =>
              find('#proof').scrollIntoView({ behavior: 'instant' }),
            );
          } else {
            const recap = find('#plan-recap');
            recap.textContent =
              'The plan covers spending and code changes. No funds moved. Choose Run on Testnet to create a fresh vault and test both permissions.';
            recap.hidden = false;
          }
          return;
        }
      }
    }
    throw Error('Connection closed before completion.');
  } catch (error) {
    showGuide(find('#run-guide'), '');
    for (const cell of document.querySelectorAll('#attempts [data-running]')) {
      cell.textContent = 'Inconclusive';
      delete cell.dataset.running;
    }
    for (const cell of document.querySelectorAll('#attempts span'))
      if (cell.textContent === 'Waiting') cell.textContent = 'Not run';
    currentStep.dataset.state = 'failed';
    state.textContent = 'Stopped · ' + currentStep.textContent;
    const message =
      /failed to fetch|networkerror|load failed|connection closed/i.test(
        error.message,
      )
        ? 'Connection interrupted. Check your internet connection and retry.'
        : error.message;
    find('#failure p').textContent =
      message +
      (job === 'demo'
        ? ' A retry starts a fresh vault. Results below are from the last successful run.'
        : '');
    find('#failure').hidden = false;
    find('#retry').textContent =
      job === 'demo' ? 'Retry with a fresh vault' : 'Retry plan';
    find('#retry').onclick = () => run(job);
    logs.textContent += error.message;
    logs.scrollTop = logs.scrollHeight;
  } finally {
    controls.forEach((control) => (control.disabled = false));
  }
}

for (const button of document.querySelectorAll('button[data-mode]'))
  button.onclick = () => run(button.dataset.mode);
