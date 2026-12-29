const find = (selector) => document.querySelector(selector);
const state = find('#state');
const logs = find('#logs');
const mode = find('#mode');
let activeReport;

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

const { provider, hosted } = await (await fetch('/config')).json();
const hostedJob = hosted && (await import('/hosted.js')).requestJob;

async function run(job) {
  const controls = document.querySelectorAll(
    '#workspace button,#workspace select,#import button,#import input',
  );
  controls.forEach((control) => (control.disabled = true));
  find('#plan-recap').hidden = true;
  find('#intro').hidden = true;
  logs.hidden = false;
  logs.textContent = '';
  state.textContent = job === 'demo' ? 'Running on Testnet' : 'Planning';
  try {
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
          logs.textContent += event.line + '\n';
          logs.scrollTop = logs.scrollHeight;
        }
        if (event.report) {
          render(event.report, mode.value === '1');
          find('#caption').textContent =
            'Latest run · ' + mode.selectedOptions[0].textContent;
          const download = find('#download');
          URL.revokeObjectURL(download.href);
          download.href = URL.createObjectURL(
            new Blob([JSON.stringify(event.report, null, 2)], {
              type: 'application/json',
            }),
          );
        }
        if (event.done) {
          state.textContent = event.report
            ? 'Verified · see evidence below'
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
    state.textContent = 'Run interrupted';
    logs.textContent += error.message;
    logs.scrollTop = logs.scrollHeight;
  } finally {
    controls.forEach((control) => (control.disabled = false));
  }
}

for (const button of document.querySelectorAll('button[data-mode]'))
  button.onclick = () => run(button.dataset.mode);

if (provider) {
  find('#ai').disabled = false;
  find('#ai').textContent = 'AI · ' + provider;
}
const recorded = await (await fetch('/evidence')).json();
if (!activeReport) render(recorded);
