const find = (selector) => document.querySelector(selector);
const state = find('#state');
const logs = find('#logs');
const mode = find('#mode');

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

function render(report) {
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
    '#workspace button,#workspace select',
  );
  controls.forEach((control) => (control.disabled = true));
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
          render(event.report);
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
render(await (await fetch('/evidence')).json());
