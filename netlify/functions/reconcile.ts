import type { Config } from '@netlify/functions';
import { maintenance } from '../lib/mercadopago';
export default async () => {
  try { await maintenance(true); }
  catch { console.error('scheduled_reconciliation_failed'); throw new Error('RECONCILIATION_FAILED'); }
};
export const config:Config={schedule:'* * * * *'};

