import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { AppError, config, database, requirePayments, rpc } from './runtime';
import type { Reservation } from '../../src/lib/types';
import { courtName, hourLabel } from '../../src/lib/domain';

const PaymentSchema=z.object({
  id:z.union([z.number(),z.string()]), status:z.string(), transaction_amount:z.number(),
  currency_id:z.string(), external_reference:z.string(), collector_id:z.union([z.number(),z.string()]),
  live_mode:z.boolean(), date_last_updated:z.string(),
  metadata:z.object({reservation_id:z.string(),environment:z.string()}).passthrough(),
}).passthrough();
export type ProviderPayment=z.infer<typeof PaymentSchema>;
export function validSignature(signature:string|null,requestId:string|null,dataId:string|null,secret:string,now=Date.now()) {
  if(!signature || !requestId || !dataId || !secret || !/^[a-zA-Z0-9-]{1,100}$/.test(requestId)) return false;
  if(!/^[a-zA-Z0-9-]{1,100}$/.test(dataId)) return false;
  const parts=Object.fromEntries(signature.split(',').map(p=>p.trim().split('=')));
  if(!/^\d{10,13}$/.test(parts.ts||'') || !/^[a-f0-9]{64}$/i.test(parts.v1||'')) return false;
  const timestamp=Number(parts.ts)*(parts.ts.length===10?1000:1);
  if(Math.abs(now-timestamp)>5*60_000) return false;
  const manifest='id:'+dataId.toLowerCase()+';request-id:'+requestId+';ts:'+parts.ts+';';
  const expected=createHmac('sha256',secret).update(manifest).digest();
  return timingSafeEqual(expected,Buffer.from(parts.v1,'hex'));
}
export async function mp<T=any>(path:string,options:RequestInit={},key?:string):Promise<T> {
  const c=requirePayments();
  const response=await fetch('https://api.mercadopago.com'+path,{
    ...options, headers:{Authorization:'Bearer '+c.mpToken,'Content-Type':'application/json',...(key?{'X-Idempotency-Key':key}:{}),...options.headers},
    signal:AbortSignal.timeout(6500),
  });
  if(!response.ok) throw new AppError(502,'Mercado Pago no respondió correctamente. Reintentaremos la verificación.','PAYMENT_PROVIDER_UNAVAILABLE');
  return response.json() as Promise<T>;
}
export function verifyPayment(raw:unknown,reservation:Pick<Reservation,'id'|'deposit_cents'|'court_id'>,c=config()) {
  const payment=PaymentSchema.parse(raw);
  if(payment.currency_id!=='ARS' || Math.round(payment.transaction_amount*100)!==reservation.deposit_cents ||
    payment.transaction_amount!==reservation.deposit_cents/100 ||
    payment.external_reference!==reservation.id || payment.metadata.reservation_id!==reservation.id ||
    String(payment.collector_id)!==c.collectorId || payment.metadata.environment!==c.environment ||
    (payment.metadata.court_id!==undefined && Number(payment.metadata.court_id)!==(reservation.court_id??5)) ||
    payment.live_mode!==c.production || !Number.isFinite(Date.parse(payment.date_last_updated))) {
    throw new AppError(422,'El pago necesita una revisión del administrador.','PAYMENT_MISMATCH');
  }
  return payment;
}
export async function reconcilePayment(id:string) {
  if(!/^\d{1,30}$/.test(id)) throw new AppError(400,'Identificador de pago inválido.','INVALID_PAYMENT_ID');
  const raw=await mp('/v1/payments/'+id);
  const parsed=PaymentSchema.safeParse(raw);
  if(!parsed.success || !z.uuid().safeParse(parsed.data.external_reference).success) throw new AppError(422,'El pago no corresponde a una reserva válida.','PAYMENT_MISMATCH');
  const lookup=await database().from('cm_reservations').select('id,deposit_cents,court_id').eq('id',parsed.data.external_reference).maybeSingle();
  if(lookup.error || !lookup.data) throw new AppError(404,'No encontramos la reserva asociada.','NOT_FOUND');
  const db={reservation:lookup.data};
  let payment:ProviderPayment;
  try { payment=verifyPayment(raw,db.reservation); }
  catch(error) {
    await rpc('incident',{id:db.reservation.id,kind:'invalid_payment',reference:id,message:'Pago recibido con datos que no coinciden con la reserva. Revisar importe, moneda, cuenta y ambiente.'});
    throw error;
  }
  await rpc('payment_event',{
    reservation_id:db.reservation.id,provider_id:String(payment.id),status:payment.status,
    amount_cents:Math.round(payment.transaction_amount*100),updated_at:payment.date_last_updated,
  });
}
export function preferenceBody(r:Reservation,token:string,c=config()) {
  const url=c.appUrl+'/reserva#'+token;
  return {
    items:[{id:r.id,title:'Seña · Cancha YPF · '+courtName(r.court_id)+' · '+r.day+' '+hourLabel(r.hour),quantity:1,currency_id:'ARS',unit_price:r.deposit_cents/100}],
    external_reference:r.id,metadata:{reservation_id:r.id,court_id:r.court_id??5,environment:c.environment},
    notification_url:c.appUrl+'/api/webhook',
    back_urls:{success:url,pending:url,failure:url},auto_return:'approved',
    expires:true,expiration_date_from:r.created_at,expiration_date_to:r.expires_at,
    payment_methods:{excluded_payment_types:[{id:'ticket'},{id:'atm'},{id:'bank_transfer'}],installments:1},
    statement_descriptor:'CANCHA YPF',
  };
}
export async function checkout(token:string,tokenHash:string) {
  requirePayments();
  const lease=randomUUID();
  const claim=await rpc<{url?:string;reservation?:Reservation}>('checkout_claim',{token_hash:tokenHash,lease_id:lease});
  if(claim.url) return claim.url;
  const r=claim.reservation!;
  const response=await mp<{id:string;init_point:string;sandbox_init_point:string}>('/checkout/preferences',{
    method:'POST',body:JSON.stringify(preferenceBody(r,token)),
  },r.id);
  const url=config().production?response.init_point:response.sandbox_init_point;
  if(!url || !/^https:\/\/(?:www\.)?(?:sandbox\.)?mercadopago\.com(?:\.ar)?\//.test(url)) throw new AppError(502,'No pudimos preparar el checkout. Reintentá.','INVALID_CHECKOUT');
  await rpc('checkout_save',{id:r.id,lease_id:lease,preference_id:response.id,url});
  return url;
}
export async function refundOne(id:string) {
  const lease=randomUUID();
  const claim=await rpc<any>('refund_claim',{id,lease_id:lease});
  if(!claim) return;
  try {
    let response:any;
    if(claim.provider_refund_id) {
      response=await mp('/v1/payments/'+claim.payment_id+'/refunds/'+claim.provider_refund_id);
    } else {
      response=await mp('/v1/payments/'+claim.payment_id+'/refunds',{
        method:'POST',body:JSON.stringify({amount:claim.amount_cents/100}),
      },claim.idempotency_key);
      // Verificar la devolución recuperándola de la API, aun si el POST respondió 201.
      if(response.id) response=await mp('/v1/payments/'+claim.payment_id+'/refunds/'+response.id);
    }
    if(!response.id || String(response.payment_id)!==String(claim.payment_id) ||
      Math.round(Number(response.amount)*100)!==claim.amount_cents) throw new Error('INVALID_REFUND_RESPONSE');
    await rpc('refund_result',{id,lease_id:lease,provider_refund_id:String(response.id),
      status:response.status==='approved'?'completed':response.status==='rejected'?'error':'processing'});
  } catch {
    await rpc('refund_result',{id,lease_id:lease,status:'error'});
  }
}
export async function maintenance(includeRefunds=true) {
  const c=config();
  const due=await rpc<{id:string}[]>('due');
  const reconciliations=due.slice(0,3).map(async r=>{
    let ok=false;
    try {
      if(c.mpToken && !/FICTICI/.test(c.mpToken)) {
        const found=await mp<{results:{id:string|number}[];paging:{total:number}}>('/v1/payments/search?external_reference='+encodeURIComponent(r.id)+'&sort=date_created&criteria=desc&limit=10');
        // Las consultas se verifican por ID, sin confiar solo en el resultado de búsqueda.
        const outcomes=await Promise.allSettled(found.results.map(p=>reconcilePayment(String(p.id))));
        ok=found.paging.total<=10 && outcomes.every(x=>x.status==='fulfilled');
        if(found.paging.total>10) await rpc('incident',{id:r.id,kind:'many_payment_attempts',reference:r.id,message:'Más de diez intentos de pago: revisar conciliación completa en Mercado Pago.'});
      }
    } catch { ok=false; }
    await rpc('reconciled',{id:r.id,ok});
  });
  const refunds=includeRefunds && c.mpToken && !/FICTICI/.test(c.mpToken)?await rpc<{id:string}[]>('refund_due'):[];
  // Concurrencia acotada; los reembolsos usan leases y claves persistentes en SQL.
  await Promise.allSettled([...reconciliations,...refunds.slice(0,2).map(r=>refundOne(r.id))]);
  await rpc('expire');
}
