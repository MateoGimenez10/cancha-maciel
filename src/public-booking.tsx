import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Check, CheckCircle2, Clock3, CreditCard, LockKeyhole, ShieldCheck, X } from 'lucide-react';
import { Football } from './football';
import { Brand, CourtSelector, DatePicker, Message, PriceSummary, SlotHeading, Spinner } from './components';
import { api, createSecret, lastReservation, privateLink, rememberReservation } from './lib/client';
import { courtName, defaultCourtSettings, endLabel, formatDay, HOURS, hourLabel, isElapsed, localDay, PAYMENT_WINDOW_MINUTES, POLICY, shiftDay } from './lib/domain';
import { useClock, usePoll } from './lib/hooks';
import type { Availability, CourtId, Health, Reservation } from './lib/types';

export function PublicBooking() {
  const [courtId,setCourtId]=useState<CourtId>(5);
  const [day,setDay]=useState(localDay());
  const [selected,setSelected]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [savedToken,setSavedToken]=useState(lastReservation());
  const draft=useRef<{request_id:string;token:string;fingerprint:string}|null>(null);
  const poll=usePoll<Availability>(signal=>api('availability?day='+day+'&court_id='+courtId,{signal}),[day,courtId]);
  const data=poll.data?.settings.court_id===courtId?poll.data:null;
  const {error:loadError,refresh}=poll;
  const loading=poll.loading||(!data&&!loadError);
  const {data:health}=usePoll<Health>(signal=>api('health',{signal}),[],60000);
  const now=useClock(data?.server_now);
  const today=data?localDay(now):localDay();
  const settings=data?.settings||defaultCourtSettings(courtId);
  const dates=Array.from({length:5},(_,i)=>shiftDay(today,i));
  useEffect(()=>{
    if(selected===null||!data)return;
    const slot=data.slots.find(s=>s.hour===selected);
    if(!slot || slot.blocked || slot.reserved || isElapsed(slot.start_at,now))setSelected(null);
  },[data,now,selected]);
  function changeDay(next:string){setDay(next);setSelected(null);setError('');draft.current=null;}
  function changeCourt(next:CourtId){setCourtId(next);setSelected(null);setError('');draft.current=null;}
  async function reserve(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(selected===null || busy)return;
    const form=new FormData(event.currentTarget);
    const full_name=String(form.get('full_name')||'').trim(),phone=String(form.get('phone')||'');
    const fingerprint=JSON.stringify({court_id:courtId,day,hour:selected,full_name,phone});
    if(!draft.current||draft.current.fingerprint!==fingerprint)draft.current={request_id:crypto.randomUUID(),token:createSecret(),fingerprint};
    const request=draft.current;
    setBusy(true);setError('');
    try {
      const result=await api<{reservation:Reservation;token:string}>('reservations',{body:{
        court_id:courtId,day,hour:selected,full_name,phone,quoted_total_cents:settings.total_cents,quoted_deposit_cents:settings.deposit_cents,accepted_policy:form.get('policy')==='on',request_id:request.request_id,token:request.token,
      }});
      rememberReservation(result.token);setSavedToken(result.token);
      // Preservar el enlace antes de salir al proveedor.
      window.location.assign('/reserva?pagar=1#'+result.token);
    } catch(e) {
      setError(e instanceof Error?e.message:'No pudimos crear la reserva.');
      await refresh();
    } finally {setBusy(false);}
  }
  return <div className="public-app">
    <a href="#reservar" className="skip-link">Ir a los horarios</a>
    <div className="public-top">
      <header className="public-nav"><Brand/><nav aria-label="Principal"><a href="#reservar" className="nav-current">Reservar turno</a></nav></header>
      <section className="public-hero"><div><h1>{courtName(courtId)}</h1><div className="hero-facts"><span><Clock3 size={19}/> Todos los días · 15 a 00 h</span></div></div><Football/></section>
    </div>
    <main className="booking-layout" id="reservar">
      <section className="availability-panel" aria-labelledby="availability-title">
        <div className="section-heading"><div><h2 id="availability-title">TU PRÓXIMO PARTIDO</h2><p>Elegí cuándo salís a la cancha.</p></div><CalendarDays size={28}/></div>
        <CourtSelector value={courtId} onChange={changeCourt} disabled={busy} courts={data?.courts}/>
        {health&&!health.database&&<Message>La agenda todavía no está conectada. El administrador debe completar la configuración del servidor.</Message>}
        <div className="date-strip" aria-label="Fechas próximas">{dates.map(date=><button key={date} className={day===date?'selected':''} onClick={()=>changeDay(date)} aria-pressed={day===date}><span>{date===today?'HOY':new Intl.DateTimeFormat('es-AR',{weekday:'short',timeZone:settings.timezone}).format(new Date(date+'T12:00:00-03:00'))}</span><strong>{Number(date.slice(-2))}</strong><span>{new Intl.DateTimeFormat('es-AR',{month:'short',timeZone:settings.timezone}).format(new Date(date+'T12:00:00-03:00'))}</span></button>)}</div>
        <div className="selected-date"><span>{formatDay(day,true)}</span><DatePicker day={day} onChange={changeDay} min={today} max={shiftDay(today,120)}/></div>
        {data?.rain_closed&&<Message>{courtName(courtId)} cerrada por lluvia. Elegí otra fecha.</Message>}
        {data&&!data.court.enabled&&<Message>{courtName(courtId)} está pendiente de configuración. No admite reservas ni pagos.</Message>}
        {loadError&&<Message>{loadError} <button className="text-button" onClick={()=>void refresh()}>Reintentar</button></Message>}
        {loading?<div className="loading-space"><Spinner label="Consultando los turnos…"/></div>:<div className="slot-grid" aria-label="Horarios del día">
          {HOURS.map(hour=>{
            const slot=data?.slots.find(s=>s.hour===hour);
            const elapsed=!!slot&&isElapsed(slot.start_at,now),blocked=!!slot?.blocked,reserved=!!slot?.reserved;
            const disabled=!slot||elapsed||blocked||reserved||!data?.court.enabled;
            const label=!slot?'Sin conexión':elapsed?'Ya no se puede reservar':blocked?'No disponible':reserved?'Reservado':'Disponible';
            return <button key={hour} className={'public-slot '+(selected===hour?'selected ':'')+(disabled?'unavailable':'')} disabled={disabled} aria-pressed={selected===hour} onClick={()=>{setSelected(hour);setError('');}}>
              <span className="slot-time">{hourLabel(hour)}{elapsed?<X size={22}/>:selected===hour?<CheckCircle2 size={22}/>:disabled?<LockKeyhole size={17}/>:<span className="slot-select-circle"/>}</span>
              <span>{hour===23?'Hasta las 00:00 del día siguiente':hourLabel(hour)+' a '+endLabel(hour)}</span>
              <small>{label}</small>
            </button>;
          })}
        </div>}
        <div className="availability-note"><ShieldCheck size={18}/><p>Tu turno queda reservado cuando se verifica la seña. Los horarios se actualizan automáticamente.</p></div>
      </section>
      <aside className="booking-summary">
        <div className="summary-title"><h2>ARMÁ EL PARTIDO.</h2><span>{courtName(courtId)} · 1 hora · tu equipo</span></div>
        <div className="summary-body">
          {selected!==null?<SlotHeading day={day} hour={selected} courtId={courtId}/>:<div className="choose-prompt"><CalendarDays size={24}/><p>Elegí un horario para empezar tu reserva.</p></div>}
          <PriceSummary settings={settings}/>
          <div className="pay-note"><CreditCard size={20}/><span>Pagás la seña con Mercado Pago.<br/><strong>El saldo lo abonás en la cancha.</strong></span></div>
          <form onSubmit={reserve}>
            <label htmlFor="full-name">Nombre y apellido</label><input id="full-name" name="full_name" placeholder="Ej. Mateo Giménez" autoComplete="name" minLength={3} maxLength={100} required disabled={busy}/>
            <label htmlFor="phone">Teléfono con código de área</label><input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="Ej. 341 555 1234" minLength={8} maxLength={30} required disabled={busy}/>
            <label className="checkbox-label"><input type="checkbox" name="policy" required disabled={busy}/><span>Leí y acepto la política de cancelación.</span></label>
            <p className="policy">{POLICY}.</p>
            {error&&<Message>{error}</Message>}
            <button className="button primary full" type="submit" disabled={selected===null||busy||!data||!data.court.enabled||!health?.payments}>{busy?<Spinner label="Reservando…"/>:<><LockKeyhole size={18}/> Reservar y pagar seña</>}</button>
            {health&&!health.payments&&<p className="setup-note">Los pagos están pendientes de configuración. No se realizarán cobros ni reservas de prueba.</p>}
            <p className="deadline-note"><Clock3 size={16}/> Tenés hasta {PAYMENT_WINDOW_MINUTES} minutos para pagar, o hasta el inicio del turno si falta menos.</p>
          </form>
        </div>
      </aside>
    </main>
    {savedToken&&<div className="return-reservation"><Check size={18}/><span>¿Ya tenés una reserva?</span><a href={'/reserva#'+savedToken}>Consultar mi última reserva</a></div>}
    <footer className="public-footer"><Brand compact/></footer>
  </div>;
}

