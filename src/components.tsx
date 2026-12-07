import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, Check, CheckCircle2, Clock3, Copy, LockKeyhole, X } from 'lucide-react';
import { COURTS, courtName, endLabel, formatDay, hourLabel, money, shiftDay } from './lib/domain';
import type { Court, CourtId, Reservation, Settings } from './lib/types';
export function Brand({compact=false}:{compact?:boolean}) {
  return <a className={'brand '+(compact?'compact':'')} href="/" aria-label="Cancha YPF, inicio"><span className="brand-mark"><svg viewBox="0 0 40 40" aria-hidden="true"><rect x="4" y="7" width="32" height="26" rx="1"/><path d="M20 7v26M4 15h6v10H4m32-10h-6v10h6"/><circle cx="20" cy="20" r="6"/></svg></span><span>CANCHA<strong>YPF<span className="brand-period">.</span></strong></span></a>;
}
export function CourtSelector({value,onChange,disabled=false,courts=COURTS}:{value:CourtId;onChange:(id:CourtId)=>void;disabled?:boolean;courts?:Court[]}) {
  return <div className="court-selector" role="group" aria-label="Elegir cancha">{courts.map(court=><button type="button" key={court.id} aria-pressed={value===court.id} disabled={disabled} onClick={()=>onChange(court.id)}><span>{court.name}</span>{!court.enabled&&<small>Pendiente de configuración</small>}</button>)}</div>;
}
export function Message({children,success=false}:{children:ReactNode;success?:boolean}) {
  return <div className={'message '+(success?'success':'')} role={success?'status':'alert'}>{success?<CheckCircle2 size={20}/>:<AlertCircle size={20}/>}<span>{children}</span></div>;
}
export function Spinner({label='Cargando…'}:{label?:string}) { return <span className="loading" role="status"><span className="spinner"/>{label}</span>; }
export function Status({reservation}:{reservation:Reservation}) {
  const r=reservation;
  const status=r.status==='cancelled'?'cancelled':r.status==='expired'?'expired':r.status==='needs_attention'?'attention':r.deposit_paid_cents>=r.deposit_cents?'paid':'pending';
  const labels={cancelled:'Cancelada',expired:'Vencida',attention:'Requiere gestión',paid:'Seña pagada',pending:'Pendiente de seña'};
  return <span className={'status '+status}>{status==='paid'?<CheckCircle2 size={16}/>:status==='pending'?<Clock3 size={16}/>:status==='attention'?<AlertCircle size={16}/>:<X size={16}/>} {labels[status]}</span>;
}
export function PriceSummary({settings,paid=0}:{settings:Settings;paid?:number}) {
  return <dl className="price-summary"><div><dt>Precio del turno</dt><dd>{money(settings.total_cents)}</dd></div><div><dt>Seña para reservar</dt><dd>{money(settings.deposit_cents)}</dd></div><div><dt>{paid?'Saldo pendiente':'Saldo en la cancha'}</dt><dd>{money(settings.total_cents-(paid||settings.deposit_cents))}</dd></div></dl>;
}
export function DatePicker({day,onChange,min,max}:{day:string;onChange:(day:string)=>void;min?:string;max?:string}) {
  return <div className="date-picker"><button className="icon-button" aria-label="Día anterior" disabled={!!min&&day<=min} onClick={()=>onChange(shiftDay(day,-1))}><svg viewBox="0 0 24 24"><path d="m14 6-6 6 6 6"/></svg></button><label><span className="sr-only">Elegir fecha</span><input type="date" value={day} min={min} max={max} onChange={e=>e.target.value&&onChange(e.target.value)}/></label><button className="icon-button" aria-label="Día siguiente" disabled={!!max&&day>=max} onClick={()=>onChange(shiftDay(day,1))}><svg viewBox="0 0 24 24"><path d="m10 6 6 6-6 6"/></svg></button></div>;
}
export function Modal({title,children,onClose,wide=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean}) {
  const ref=useRef<HTMLDialogElement>(null); const titleId=useId();
  const closer=useRef(onClose);closer.current=onClose;
  useEffect(()=>{
    const node=ref.current!; const previous=document.activeElement as HTMLElement|null;
    node.showModal();document.body.classList.add('modal-open');
    const cancel=(e:Event)=>{e.preventDefault();closer.current();};
    node.addEventListener('cancel',cancel);
    return ()=>{node.removeEventListener('cancel',cancel);node.close();if(!document.querySelector('dialog[open]'))document.body.classList.remove('modal-open');previous?.focus();};
  },[]);
  return <dialog ref={ref} className={'modal '+(wide?'wide':'')} aria-labelledby={titleId} onClick={e=>{if(e.target===e.currentTarget)onClose();}}><div className="modal-inner"><header className="modal-header"><h2 id={titleId}>{title}</h2><button className="icon-button" aria-label="Cerrar ventana" onClick={onClose}><X size={22}/></button></header>{children}</div></dialog>;
}
export function CopyLink({token}:{token:string}) {
  const [copied,setCopied]=useState(false);
  const link=window.location.origin+'/reserva#'+token;
  return <div className="copy-link"><label htmlFor="private-link">Tu enlace privado de reserva</label><div><input id="private-link" readOnly value={link} onFocus={e=>e.target.select()}/><button className="button secondary" onClick={async()=>{try{await navigator.clipboard.writeText(link);setCopied(true);}catch{document.getElementById('private-link')?.focus();}}}>{copied?<Check size={18}/>:<Copy size={18}/>} {copied?'Copiado':'Copiar'}</button></div><small>Guardalo: es tu acceso para consultar y cancelar. Compartilo solo con tu equipo.</small></div>;
}
export function SlotHeading({day,hour,courtId}:{day:string;hour:number;courtId?:CourtId}) {return <div className="slot-heading"><span>{courtId&&<b>{courtName(courtId)} · </b>}{formatDay(day,true)}</span><strong>{hourLabel(hour)} <span>—</span> {endLabel(hour)}</strong></div>;}
export function LockedLabel() {return <span className="status blocked"><LockKeyhole size={15}/> No disponible</span>;}


