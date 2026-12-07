import type { Context } from '@netlify/functions';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { admin, AppError, checkOrigin, config, json, rateLimit, requirePayments, rpc, sha256 } from '../lib/runtime';
import { withDeployment, type FunctionContext } from '../lib/runtime';
import { checkout, maintenance, reconcilePayment, refundOne, validSignature } from '../lib/mercadopago';
import { normalizePhone } from '../../src/lib/domain';
import type { CancellationQuote, Reservation } from '../../src/lib/types';

z.config(z.locales.es());
const day=z.iso.date();
const id=z.uuid();
const token=z.string().regex(/^[a-f0-9]{64}$/);
const courtId=z.union([z.literal(5),z.literal(7)]).default(5);
const queryCourt=(url:URL)=>courtId.parse(url.searchParams.has('court_id')?Number(url.searchParams.get('court_id')):undefined);
const booking=z.object({
  court_id:courtId,day,hour:z.number().int().min(15).max(23),full_name:z.string().trim().min(3).max(100),
  phone:z.string().min(8).max(30).transform((v,ctx)=>{try{return normalizePhone(v);}catch{ctx.addIssue({code:'custom',message:'Ingresá un teléfono argentino con código de área.'});return z.NEVER;}}),
  request_id:id,token,accepted_policy:z.literal(true),quoted_total_cents:z.number().int().positive(),quoted_deposit_cents:z.number().int().positive(),
});
const privateBody=z.object({token});
const cancellation=privateBody.extend({expected_eligible:z.boolean(),expected_refund_cents:z.number().int().nonnegative()});
async function body(request:Request) {
  const text=await request.text();
  if(Buffer.byteLength(text)>16384) throw new AppError(413,'La solicitud es demasiado grande.','BODY_TOO_LARGE');
  try {return JSON.parse(text||'{}');} catch {throw new AppError(400,'La solicitud no tiene un formato válido.','INVALID_JSON');}
}
async function dispatch(request:Request, context:Pick<Context,'ip'>) {
  const requestId=randomUUID();
  try {
    const url=new URL(request.url);
    const path=url.pathname.replace(/^\/\.netlify\/functions\/api\/?/,'').replace(/^\/api\/?/,'').replace(/\/$/,'');
    if(path==='health' && request.method==='GET') {
      try {
        const c=config();
        return json({database:!!c.url&&!!c.serviceKey&&!/FICTICI/.test(c.serviceKey)&&c.rateSecret.length>=32,
          payments:!!c.mpToken&&!!c.collectorId&&!!c.webhookSecret&&!/FICTICI/.test(c.mpToken),
          auth:!!process.env.VITE_SUPABASE_URL&&!!process.env.VITE_SUPABASE_PUBLISHABLE_KEY,environment:c.environment});
      } catch(error) {
        return json({database:false,payments:false,auth:false,environment:'configuración pendiente',
          message:error instanceof AppError?error.message:'Revisá la configuración del servidor.'});
      }
    }
    if(path==='webhook') {
      if(request.method!=='POST') throw new AppError(405,'Método no permitido.','METHOD_NOT_ALLOWED');
      const c=requirePayments();
      const dataId=url.searchParams.get('data.id');
      if(!validSignature(request.headers.get('x-signature'),request.headers.get('x-request-id'),dataId,c.webhookSecret))
        throw new AppError(401,'Firma de notificación inválida.','INVALID_WEBHOOK_SIGNATURE');
      const event=await body(request);
      if(event.type!=='payment') return json({received:true});
      if(String(event.data?.id)!==dataId) throw new AppError(400,'El identificador de la notificación no coincide.','INVALID_WEBHOOK');
      await reconcilePayment(dataId!);
      // Las cancelaciones ya crearon una devolución persistente; cron cubre reintentos.
      return json({received:true});
    }
    const isAdmin=path.startsWith('admin/');
    const actor=isAdmin?await admin(request):null;
    if(request.method!=='GET') checkOrigin(request);
    await rateLimit(request,isAdmin?'admin':path, isAdmin?240:request.method==='GET'?160:100,300,actor||undefined,context.ip);
    if(path==='availability' && request.method==='GET') {
      const date=day.parse(url.searchParams.get('day'));
      await maintenance(false);
      return json(await rpc('availability',{day:date,court_id:queryCourt(url)}));
    }
    if(path==='reservations' && request.method==='POST') {
      requirePayments(); // Nunca crear una retención pública si no se puede iniciar el pago.
      const input=booking.parse(await body(request));
      await rateLimit(request,'create-reservation-ip',5,900,undefined,context.ip);
      await rateLimit(request,'create-reservation-phone',3,900,input.phone,context.ip);
      await maintenance(false);
      const reservation=await rpc<Reservation>('reserve',{...input,token:undefined,token_hash:sha256(input.token)});
      return json({reservation,token:input.token},201);
    }
    if(path==='reservation' && request.method==='POST') {
      const input=privateBody.parse(await body(request));
      await maintenance(false);
      return json(await rpc('read',{token_hash:sha256(input.token)}));
    }
    if(path==='checkout' && request.method==='POST') {
      const input=privateBody.parse(await body(request));
      await rateLimit(request,'checkout',12,600,input.token,context.ip);
      return json({url:await checkout(input.token,sha256(input.token))});
    }
    if((path==='cancel-quote'||path==='cancel') && request.method==='POST') {
      const input=path==='cancel'?cancellation.parse(await body(request)):privateBody.parse(await body(request));
      const result=await rpc<any>(path==='cancel'?'cancel':'cancel_quote',{...input,token:undefined,token_hash:sha256(input.token)});
      if(path==='cancel' && !result.condition_changed) {
        for(const refund of result.reservation.refunds) if(refund.status==='pending') await refundOne(refund.id);
        return json(await rpc('read',{token_hash:sha256(input.token)}));
      }
      return json(result);
    }
    if(path==='admin/identity' && request.method==='GET') return json(await rpc('admin_identity',{},actor));
    if(path==='admin/agenda' && request.method==='GET') {
      await maintenance(false);
      return json(await rpc('admin_agenda',{day:day.parse(url.searchParams.get('day')),court_id:queryCourt(url)},actor));
    }
    if(path==='admin/detail' && request.method==='GET')
      return json(await rpc('admin_detail',{id:id.parse(url.searchParams.get('id'))},actor));
    if(path==='admin/reservations' && request.method==='POST') {
      const input=booking.omit({accepted_policy:true}).extend({no_expiry:z.boolean()}).parse(await body(request));
      await maintenance(false);
      return json({reservation:await rpc('admin_reserve',{...input,token:undefined,token_hash:sha256(input.token)},actor),token:input.token},201);
    }
    if(path==='admin/charges' && request.method==='POST') {
      const input=z.object({id,request_id:id,amount_cents:z.number().int().positive().max(100000000),kind:z.enum(['deposit','balance']),method:z.enum(['cash','transfer','other'])}).parse(await body(request));
      await maintenance(false);
      return json({reservation:await rpc('admin_charge',input,actor)});
    }
    if((path==='admin/cancel-quote'||path==='admin/cancel') && request.method==='POST') {
      const schema=path==='admin/cancel'?z.object({id,expected_eligible:z.boolean(),expected_refund_cents:z.number().int().nonnegative()}):z.object({id});
      const input=schema.parse(await body(request));
      const result=await rpc<any>(path==='admin/cancel'?'admin_cancel':'admin_cancel_quote',input,actor);
      if(path==='admin/cancel' && !result.condition_changed) for(const refund of result.reservation.refunds) if(refund.status==='pending') await refundOne(refund.id);
      return json(result);
    }
    if(path==='admin/blocks' && request.method==='POST') {
      const input=z.object({court_id:courtId,day,hour:z.number().int().min(15).max(23).nullable(),active:z.boolean()}).parse(await body(request));
      return json(await rpc('admin_block',input,actor));
    }
    if(path==='admin/prices' && request.method==='POST') {
      const input=z.object({court_id:courtId,total_cents:z.number().int().positive().max(100000000),deposit_cents:z.number().int().positive()})
        .refine(x=>x.deposit_cents<=x.total_cents,{message:'La seña debe ser menor o igual al precio total.'}).parse(await body(request));
      return json(await rpc('admin_prices',input,actor));
    }
    if(path==='admin/refund/retry' && request.method==='POST') {
      const input=z.object({id}).parse(await body(request)); await rpc('admin_refund_retry',input,actor); await refundOne(input.id); return json({ok:true});
    }
    if(path==='admin/refund/complete' && request.method==='POST') {
      const input=z.object({id,method:z.string().trim().min(3).max(100)}).parse(await body(request));
      return json(await rpc('admin_refund_complete',input,actor));
    }
    if(path==='admin/incidents/resolve' && request.method==='POST') {
      const input=z.object({id}).parse(await body(request));
      return json(await rpc('admin_resolve_incident',input,actor));
    }
    throw new AppError(404,'No encontramos esta operación.','NOT_FOUND');
  } catch(error) {
    if(error instanceof z.ZodError) return json({error:error.issues[0]?.message||'Revisá los datos ingresados.',code:'VALIDATION_ERROR'},400);
    if(error instanceof AppError) return json({error:error.message,code:error.code,request_id:requestId},error.status);
    console.error('request_failed',{request_id:requestId,type:error instanceof Error?error.name:'unknown'});
    return json({error:'No pudimos completar la operación. Reintentá en un momento.',code:'INTERNAL_ERROR',request_id:requestId},500);
  }
}
export function handle(request:Request,context:FunctionContext={ip:'127.0.0.1'}) {
  return withDeployment(context,request.url,()=>dispatch(request,context));
}
export default handle;


