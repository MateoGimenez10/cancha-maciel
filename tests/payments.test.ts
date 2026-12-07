import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { config,AppError } from '../netlify/lib/runtime';
import { preferenceBody,validSignature,verifyPayment } from '../netlify/lib/mercadopago';
import { handle } from '../netlify/functions/api';
import type { Reservation } from '../src/lib/types';
const reservation={id:'5a95f47f-7e68-44d7-9a17-374ce8718562',deposit_cents:500000,total_cents:2000000,day:'2026-12-04',hour:21,created_at:'2026-12-04T18:00:00Z',expires_at:'2026-12-04T18:15:00Z'} as Reservation;
const environment={url:'https://testingref.supabase.co',serviceKey:'test',appUrl:'https://cancha.example',mpToken:'test',webhookSecret:'secret',collectorId:'123',rateSecret:'x'.repeat(32),environment:'testing',production:false};
const raw={id:123456,status:'approved',transaction_amount:5000,currency_id:'ARS',external_reference:reservation.id,collector_id:123,live_mode:false,date_last_updated:'2026-12-04T18:20:00Z',metadata:{reservation_id:reservation.id,environment:'testing'}};
describe('Mercado Pago: verificación independiente del navegador',()=>{
  it('los nuevos pagos usan Cancha YPF y la cancha correcta sin recalcular importes',()=>{
    const body=preferenceBody({...reservation,court_id:7,total_cents:2500000},'a'.repeat(64),environment);
    expect(body.items[0].title).toContain('Cancha YPF · Fútbol 7');expect(body.items[0].unit_price).toBe(5000);
    expect(body.metadata.court_id).toBe(7);expect(body.statement_descriptor).toBe('CANCHA YPF');
  });
  it('rechaza metadatos de otra cancha y sigue aceptando pagos históricos sin ese campo',()=>{
    expect(()=>verifyPayment({...raw,metadata:{...raw.metadata,court_id:5}},{...reservation,court_id:7},environment)).toThrow();
    expect(verifyPayment(raw,{...reservation,court_id:5},environment).status).toBe('approved');
  });
  it('acepta un pago solo con importe, moneda, reserva, cuenta y ambiente coincidentes',()=>expect(verifyPayment(raw,reservation,environment).status).toBe('approved'));
  it.each([{transaction_amount:1},{currency_id:'USD'},{collector_id:999},{external_reference:'otra'},{live_mode:true},{metadata:{reservation_id:'otra',environment:'testing'}},{metadata:{reservation_id:reservation.id,environment:'production'}}])('rechaza datos que no coinciden: %j',overrides=>expect(()=>verifyPayment({...raw,...overrides},reservation,environment)).toThrow());
  it('configura el vencimiento original del checkout y no recalcula el plazo',()=>{const body=preferenceBody(reservation,'a'.repeat(64),environment);expect(body.expiration_date_to).toBe(reservation.expires_at);expect(body.items[0].unit_price).toBe(5000);expect(body.external_reference).toBe(reservation.id);expect(body.payment_methods.excluded_payment_types).toContainEqual({id:'ticket'});});
  it('mantiene el secreto en el fragmento del enlace de regreso',()=>{const body=preferenceBody(reservation,'a'.repeat(64),environment);expect(new URL(body.back_urls.success).hash).toBe('#'+'a'.repeat(64));expect(new URL(body.back_urls.success).search).toBe('');});
});
describe('autenticidad del webhook HMAC',()=>{
  const now=Date.parse('2026-12-03T18:00:00Z'),ts=String(now/1000),requestId='a-test-request',dataId='123456',secret='webhook-secret';
  const signature='ts='+ts+',v1='+createHmac('sha256',secret).update('id:'+dataId+';request-id:'+requestId+';ts:'+ts+';').digest('hex');
  it('valida la firma oficial',()=>expect(validSignature(signature,requestId,dataId,secret,now)).toBe(true));
  it('rechaza ID manipulado',()=>expect(validSignature(signature,requestId,'999',secret,now)).toBe(false));
  it('rechaza secreto incorrecto',()=>expect(validSignature(signature,requestId,dataId,'wrong',now)).toBe(false));
  it('rechaza replay fuera de cinco minutos',()=>expect(validSignature(signature,requestId,dataId,secret,now+301_000)).toBe(false));
  it.each([null,'','ts=x,v1=xx'])('rechaza firmas incompletas: %s',s=>expect(validSignature(s,requestId,dataId,secret,now)).toBe(false));
});
describe('aislamiento de producción',()=>{
  it('impide producción fuera del deploy principal',()=>expect(()=>config({APP_ENV:'production',CONTEXT:'deploy-preview'})).toThrow(AppError));
  it('impide que testing toque la referencia de producción',()=>expect(()=>config({APP_ENV:'testing',SUPABASE_URL:'https://psqmhgrmzqxmlycbbaxm.supabase.co'})).toThrow(AppError));
  it('admite un proyecto separado de pruebas',()=>expect(config({APP_ENV:'testing',SUPABASE_URL:'https://testingref.supabase.co'}).environment).toBe('testing'));
});
describe('perímetro HTTP',()=>{
  beforeEach(()=>{vi.stubEnv('APP_ENV','testing');vi.stubEnv('CONTEXT','dev');vi.stubEnv('SUPABASE_URL','');});
  afterEach(()=>vi.unstubAllEnvs());
  it('rechaza acceder al panel sin sesión antes de tocar la base',async()=>{const response=await handle(new Request('https://cancha.example/api/admin/agenda'));expect(response.status).toBe(401);expect((await response.json()).code).toBe('UNAUTHORIZED');});
  it('rechaza falsificar un webhook por URL de regreso',async()=>{vi.stubEnv('MP_ACCESS_TOKEN','TEST-testing');vi.stubEnv('MP_COLLECTOR_ID','123');vi.stubEnv('MP_WEBHOOK_SECRET','secret');const response=await handle(new Request('https://cancha.example/api/webhook?data.id=123&status=approved',{method:'POST',body:'{"type":"payment","data":{"id":"123"}}'}));expect(response.status).toBe(401);});
  it('rechaza un formulario enviado desde otro origen',async()=>{const response=await handle(new Request('http://localhost:8888/api/reservations',{method:'POST',headers:{Origin:'https://otro.example'},body:'{}'}));expect(response.status).toBe(403);});
  it('no filtra credenciales al informar configuración pendiente',async()=>{const response=await handle(new Request('http://localhost:8888/api/health'));const result=await response.text();expect(result).not.toContain('serviceKey');expect(JSON.parse(result).database).toBe(false);});
});

