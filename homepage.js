import { readFileSync } from 'node:fs';

// Render the bundled Testnet report before sending HTML, even without JavaScript.
export function homepage() {
  const report = JSON.parse(readFileSync('testnet-evidence.json', 'utf8'));
  const { before, after, final } = report.balancesXLM;
  const balances = [
    [before, 'Before'],
    [after, 'After handoff'],
    [final, 'After payout'],
  ]
    .map(
      ([amount, label]) =>
        '<div><strong>' + amount + ' XLM</strong>' + label + '</div>',
    )
    .join('');
  const rows = Object.entries(report.checks)
    .map(
      ([action, check]) =>
        '<tr><td>' +
        action +
        '</td><td>' +
        check.oldAdmin +
        '</td><td>' +
        check.mlDsa65 +
        '</td></tr>',
    )
    .join('');
  function link(label, type, id) {
    return (
      '<div class="row">' +
      label +
      '<a target="_blank" rel="noopener" href="https://stellar.expert/explorer/testnet/' +
      type +
      '/' +
      id +
      '">' +
      id +
      ' ↗</a></div>'
    );
  }
  return readFileSync('web/index.html', 'utf8')
    .replace('<!-- example-id -->', report.vault)
    .replace('<!-- balances -->', balances)
    .replace(
      '<!-- contracts -->',
      link('Vault', 'contract', report.vault) +
        link('Account', 'contract', report.account),
    )
    .replace('<!-- checks -->', rows)
    .replace(
      '<!-- receipts -->',
      report.transactions.map((tx) => link(tx.label, 'tx', tx.hash)).join(''),
    );
}
