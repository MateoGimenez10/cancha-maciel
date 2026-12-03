import type { Config, Context } from '@netlify/functions';
import { maintenance } from '../lib/mercadopago';
import { withDeployment } from '../lib/runtime';
export default async (request:Request,context:Context) => withDeployment(context,request.url,async()=>{
  try { await maintenance(true); }
  catch { console.error('scheduled_reconciliation_failed'); throw new Error('RECONCILIATION_FAILED'); }
});
export const config:Config={schedule:'* * * * *'};

