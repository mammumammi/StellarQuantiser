import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { plan } from './plan.js';
import { runDemo } from './run-demo.js';

function save(file, data) {
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

const report = await runDemo(
  await plan(),
  (name) => readFileSync('target/wasm32v1-none/release/' + name + '.wasm'),
  (handoff) => {
    mkdirSync('run', { recursive: true });
    save('run/' + handoff.vault + '.plan.json', handoff);
  },
);
save('run/' + report.vault + '.json', report);
