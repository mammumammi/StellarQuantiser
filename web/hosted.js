export async function requestJob(job, ai) {
  const response = await fetch(ai ? '/plan?ai=1' : '/plan', {
    method: 'POST',
    headers: { 'X-SQ-Run': '1' },
  });
  if (!response.ok)
    throw Error(
      ai
        ? 'OpenRouter could not complete the plan. Retry or select rule-based mode.'
        : 'The planning service is unavailable.',
    );
  const plan = await response.json();
  let worker;
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        const send = (data) =>
          controller.enqueue(encoder.encode(JSON.stringify(data) + '\n'));
        send({ line: 'Migration draft: ' + plan.initial.join(', ') });
        if (ai)
          send({
            line: 'Independent AI checklist: ' + plan.checklist.join(', '),
          });
        send({ line: 'Policy gaps: ' + (plan.missing.join(', ') || 'None') });
        send({ line: 'Policy approved: ' + plan.roles.join(', ') });
        if (job === 'plan') {
          send({ done: true });
          controller.close();
          return;
        }
        worker = new Worker('/worker.js', { type: 'module' });
        worker.onmessage = ({ data }) => {
          send(data);
          if (data.done || data.error) {
            worker.terminate();
            controller.close();
          }
        };
        worker.onerror = (event) => {
          worker.terminate();
          controller.error(Error(event.message || 'Testnet job stopped.'));
        };
        worker.postMessage(plan);
      },
      cancel() {
        worker?.terminate();
      },
    }),
  );
}
