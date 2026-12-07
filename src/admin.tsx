import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { CalendarDays, Check, ChevronRight, CircleDollarSign, CloudRain, ExternalLink, History, LayoutDashboard, LogOut, Plus, RefreshCw, Settings2, ShieldCheck, TriangleAlert, Users } from 'lucide-react';
import { Brand, CopyLink, CourtSelector, DatePicker, LockedLabel, Message, Modal, SlotHeading, Spinner, Status } from './components';
import { api, ApiError, auth, createSecret } from './lib/client';
import { courtName, defaultCourtSettings, endLabel, formatDay, HOURS, hourLabel, localDay, money, PAYMENT_WINDOW_MINUTES } from './lib/domain';
import { useClock, usePoll } from './lib/hooks';
import { Cancellation, paymentLabels, refundLabels } from './reservation';
import type { Agenda, CourtId, Reservation, Settings } from './lib/types';

type Tab='agenda'|'history'|'incidents'|'settings';
const tabs=[{id:'agenda' as Tab,label:'Agenda',Icon:LayoutDashboard},{id:'history' as Tab,label:'Historial',Icon:History},{id:'incidents' as Tab,label:'Incidencias',Icon:TriangleAlert},{id:'settings' as Tab,label:'Precios',Icon:Settings2}];
const attemptLabels:Record<string,string>={approved:'Aprobado',pending:'Pendiente',in_process:'En procesamiento',authorized:'Autorizado',in_mediation:'En revisión',rejected:'Rechazado',refunded:'Devuelto',charged_back:'Contracargo',cancelled:'Cancelado'};
const methodLabels:Record<string,string>={cash:'Efectivo',transfer:'Transferencia',other:'Otro medio',mercadopago:'Mercado Pago'};
function Login() {
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[sent,setSent]=useState(false),[reset,setReset]=useState(false);
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();if(!auth)return;setBusy(true);setError('');
    const values=new FormData(e.currentTarget),email=String(values.get('email'));
    try {
      const result=reset?await auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname}):await auth.signInWithPassword({email,password:String(values.get('password'))});
      if(result.error)throw new Error(reset?'No pudimos enviar el enlace. Verificá el correo y reintentá.':'No pudimos iniciar sesión. Revisá tu correo y contraseña.');
      if(reset)setSent(true);
    }catch(e){setError(e instanceof Error?e.message:'No pudimos iniciar sesión.');}
    finally{setBusy(false);}
  }
  return <div className="login-page"><section className="login-brand"><Brand/><div><h1>EL CONTROL<br/>DE TU CANCHA.</h1><p>Tu agenda, los cobros y cada partido.<br/>Todo en el mismo lugar.</p><div className="login-pitch" aria-hidden="true"><div className="pitch-outline"><div className="pitch-midline"/><div className="pitch-circle"/><div className="pitch-box top"/><div className="pitch-box bottom"/></div></div></div><span>CANCHA YPF · FÚTBOL 5 Y 7</span></section><main className="login-form"><a href="/" className="back-link">Volver a las reservas</a><div className="login-card"><ShieldCheck className="login-icon" size={32}/><h2>{reset?'RECUPERÁ TU ACCESO':'BIENVENIDO, CANCHERO.'}</h2><p>{reset?'Te enviamos un enlace para cambiar tu contraseña.':'Iniciá sesión para administrar la cancha.'}</p>{!auth&&<Message>Falta configurar la URL y la clave pública de Supabase. Consultá el archivo README del proyecto para activar el acceso.</Message>}{sent?<Message success>Si el correo está registrado, vas a recibir un enlace para recuperar tu acceso.</Message>:<form onSubmit={submit}><label htmlFor="email">Correo electrónico</label><input name="email" id="email" type="email" autoComplete="username" placeholder="vos@ejemplo.com" required disabled={busy}/>{!reset&&<><label htmlFor="password">Contraseña</label><input name="password" id="password" type="password" autoComplete="current-password" required disabled={busy}/></>}{error&&<Message>{error}</Message>}<button className="button primary full" disabled={busy||!auth}>{busy?<Spinner label="Conectando…"/>:reset?'Enviar enlace':'Ingresar al panel'}</button></form>}<button className="text-button recovery" onClick={()=>{setReset(!reset);setSent(false);setError('');}}>{reset?'Volver al inicio de sesión':'Olvidé mi contraseña'}</button><p className="fineprint">Acceso exclusivo para administradores autorizados. Crear una cuenta no otorga permisos.</p></div></main></div>;
}
export function Admin() {
  const [session,setSession]=useState<Session|null>(null),[loaded,setLoaded]=useState(!auth),[recovery,setRecovery]=useState(false);
  useEffect(()=>{
    if(!auth)return;
    void auth.getSession().then(({data})=>{setSession(data.session);setLoaded(true);});
    const {data}=auth.onAuthStateChange((event,next)=>{setSession(next);setLoaded(true);if(event==='PASSWORD_RECOVERY')setRecovery(true);});
    return ()=>data.subscription.unsubscribe();
  },[]);
  if(!loaded)return <main className="loading-page"><Spinner label="Comprobando sesión…"/></main>;
  return session?<VerifiedAdmin session={session} recovery={recovery} onRecoveryDone={()=>setRecovery(false)}/>:<Login/>;
}
function VerifiedAdmin({session,recovery,onRecoveryDone}:{session:Session;recovery:boolean;onRecoveryDone:()=>void}) {
  const {data,error,loading,refresh}=usePoll<{user_id:string}>(signal=>api('admin/identity',{session,signal}),[session.access_token],60000);
  if(loading)return <main className="loading-page"><Spinner label="Verificando acceso…"/></main>;
  if(error)return <main className="fatal"><h1>Acceso no disponible</h1><Message>{error}</Message><div className="button-row"><button className="button" onClick={()=>void auth?.signOut()}>Volver a iniciar sesión</button><button className="button secondary" onClick={()=>void refresh()}>Reintentar</button></div></main>;
  if(!data)return null;
  return recovery?<PasswordRecovery onDone={onRecoveryDone}/>:<AdminPanel session={session}/>;
}
function PasswordRecovery({onDone}:{onDone:()=>void}) {
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  return <main className="recovery-page"><Brand/><h1>Nueva contraseña</h1><form onSubmit={async e=>{
    e.preventDefault();const data=new FormData(e.currentTarget);setBusy(true);setError('');
    if(data.get('password')!==data.get('confirmation')){setError('Las contraseñas no coinciden.');setBusy(false);return;}
    const result=await auth!.updateUser({password:String(data.get('password'))});setBusy(false);
    if(result.error)setError('No pudimos cambiar la contraseña. Pedí un enlace nuevo.');else onDone();
  }}><label htmlFor="new-pass">Contraseña nueva (al menos 12 caracteres)</label><input id="new-pass" name="password" type="password" autoComplete="new-password" minLength={12} required/><label htmlFor="confirm-pass">Repetir contraseña</label><input id="confirm-pass" name="confirmation" type="password" autoComplete="new-password" minLength={12} required/>{error&&<Message>{error}</Message>}<button className="button" disabled={busy}>{busy?'Guardando…':'Guardar contraseña'}</button></form></main>;
}
function AdminPanel({session}:{session:Session}) {
  const [courtId,setCourtId]=useState<CourtId>(5);
  return <CourtWorkspace key={courtId} session={session} courtId={courtId} onCourtChange={setCourtId}/>;
}
function CourtWorkspace({session,courtId,onCourtChange}:{session:Session;courtId:CourtId;onCourtChange:(id:CourtId)=>void}) {
  const [tab,setTab]=useState<Tab>('agenda'),[day,setDay]=useState(localDay()),[detailId,setDetailId]=useState<string|null>(null);
  const [createHour,setCreateHour]=useState<number|null>(null),[rainModal,setRainModal]=useState(false);
  const [blockHour,setBlockHour]=useState<number|null>(null),[newToken,setNewToken]=useState<string|null>(null);
  const [actionError,setActionError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const {data:identity,error:identityError,loading:identityLoading}=usePoll(signal=>api('admin/identity',{session,signal}),[session.access_token],60000);
  const {data,error,loading,refresh}=usePoll<Agenda>(signal=>identity?api('admin/agenda?day='+day+'&court_id='+courtId,{session,signal}):Promise.reject(new Error('Comprobando permisos…')),[day,courtId,session.access_token,!!identity]);
  const now=useClock(data?.server_now);
  const active=(data?.reservations||[]).filter(r=>r.status==='pending'||r.status==='confirmed');
  const closed=!!data?.blocks.some(b=>b.hour===null);
  const settings=data?.settings||defaultCourtSettings(courtId);
  const blocked=blockHour!==null&&!!data?.blocks.some(b=>b.hour===blockHour);
  async function changeBlock(hour:number|null,on:boolean) {
    setBusy(true);setActionError('');
    try {await api('admin/blocks',{session,body:{court_id:courtId,day,hour,active:on}});setRainModal(false);setBlockHour(null);setNotice(on?'Bloqueo guardado.':'Horarios reabiertos.');await refresh();}
    catch(e){setActionError(e instanceof Error?e.message:'No pudimos guardar el bloqueo.');}
    finally{setBusy(false);}
  }
  const received=(data?.reservations||[]).reduce((sum,r)=>sum+r.deposit_paid_cents,0);
  const refunds=(data?.reservations||[]).reduce((sum,r)=>sum+r.refunds.filter(f=>f.status==='completed').reduce((a,f)=>a+f.amount_cents,0),0);
  const balance=active.reduce((sum,r)=>sum+r.balance_cents,0);
  const titles={agenda:'LA AGENDA',history:'HISTORIAL DE RESERVAS',incidents:'INCIDENCIAS',settings:'PRECIOS Y SEÑA'};
  const sub={agenda:'Cada turno, cada equipo. Todo bajo control.',history:'Consultá reservas anteriores, vencidas y canceladas.',incidents:'Pagos y devoluciones que necesitan tu atención.',settings:'Los cambios se aplican a las nuevas reservas.'};
  return <div className="admin-app"><a className="skip-link" href="#admin-main">Ir al contenido</a>
    <aside className="sidebar"><Brand/><div className="workspace-label">Panel del canchero</div><nav aria-label="Administración">{tabs.map(({id,label,Icon})=><button key={id} className={tab===id?'active':''} aria-current={tab===id?'page':undefined} onClick={()=>{setTab(id);setActionError('');setNotice('');}}><Icon size={20}/>{label}{id==='incidents'&&!!data?.incidents.length&&<span className="nav-count">{data.incidents.length}</span>}</button>)}</nav><div className="sidebar-bottom"><a href="/" target="_blank" rel="noreferrer"><ExternalLink size={18}/> Ver página pública</a><div className="sidebar-user"><span className="user-avatar">{(session.user.email||'A')[0].toUpperCase()}</span><div><strong>Administrador</strong><small>{session.user.email}</small></div></div><button className="signout" onClick={()=>void auth?.signOut()}><LogOut size={18}/> Cerrar sesión</button></div></aside>
    <div className="admin-content"><header className="admin-topbar"><span className="topbar-location">Cancha YPF <span>/</span> {tabs.find(t=>t.id===tab)?.label}</span><div className="topbar-controls"><a href="/" target="_blank" rel="noreferrer">Página pública <ExternalLink size={15}/></a><button className="text-button mobile-signout" onClick={()=>void auth?.signOut()}>Cerrar sesión</button></div></header>
      <main id="admin-main"><div className="admin-heading"><div><h1>{titles[tab]}</h1><p>{sub[tab]}</p></div>{tab==='agenda'&&<button className="button primary" disabled={!identity||!data||!data.court.enabled} onClick={()=>setCreateHour(HOURS.find(h=>new Date(day+'T'+hourLabel(h)+':00-03:00').getTime()>now&&!active.some(r=>r.hour===h)&&!data?.blocks.some(b=>b.hour===null||b.hour===h))??15)}><Plus size={20}/> Nueva reserva</button>}</div>
      <CourtSelector value={courtId} onChange={onCourtChange} disabled={busy} courts={data?.courts}/>
      <p className="court-context">{courtName(courtId)}</p>
      {identityLoading&&<Spinner label="Verificando permisos…"/>}
      {identityError&&<Message>{identityError}</Message>}
      {identity&&<>
        {error&&<Message>{error} <button className="text-button" onClick={()=>void refresh()}>Reintentar</button></Message>}
        {actionError&&<Message>{actionError}</Message>}{notice&&<Message success>{notice}</Message>}
        {(tab==='agenda'||tab==='history')&&<>
          <div className="agenda-toolbar"><div className="agenda-date"><CalendarDays size={21}/><h2>{formatDay(day,true)}</h2></div><div className="toolbar-actions"><button className="button small secondary" onClick={()=>setDay(localDay(now))}>Hoy</button><DatePicker day={day} onChange={setDay}/><button className="icon-button" aria-label="Actualizar agenda" onClick={()=>void refresh()}><RefreshCw size={18}/></button></div></div>
          {tab==='agenda'&&<><section className="daily-summary" aria-label={"Resumen de "+courtName(courtId)+" del día"}><div><span><Users size={17}/> Reservas activas</span><strong>{active.length}<small>/ 9 turnos</small></strong></div><div><span><Check size={17}/> Señas recibidas</span><strong>{money(received)}</strong></div><div><span><History size={17}/> Devuelto</span><strong>{money(refunds)}</strong></div><div><span><CircleDollarSign size={17}/> Saldos pendientes</span><strong>{money(balance)}</strong></div></section>
          <div className={'weather-bar '+(closed?'closed':'')}><div><CloudRain size={23}/><span><strong>{closed?'Día cerrado por lluvia':'¿Se viene lluvia?'}</strong><small>{closed?active.length+' reservas activas afectadas. Conservá su gestión.':'Podés cerrar la fecha seleccionada para nuevas reservas.'}</small></span></div><button className="button small secondary" disabled={!data} onClick={()=>setRainModal(true)}>{closed?'Reabrir horarios':'Bloquear día por lluvia'}</button></div>
          <div className="agenda-table"><div className="agenda-table-header"><span>Horario</span><span>Reserva</span><span>Estado de la seña</span><span>Saldo pendiente</span><span/></div>
            {loading&&!data?<div className="loading-space"><Spinner label="Cargando agenda…"/></div>:HOURS.map(hour=>{
              const r=active.find(r=>r.hour===hour);
              const isBlocked=closed||data?.blocks.some(b=>b.hour===hour);
              const past=new Date(day+'T'+hourLabel(hour)+':00-03:00').getTime()<=now;
              return <button className={'agenda-row '+(r?'reserved':isBlocked?'blocked':'free')} key={hour} disabled={!data||(!r&&past)} onClick={()=>r?setDetailId(r.id):setBlockHour(hour)}>
                <span className="row-time"><strong>{hourLabel(hour)}</strong><small>{endLabel(hour)}</small></span>
                <span className="row-person">{r?<><strong>{r.full_name}</strong><small>{courtName(r.court_id)} · {r.phone}{r.source==='manual'?' · Manual':''}{r.no_expiry?' · Sin vencimiento':''}</small>{closed&&<small className="rain-label"><CloudRain size={14}/> Afectada por lluvia</small>}</>:<><strong>{isBlocked?'Horario bloqueado':past?'Turno finalizado':'Cancha libre'}</strong><small>{isBlocked?'No admite nuevas reservas':past?'Ya no se puede reservar':'Disponible para un nuevo partido'}</small></>}</span>
                <span className="row-status">{r?<Status reservation={r}/>:isBlocked?<LockedLabel/>:<span className={'status '+(past?'blocked':'available')}>{past?<Clock3Icon/>:<span className="available-dot"/>}{past?'Finalizado':'Disponible'}</span>}</span>
                <span className="row-balance">{r?<><strong>{money(r.balance_cents)}</strong><small>{r.balance_cents===0?'Total cobrado':'Por cobrar'}</small></>:<span>—</span>}</span><ChevronRight size={18} className="row-chevron"/>
              </button>;
            })}
          </div><div className="agenda-footer"><span><RefreshCw size={14}/> Actualización automática cada 15 segundos</span><span>Horario de Argentina · ARS</span></div></>}
          {tab==='history'&&<div className="history-list">{loading?<Spinner/>:!data?.reservations.length?<div className="empty"><History size={32}/><h3>No hay reservas en esta fecha</h3><p>Elegí otro día para consultar su historial.</p></div>:data.reservations.map(r=><button key={r.id} className="history-row" onClick={()=>setDetailId(r.id)}><span><strong>{courtName(r.court_id)} · {hourLabel(r.hour)} · {r.full_name}</strong><small>{r.code} · {r.phone}</small></span><Status reservation={r}/><ChevronRight size={18}/></button>)}</div>}
        </>}
        {tab==='incidents'&&<div className="incidents-list">{!data?.incidents.length?<div className="empty"><ShieldCheck size={36}/><h2>Sin incidencias pendientes</h2><p>Las situaciones que requieren gestión aparecen acá.</p></div>:data.incidents.map(i=><article key={i.id} className="incident"><TriangleAlert size={22}/><div><h3>{i.kind==='refund'?'Revisar devolución':i.kind==='additional_payment'?'Cobro adicional':i.kind==='late_payment'?'Pago fuera de plazo':'Revisar pago'}</h3><p>{i.message}</p><small>{i.court_name||courtName(courtId)} · {new Date(i.created_at).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})}</small><div className="button-row">{i.reservation_id&&<button className="button secondary small" onClick={()=>setDetailId(i.reservation_id)}>Ver reserva</button>}<button className="text-button" onClick={async()=>{try{await api('admin/incidents/resolve',{session,body:{id:i.id}});await refresh();}catch(e){setActionError(e instanceof Error?e.message:'No pudimos actualizar.');}}}>Marcar como gestionada</button></div></div></article>)}</div>}
        {tab==='settings'&&<Prices settings={settings} session={session} onDone={()=>{setNotice('Precios guardados para nuevas reservas.');void refresh();}}/>}
      </>}
      </main>
    </div>
    {detailId&&<ReservationDetail id={detailId} session={session} onClose={()=>{setDetailId(null);void refresh();}}/>}
    {createHour!==null&&<ManualReservation day={day} hour={createHour} session={session} settings={settings} onClose={()=>setCreateHour(null)} onDone={token=>{setCreateHour(null);setNewToken(token);void refresh();}}/>}
    {newToken&&<Modal title="Reserva manual creada" onClose={()=>setNewToken(null)}><Message success>{courtName(courtId)}: el turno quedó guardado. Compartí el enlace privado con el jugador para consultar el estado.</Message><CopyLink token={newToken}/><button className="button full" onClick={()=>setNewToken(null)}>Listo</button></Modal>}
    {rainModal&&<Modal title={closed?'Reabrir horarios':'Bloquear día por lluvia'} onClose={()=>!busy&&setRainModal(false)}><div className="confirm-date"><CalendarDays size={22}/><strong>{courtName(courtId)} · {formatDay(day,true)}</strong></div><p>{closed?'Se habilitan los horarios futuros libres. Las reservas existentes y los bloqueos individuales se conservan.':'¿Bloquear todos los horarios del día seleccionado? No se podrán realizar nuevas reservas para esta fecha. Las reservas existentes se conservarán para su gestión'}</p><p><strong>{active.length} reservas pendientes o confirmadas</strong> en esta fecha.</p>{actionError&&<Message>{actionError}</Message>}<div className="button-row"><button className="button secondary" disabled={busy} onClick={()=>setRainModal(false)}>Volver</button><button className="button" disabled={busy} onClick={()=>void changeBlock(null,!closed)}>{busy?'Guardando…':closed?'Reabrir horarios':'Confirmar bloqueo'}</button></div></Modal>}
    {blockHour!==null&&<Modal title="Gestionar horario" onClose={()=>!busy&&setBlockHour(null)}><SlotHeading day={day} hour={blockHour} courtId={courtId}/>{closed&&<Message>Esta fecha está cerrada por lluvia. Reabrí el día para habilitar turnos libres.</Message>}<div className="stack-actions"><button className="button" disabled={busy||closed||blocked} onClick={()=>{setCreateHour(blockHour);setBlockHour(null);}}><Plus size={18}/> Crear reserva manual</button><button className="button secondary" disabled={busy} onClick={()=>void changeBlock(blockHour,!blocked)}>{busy?'Guardando…':blocked?'Quitar bloqueo individual':'Bloquear este horario'}</button></div>{actionError&&<Message>{actionError}</Message>}</Modal>}
  </div>;
}
function Clock3Icon(){return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>;}
function ManualReservation({day,hour,session,settings,onClose,onDone}:{day:string;hour:number;session:Session;settings:Settings;onClose:()=>void;onDone:(token:string)=>void}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const request=useRef({request_id:crypto.randomUUID(),token:createSecret()});
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();setBusy(true);setError('');const form=new FormData(e.currentTarget);
    try {const result=await api('admin/reservations',{session,body:{...request.current,court_id:settings.court_id,day,quoted_total_cents:settings.total_cents,quoted_deposit_cents:settings.deposit_cents,hour:Number(form.get('hour')),full_name:form.get('name'),phone:form.get('phone'),no_expiry:form.get('no_expiry')==='on'}});onDone(result.token);}
    catch(e){setError(e instanceof Error?e.message:'No pudimos crear la reserva.');}
    finally{setBusy(false);}
  }
  return <Modal title="Nueva reserva manual" onClose={()=>!busy&&onClose()}><p><strong>{courtName(settings.court_id)}</strong> · {formatDay(day,true)} · {money(settings.total_cents)} el turno · Seña {money(settings.deposit_cents)}</p><form onSubmit={submit}><label htmlFor="manual-hour">Horario de inicio</label><select id="manual-hour" name="hour" defaultValue={hour} disabled={busy}>{HOURS.map(h=><option key={h} value={h}>{hourLabel(h)}</option>)}</select><label htmlFor="manual-name">Nombre y apellido</label><input id="manual-name" name="name" autoComplete="name" minLength={3} maxLength={100} required disabled={busy}/><label htmlFor="manual-phone">Teléfono con código de área</label><input id="manual-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required minLength={8} maxLength={30} disabled={busy}/><label className="checkbox-label"><input type="checkbox" name="no_expiry" disabled={busy}/><span>Mantener sin vencimiento de pago <small>Excepción manual explícita. El turno sigue sin permitir superposiciones.</small></span></label><p className="policy">Si no elegís la excepción, la reserva vence en {PAYMENT_WINDOW_MINUTES} minutos o al inicio del turno, lo que ocurra primero.</p>{error&&<Message>{error}</Message>}<button className="button full" disabled={busy}>{busy?<Spinner label="Guardando…"/>:'Crear reserva'}</button></form></Modal>;
}
function Prices({settings,session,onDone}:{settings:Settings;session:Session;onDone:()=>void}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  return <section className="prices-settings"><h2>EL VALOR DEL PARTIDO</h2><p className="court-context">{courtName(settings.court_id)}</p><p>Las reservas ya creadas conservan el precio acordado.</p><form key={settings.total_cents+':'+settings.deposit_cents} onSubmit={async e=>{
    e.preventDefault();setBusy(true);setError('');const form=new FormData(e.currentTarget);
    try{await api('admin/prices',{session,body:{court_id:settings.court_id,total_cents:Math.round(Number(form.get('total'))*100),deposit_cents:Math.round(Number(form.get('deposit'))*100)}});onDone();}
    catch(e){setError(e instanceof Error?e.message:'No pudimos guardar.');}finally{setBusy(false);}
  }}><label htmlFor="price-total">Precio total del turno (ARS)</label><input id="price-total" name="total" type="number" inputMode="numeric" min="1" max="1000000" step="1" defaultValue={settings.total_cents/100} required/><label htmlFor="price-deposit">Seña para reservar (ARS)</label><input id="price-deposit" name="deposit" type="number" inputMode="numeric" min="1" max="1000000" step="1" defaultValue={settings.deposit_cents/100} required/>{error&&<Message>{error}</Message>}<button className="button" disabled={busy}>{busy?'Guardando…':'Guardar nuevos precios'}</button></form></section>;
}
function auditDetail(detail:Record<string,unknown>){
  const labels:Record<string,string>={court_id:'Cancha',source:'Origen',no_expiry:'Vencimiento',amount_cents:'Importe',method:'Medio',kind:'Concepto',refund_cents:'A devolver',total_cents:'Precio total',deposit_cents:'Seña',day:'Fecha',hour:'Horario',active:'Disponibilidad',payment_id:'Pago MP',refund_id:'Devolución',status:'Estado',eligible:'Política',has_other_charges:'Otros cobros'};
  return Object.entries(detail).filter(([key])=>labels[key]).map(([key,value])=>{
    let text=String(value);
    if(key==='court_id')text=courtName(Number(value) as CourtId);
    else if(key.endsWith('_cents'))text=money(Number(value));
    else if(key==='method')text=methodLabels[text]||text;
    else if(key==='kind')text=({deposit:'Seña',balance:'Saldo',extra:'Cobro adicional'} as Record<string,string>)[text]||text;
    else if(key==='source')text=value==='public'?'Página pública':'Manual';
    else if(key==='no_expiry')text=value?'Sin vencimiento':'Plazo habitual';
    else if(key==='eligible')text=value?'Con devolución':'Sin devolución';
    else if(key==='active')text=value?'Bloqueado':'Habilitado';
    else if(key==='has_other_charges')text=value?'Registrados':'Sin otros cobros';
    else if(key==='hour')text=value===null?'Día completo':hourLabel(Number(value));
    else if(key==='day')text=formatDay(String(value),true);
    else if(key==='status')text=refundLabels[text]||attemptLabels[text]||'En verificación';
    return labels[key]+': '+text;
  }).join(' · ');
}
function ReservationDetail({id,session,onClose}:{id:string;session:Session;onClose:()=>void}) {
  const {data,error,loading,refresh}=usePoll<{server_now:string;reservation:Reservation}>(signal=>api('admin/detail?id='+id,{session,signal}),[id,session.access_token],10000);
  const now=useClock(data?.server_now);
  const [actionError,setActionError]=useState(''),[busy,setBusy]=useState(false),[chargeKind,setChargeKind]=useState<'deposit'|'balance'|null>(null);
  const chargeRequest=useRef(crypto.randomUUID());
  const [refundId,setRefundId]=useState<string|null>(null);
  const r=data?.reservation;
  async function recordCharge(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();if(!r||!chargeKind)return;const form=new FormData(e.currentTarget);setBusy(true);setActionError('');
    try {await api('admin/charges',{session,body:{id:r.id,request_id:chargeRequest.current,kind:chargeKind,method:form.get('method'),amount_cents:chargeKind==='deposit'?r.deposit_cents:Math.round(Number(form.get('amount'))*100)}});setChargeKind(null);await refresh();}
    catch(e){setActionError(e instanceof Error?e.message:'No pudimos guardar el cobro.');}
    finally{setBusy(false);}
  }
  return <Modal title="Detalle de la reserva" onClose={()=>!busy&&onClose()} wide>{loading&&<Spinner/>}{error&&<Message>{error}</Message>}{r&&<><div className="ticket-top"><strong>{r.code}</strong><Status reservation={r}/></div><SlotHeading day={r.day} hour={r.hour} courtId={r.court_id}/><div className="detail-person"><h3>{r.full_name}</h3><a href={'tel:'+r.phone}>{r.phone}</a><small>{r.source==='manual'?'Creada por el canchero':'Reserva pública'}</small></div>
    {r.affected_by_rain&&<Message>Reserva afectada por cierre por lluvia. Se conserva para su gestión.</Message>}
    <dl className="detail-grid"><div><dt>Estado de reserva</dt><dd>{{pending:'Pendiente',confirmed:'Confirmada',cancelled:'Cancelada',expired:'Vencida',needs_attention:'Requiere gestión'}[r.status]}</dd></div><div><dt>Estado de pago</dt><dd>{paymentLabels[r.payment_status]}</dd></div><div><dt>Precio acordado</dt><dd>{money(r.total_cents)}</dd></div><div><dt>Seña recibida / acordada</dt><dd>{money(r.deposit_paid_cents)} / {money(r.deposit_cents)}</dd></div><div><dt>Otros cobros</dt><dd>{money(r.paid_cents-r.deposit_paid_cents)}</dd></div><div><dt>Saldo pendiente</dt><dd><strong>{money(r.balance_cents)}</strong></dd></div></dl>
    {r.status==='pending'&&<p className="policy">{r.no_expiry?'Excepción manual: sin vencimiento de pago.':r.expires_at&&Date.parse(r.expires_at)>now?'Plazo restante: '+Math.max(0,Math.ceil((Date.parse(r.expires_at)-now)/60000))+' minutos.':'Plazo terminado; conciliando antes de liberar.'}</p>}
    {actionError&&<Message>{actionError}</Message>}
    {(r.status==='confirmed'||r.status==='pending')&&r.balance_cents>0&&<div className="button-row">{r.deposit_paid_cents===0?<button className="button" onClick={()=>{setChargeKind('deposit');chargeRequest.current=crypto.randomUUID();}}>Registrar seña</button>:<button className="button" onClick={()=>{setChargeKind('balance');chargeRequest.current=crypto.randomUUID();}}>Registrar cobro de saldo</button>}</div>}
    {chargeKind&&<form className="inline-form" onSubmit={recordCharge}><h3>{chargeKind==='deposit'?'Registrar seña de '+money(r.deposit_cents):'Registrar cobro del saldo'}</h3>{chargeKind==='balance'&&<><label htmlFor="charge-amount">Importe cobrado (ARS)</label><input id="charge-amount" name="amount" type="number" inputMode="decimal" min="1" step="0.01" max={r.balance_cents/100} defaultValue={r.balance_cents/100} required/></>}<label htmlFor="charge-method">Medio de pago</label><select name="method" id="charge-method"><option value="cash">Efectivo</option><option value="transfer">Transferencia</option><option value="other">Otro medio</option></select><div className="button-row"><button className="button" disabled={busy}>{busy?'Guardando…':'Confirmar cobro recibido'}</button><button type="button" className="button secondary" disabled={busy} onClick={()=>setChargeKind(null)}>Volver</button></div></form>}
    {r.charges.length>0&&<section className="detail-section"><h3>Cobros registrados</h3>{r.charges.map(c=><div className="ledger-row" key={c.id}><div><strong>{c.kind==='deposit'?'Seña':c.kind==='balance'?'Saldo':'Cobro adicional'}</strong><span>{methodLabels[c.method]} · {new Date(c.created_at).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})}</span>{c.provider_id&&<small>Pago MP: {c.provider_id}</small>}</div><strong>{money(c.amount_cents)}</strong></div>)}</section>}
    {r.attempts.length>0&&<details><summary>Intentos de Mercado Pago</summary>{r.attempts.map(a=><p key={a.provider_id} className="fineprint">Pago {a.provider_id} · {attemptLabels[a.status]||'En verificación'} · {new Date(a.provider_updated_at).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})}</p>)}</details>}
    {r.refunds.length>0&&<section className="detail-section"><h3>Devoluciones</h3>{r.refunds.map(f=><div className="refund-admin" key={f.id}><strong>{money(f.amount_cents)} · {refundLabels[f.status]}</strong>{f.method&&<p>{f.method}</p>}{f.provider_refund_id&&<small>Reembolso MP: {f.provider_refund_id}</small>}{f.status==='manual_pending'&&<button className="button small secondary" onClick={()=>setRefundId(f.id)}>Registrar devolución completada</button>}{(f.status==='error'||f.status==='pending')&&<button className="button small secondary" disabled={busy} onClick={async()=>{setBusy(true);try{await api('admin/refund/retry',{session,body:{id:f.id}});await refresh();}catch(e){setActionError(e instanceof Error?e.message:'No pudimos reintentar.');}finally{setBusy(false);}}}>Reintentar devolución</button>}</div>)}</section>}
    {refundId&&<form className="inline-form" onSubmit={async e=>{e.preventDefault();const form=new FormData(e.currentTarget);setBusy(true);try{await api('admin/refund/complete',{session,body:{id:refundId,method:form.get('method')}});setRefundId(null);await refresh();}catch(e){setActionError(e instanceof Error?e.message:'No pudimos guardar.');}finally{setBusy(false);}}}><label htmlFor="refund-method">¿Cómo completaste la devolución?</label><input id="refund-method" name="method" minLength={3} maxLength={100} placeholder="Ej. Efectivo, entregado al jugador" required/><button className="button" disabled={busy}>Confirmar devolución realizada</button></form>}
    {r.incidents.filter(i=>!i.resolved_at).map(i=><Message key={i.id}>{i.message}</Message>)}
    <section className="detail-section"><h3>Historial de cambios</h3><ol className="audit-list">{r.history.map(a=><li key={a.id}><strong>{a.action}</strong><small>{new Date(a.created_at).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'})} · {a.actor_id?'Administrador '+a.actor_id.slice(0,8):'Sistema / enlace privado'}</small>{Object.keys(a.detail).length>0&&<small>{auditDetail(a.detail)}</small>}</li>)}</ol></section>
    {(r.status==='pending'||r.status==='confirmed')&&<Cancellation reservation={r} session={session} onDone={()=>void refresh()}/>}
  </>}</Modal>;
}

