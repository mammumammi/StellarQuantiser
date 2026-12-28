import { propose } from './migration.js';
import { review } from './verification.js';
import { consult } from './ai.js';

export async function planMigration(source, env) {
  const ai = env.AI_PROVIDER;
  const [targets, checklist] = ai
    ? await Promise.all([
        consult(
          'MIGRATION',
          source,
          'Plan the smallest ML-DSA migration to protect withdrawals. Select the initial actions.',
          env,
        ),
        consult(
          'VERIFICATION',
          source,
          'Independently list every privileged action that should require ML-DSA, including transfers of control.',
          env,
        ),
      ])
    : [['withdraw'], []];
  const initial = propose(source, targets);
  const missing = review(source, initial);
  console.log('Migration draft:', initial);
  if (ai) console.log('Independent AI checklist:', checklist);
  console.log('Policy gaps:', missing);
  const revision =
    ai && missing.length
      ? await consult(
          'MIGRATION',
          source,
          'Revise the plan. Include all missing actions: ' +
            missing.join(', ') +
            '. Independent reviewer checklist: ' +
            checklist.join(', '),
          env,
        )
      : missing;
  const roles = propose(source, revision, initial);
  if (review(source, roles).length) throw Error('Incomplete migration');
  console.log('Policy approved:', roles);
  return { initial, missing, roles, checklist };
}
