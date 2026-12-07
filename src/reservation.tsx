import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock3, CreditCard, RefreshCw, ShieldCheck } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { Brand, CopyLink, Message, Modal, SlotHeading, Spinner, Status } from './components';
import { api } from './lib/client';
import { countdown, formatDay, formatTime, money, POLICY } from './lib/domain';
import { useClock, usePoll } from './lib/hooks';
import type { CancellationQuote, Reservation } from './lib/types';
export const paymentLabels:Record<string,string>={approved:'Seña verificada',processing:'Estamos verificando tu pago',rejected:'Pago rechazado',unpaid:'Seña sin pagar'};
export const refundLabels:Record<string,string>={pending:'Devolución pendiente',processing:'Devolución pendiente',completed:'Devuelta',error:'Error al devolver',manual_pending:'Devolución pendiente de gestión manual'};
export function Cancellation({reservation,token,session,onDone}:{reservation:Reservation;token?:string;session?:Session;onDone:()=>void}) {
  const [quote,setQuote]=useState<CancellationQuote|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const identity=token?{token}:{id:reservation.id};
  const prefix=token?'':'admin/';
  async function open() {
    setBusy(true);setError('');
    try {setQuote(await api(prefix+'cancel-quote',{body:identity,session}));}
    catch(e){setError(e instanceof Error?e.message:'No pudimos calcular la cancelación.');}
    finally{setBusy(false);}
  }
  async function confirm() {
    if(!quote)return;
    setBusy(true);setError('');
    try {
      const result=await api(prefix+'cancel',{session,body:{...identity,expected_eligible:quote.eligible,expected_refund_cents:quote.refund_cents}});
      if(result.condition_changed){setQuote(result.quote);setNotice('Cambió la condición de devolución. Revisá el nuevo aviso y confirmá nuevamente.');}
      else{setQuote(null);onDone();}
    } catch(e){setError(e instanceof Error?e.message:'No pudimos cancelar.');}
    finally{setBusy(false);}
  }
  return <>{error&&!quote&&<Message>{error}</Message>}<button className="button danger-quiet" onClick={()=>void open()} disabled={busy}>{busy?'Calculando…':'Cancelar reserva'}</button>
    {quote&&<Modal title="Cancelar reserva" onClose={()=>!busy&&setQuote(null)}>
      <SlotHeading day={reservation.day} hour={reservation.hour} courtId={reservation.court_id}/>
      {notice&&<Message>{notice}</Message>}
      <p>{quote.refund_cents>0?<>Corresponde devolver <strong>{money(quote.refund_cents)}</strong> de seña. La acreditación depende del medio de pago y puede demorar.</>:reservation.deposit_paid_cents>0?<><strong>Esta cancelación será sin devolución de la seña.</strong> Falta menos de una hora para el inicio del turno.</>:'La reserva no tiene seña recibida. No se generará una devolución.'}</p>
      {quote.has_other_charges&&<Message>Hay otros cobros además de la seña. Su gestión queda a cargo del administrador.</Message>}
      <p className="policy">{POLICY}.</p>{error&&<Message>{error}</Message>}
      <div className="button-row"><button className="button secondary" disabled={busy} onClick={()=>setQuote(null)}>Mantener reserva</button><button className="button danger" disabled={busy} onClick={()=>void confirm()}>{busy?'Cancelando…':'Confirmar cancelación'}</button></div>
    </Modal>}
  </>;
}
export function ReservationPage() {
  const token=location.hash.slice(1);
  const valid=/^[a-f0-9]{64}$/.test(token);
  const {data,error,loading,refresh}=usePoll<{reservation:Reservation;server_now:string}>(signal=>valid?api('reservation',{body:{token},signal}):Promise.reject(new Error('El enlace privado está incompleto o no es válido.')),[token],10000);
  const now=useClock(data?.server_now);
  const [paying,setPaying]=useState(false),[payError,setPayError]=useState('');
  const r=data?.reservation;
  const canPay=!!r&&r.status==='pending'&&!!r.expires_at&&Date.parse(r.expires_at)>now&&Date.parse(r.start_at)>now&&!r.affected_by_rain;
  const autoPay=useRef(new URLSearchParams(location.search).get('pagar')==='1');
  useEffect(()=>{if(canPay && r?.payment_status!=='processing' && autoPay.current){autoPay.current=false;history.replaceState(null,'',location.pathname+location.hash);void pay();}},[canPay,r?.payment_status]);
  async function pay() {
    setPaying(true);setPayError('');
    try {const result=await api<{url:string}>('checkout',{body:{token}});window.location.assign(result.url);}
    catch(e){setPayError(e instanceof Error?e.message:'No pudimos abrir Mercado Pago.');setPaying(false);await refresh();}
  }
  return <div className="reservation-page"><header className="simple-header"><Brand/><a href="/">Ver horarios</a></header><main className="reservation-main">
    <div className="section-heading"><div><h1>TU RESERVA</h1><p>Todo listo para seguir el estado de tu partido.</p></div><ShieldCheck size={32}/></div>
    {loading&&<Spinner label="Consultando tu reserva…"/>}
    {error&&<Message>{error} <button className="text-button" onClick={()=>void refresh()}>Reintentar</button></Message>}
    {r&&<><div className="reservation-ticket"><div className="ticket-top"><span>{r.code}</span><Status reservation={r}/></div><SlotHeading day={r.day} hour={r.hour} courtId={r.court_id}/><p className="ticket-name">{r.full_name} · {r.phone}</p>
      <div className={'payment-banner '+(r.payment_status==='approved'?'verified':'')} role="status">{r.payment_status==='approved'?<CheckCircle2 size={24}/>:<Clock3 size={24}/>}<div><strong>{paymentLabels[r.payment_status]}</strong><p>{r.status==='needs_attention'?'El pago se recibió, pero el turno requiere gestión del administrador.':r.payment_status==='approved'?'La seña fue recibida. Consultá abajo el saldo pendiente.':r.payment_status==='processing'?'Estamos conciliando el estado con Mercado Pago. No vuelvas a pagar.':r.payment_status==='rejected'?'Podés reintentar dentro del plazo original.':'Pagá la seña para confirmar el turno.'}</p></div></div>
      {r.affected_by_rain&&<Message>Cancha cerrada por lluvia para esta fecha. Tu reserva y sus pagos se conservan para la gestión del administrador.</Message>}
      {r.status==='expired'&&<Message>El plazo de esta reserva terminó. Revisá los horarios para elegir un nuevo turno.</Message>}
      {r.status==='cancelled'&&<Message>La reserva está cancelada. Podés consultar los pagos y la devolución en esta pantalla.</Message>}
      <dl className="price-summary"><div><dt>Precio acordado</dt><dd>{money(r.total_cents)}</dd></div><div><dt>Seña acordada</dt><dd>{money(r.deposit_cents)}</dd></div><div><dt>Seña recibida</dt><dd>{money(r.deposit_paid_cents)}</dd></div><div><dt>Otros cobros registrados</dt><dd>{money(r.paid_cents-r.deposit_paid_cents)}</dd></div><div><dt>Saldo pendiente</dt><dd>{money(r.balance_cents)}</dd></div></dl>
      {r.status==='pending'&&<div className="payment-countdown"><Clock3 size={20}/><span>{r.no_expiry?'Excepción manual: sin vencimiento de pago':'Tiempo para pagar la seña'}<strong>{countdown(r.expires_at,now)}</strong></span></div>}
      {payError&&<Message>{payError}</Message>}
      {canPay&&r.payment_status!=='processing'&&<button className="button primary full" disabled={paying} onClick={()=>void pay()}>{paying?<Spinner label="Abriendo Mercado Pago…"/>:<><CreditCard size={20}/>{r.payment_status==='rejected'?'Reintentar pago de seña':'Pagar seña con Mercado Pago'}</>}</button>}
      {r.refunds.length>0&&<section className="refund-section"><h2>Devolución</h2>{r.refunds.map(f=><div key={f.id}><span className={'status '+(f.status==='completed'?'paid':'pending')}>{refundLabels[f.status]}</span><strong>{money(f.amount_cents)}</strong>{f.status!=='completed'&&<p>La acreditación no es inmediata. El estado se actualiza cuando se verifica la devolución.</p>}</div>)}</section>}
      {r.charges.length>0&&<details><summary>Ver cobros registrados</summary><ul className="plain-list">{r.charges.map(c=><li key={c.id}><strong>{money(c.amount_cents)}</strong> · {c.method==='mercadopago'?'Mercado Pago':c.method==='cash'?'Efectivo':c.method==='transfer'?'Transferencia':'Otro medio'}{c.provider_id&&<small>Pago MP: {c.provider_id}</small>}</li>)}</ul></details>}
      {r.incidents.some(i=>!i.resolved_at)&&<Message>Esta reserva tiene una incidencia que requiere gestión del administrador. Los cobros recibidos se conservan registrados.</Message>}
      <CopyLink token={token}/>
      {(r.status==='pending'||r.status==='confirmed')&&<Cancellation reservation={r} token={token} onDone={()=>void refresh()}/>}
    </div><button className="button secondary" onClick={()=>void refresh()}><RefreshCw size={18}/> Actualizar estado</button><p className="fineprint">El estado de tu pago se actualiza automáticamente. Guardá tu enlace privado para volver a consultar.</p></>}
  </main></div>;
}

