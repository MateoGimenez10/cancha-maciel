import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
vi.mock('../netlify/lib/runtime',async original=>({...await original<typeof import('../netlify/lib/runtime')>(),rpc:vi.fn()}));
import { rpc } from '../netlify/lib/runtime';
import { refundOne } from '../netlify/lib/mercadopago';
const claim={id:'refund',payment_id:'123',amount_cents:500000,idempotency_key:'072ebcb9-f9c9-485d-b82e-f4103eb2b5a6',provider_refund_id:null};
const results:Record<string,unknown>[]=[];
beforeEach(()=>{
  vi.stubEnv('APP_ENV','testing');vi.stubEnv('CONTEXT','dev');vi.stubEnv('SUPABASE_URL','https://testingref.supabase.co');
  vi.stubEnv('MP_ACCESS_TOKEN','TEST-only-fixture');vi.stubEnv('MP_WEBHOOK_SECRET','test-secret');vi.stubEnv('MP_COLLECTOR_ID','123');
  results.length=0;
  vi.mocked(rpc).mockImplementation(async(action,p={})=>{if(action==='refund_claim')return {...claim};if(action==='refund_result')results.push(p);return {};});
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.clearAllMocks();});
const ok=(value:unknown)=>new Response(JSON.stringify(value),{status:200});
describe('adaptador de devoluciones: solo HTTP interceptado',()=>{
  it('un fallo de red conserva la misma clave al reintentar y solo completa tras GET',async()=>{
    const fetch=vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(ok({id:456})).mockResolvedValueOnce(ok({id:456,payment_id:123,amount:5000,status:'approved'}));
    vi.stubGlobal('fetch',fetch);await refundOne('refund');expect(results.at(-1)?.status).toBe('error');
    await refundOne('refund');expect(results.at(-1)?.status).toBe('completed');
    expect(fetch.mock.calls[0][1].headers['X-Idempotency-Key']).toBe(claim.idempotency_key);
    expect(fetch.mock.calls[1][1].headers['X-Idempotency-Key']).toBe(claim.idempotency_key);
    expect(fetch.mock.calls[2][0]).toBe('https://api.mercadopago.com/v1/payments/123/refunds/456');
  });
  it('no anuncia devolución completada si el proveedor todavía la procesa',async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(ok({id:456})).mockResolvedValueOnce(ok({id:456,payment_id:123,amount:5000,status:'pending'}));vi.stubGlobal('fetch',fetch);
    await refundOne('refund');expect(results.at(-1)?.status).toBe('processing');
  });
  it('no confía en el estado del POST si el GET no lo confirma',async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(ok({id:456,status:'approved'})).mockResolvedValueOnce(ok({id:456,payment_id:123,amount:5000,status:'rejected'}));vi.stubGlobal('fetch',fetch);
    await refundOne('refund');expect(results.at(-1)?.status).toBe('error');
  });
  it('rechaza una devolución con otro importe o pago',async()=>{
    const fetch=vi.fn().mockResolvedValueOnce(ok({id:456})).mockResolvedValueOnce(ok({id:456,payment_id:999,amount:1,status:'approved'}));vi.stubGlobal('fetch',fetch);
    await refundOne('refund');expect(results.at(-1)?.status).toBe('error');
  });
});
