import { runDemo } from '../run-demo.js';

console.log = (...args) =>
  self.postMessage({
    line: args
      .map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg)))
      .join(' '),
  });

self.onmessage = async ({ data: proposal }) => {
  try {
    const report = await runDemo(proposal, async (name) => {
      const response = await fetch('/' + name + '.wasm');
      if (!response.ok) throw Error('Could not load ' + name + ' Wasm.');
      return new Uint8Array(await response.arrayBuffer());
    });
    self.postMessage({ done: true, report });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
