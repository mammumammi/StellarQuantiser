import { readFileSync } from 'node:fs';
import { planMigration } from './planning.js';

export const plan = () =>
  planMigration(readFileSync('vault/src/lib.rs', 'utf8'), process.env);

if (import.meta.main) await plan();
