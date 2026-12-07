import { PGlite } from '@electric-sql/pglite';
import { readFile,readdir } from 'node:fs/promises';
import { randomUUID,createHash } from 'node:crypto';
import { beforeAll,beforeEach,afterAll,describe,expect,it } from 'vitest';
let db:PGlite;
const actor=randomUUID(),outsider=randomUUID();
let day:string;
async function command<T=any>(action:string,p:Record<string,unknown>={},who:string|null=null):Promise<T> {
  const result=await db.query<{result:T}>('select public.cm_command($1,$2::jsonb,$3::uuid) as result',[action,JSON.stringify(p),who]);return result.rows[0].result;
}
function input(hour=15,court_id=5) {return {court_id,day,hour,full_name:'Jugador de prueba',phone:'+5493415551234',token_hash:createHash('sha256').update(randomUUID()).digest('hex'),request_id:randomUUID(),accepted_policy:true};}
async function reserve(hour=15,manual=false,no_expiry=false,court_id=5) {return command(manual?'admin_reserve':'reserve',{...input(hour,court_id),no_expiry},manual?actor:null);}
async function event(r:any,status='approved',provider_id='123',time='2026-12-03T18:00:00Z') {
  return command('payment_event',{reservation_id:r.id,provider_id,status,amount_cents:500000,updated_at:time});
}
async function age(r:any,minutes=31) {await db.query("update cm_reservations set expires_at=clock_timestamp()-make_interval(mins=>$1) where id=$2",[minutes,r.id]);}
beforeAll(async()=>{
  db=new PGlite();
  await db.exec("create schema auth; create table auth.users(id uuid primary key,email text); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;");
  const dir=new URL('../supabase/migrations/',import.meta.url);
  for(const file of (await readdir(dir)).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL(file,dir),'utf8'));
  await db.query('insert into auth.users(id,email) values($1,$2),($3,$4)',[actor,'admin@example.invalid',outsider,'user@example.invalid']);
  const result=await db.query<{day:string}>("select ((clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date+2)::text as day");
  day=result.rows[0].day;
},60000);
beforeEach(async()=>{
  await db.exec('truncate cm_settings,cm_admins,cm_blocks,cm_reservations,cm_payment_attempts,cm_checkouts,cm_charges,cm_refunds,cm_incidents,cm_audit,cm_rate_limits restart identity cascade; insert into cm_settings(id,court_id,total_cents,deposit_cents) values(true,5,2000000,500000),(true,7,2500000,500000); update cm_courts set enabled=true;');
  await db.query('insert into cm_admins(user_id) values($1)',[actor]);
});
afterAll(async()=>{await db?.close();});
describe('dos canchas independientes',()=>{
  it('reserva el mismo horario en ambas canchas con sus importes propios',async()=>{
    const [a,b]=await Promise.all([reserve(19),reserve(19,false,false,7)]);
    expect(a.court_id).toBe(5);expect(b.court_id).toBe(7);expect(b.court_name).toBe('Fútbol 7');
    expect(a.total_cents).toBe(2000000);expect(b.total_cents).toBe(2500000);expect(b.deposit_cents).toBe(500000);
    await expect(reserve(19,false,false,7)).rejects.toThrow('SLOT_TAKEN');
  });
  it('el bloqueo por lluvia, su reapertura y los bloqueos individuales se limitan a la cancha',async()=>{
    await command('admin_block',{court_id:7,day,hour:18,active:true},actor);
    await command('admin_block',{court_id:7,day,hour:null,active:true},actor);
    expect((await command('availability',{court_id:5,day})).rain_closed).toBe(false);
    expect((await command('availability',{court_id:7,day})).rain_closed).toBe(true);
    await expect(reserve(19,false,false,7)).rejects.toThrow('SLOT_BLOCKED');
    await reserve(19);
    await command('admin_block',{court_id:7,day,hour:null,active:false},actor);
    const slots=(await command('availability',{court_id:7,day})).slots;
    expect(slots.find((s:any)=>s.hour===18).blocked).toBe(true);expect(slots.find((s:any)=>s.hour===19).blocked).toBe(false);
  });
  it('el bloqueo de un horario no altera el mismo horario de la otra cancha',async()=>{
    await command('admin_block',{court_id:5,day,hour:19,active:true},actor);
    await expect(reserve(19)).rejects.toThrow('SLOT_BLOCKED');await reserve(19,false,false,7);
  });
  it('las reservas manuales y su seña y saldo se registran en la cancha correcta',async()=>{
    const a=await reserve(19,true,false,7),b=await reserve(19,true);
    await command('admin_charge',{id:a.id,request_id:randomUUID(),kind:'deposit',method:'cash',amount_cents:500000},actor);
    const paid=await command('admin_charge',{id:a.id,request_id:randomUUID(),kind:'balance',method:'cash',amount_cents:2000000},actor);
    expect(paid.balance_cents).toBe(0);expect(paid.court_id).toBe(7);
    const agenda=await command('admin_agenda',{court_id:5,day},actor);
    expect(agenda.reservations).toHaveLength(1);expect(agenda.reservations[0].id).toBe(b.id);expect(agenda.reservations[0].paid_cents).toBe(0);
  });
  it('la agenda, historial e incidencias se filtran por cancha',async()=>{
    const a=await reserve(19),b=await reserve(19,false,false,7);
    await command('incident',{id:b.id,kind:'qa',reference:'qa',message:'Incidencia de prueba'});
    const five=await command('admin_agenda',{court_id:5,day},actor),seven=await command('admin_agenda',{court_id:7,day},actor);
    expect(five.reservations.map((r:any)=>r.id)).toEqual([a.id]);expect(five.incidents).toHaveLength(0);
    expect(seven.reservations.map((r:any)=>r.id)).toEqual([b.id]);expect(seven.incidents[0].court_id).toBe(7);
  });
  it('los precios cambian solo para nuevas reservas de la cancha elegida',async()=>{
    const old=await reserve(19,false,false,7);
    await command('admin_prices',{court_id:7,total_cents:2700000,deposit_cents:600000},actor);
    const next=await reserve(20,false,false,7),five=await reserve(20);
    expect(next.total_cents).toBe(2700000);expect(five.total_cents).toBe(2000000);
    expect((await command('read',{token_hash:(await db.query<any>('select token_hash from cm_reservations where id=$1',[old.id])).rows[0].token_hash})).reservation.total_cents).toBe(2500000);
    await expect(command('reserve',{...input(21,7),quoted_total_cents:2500000,quoted_deposit_cents:500000})).rejects.toThrow('PRICE_CHANGED');
  });
  it('una solicitud antigua sin cancha sigue reservando Fútbol 5 y el enlace no depende del selector',async()=>{
    const {court_id,...legacy}=input();const r=await command('reserve',legacy);
    const read=await command('read',{token_hash:legacy.token_hash,court_id:7});expect(read.reservation.id).toBe(r.id);expect(read.reservation.court_id).toBe(5);
  });
  it('una clave de idempotencia no puede trasladar una reserva a la otra cancha',async()=>{
    const p=input();await command('reserve',p);await expect(command('reserve',{...p,court_id:7})).rejects.toThrow('IDEMPOTENCY_CONFLICT');
  });
  it('un pago tardío considera ocupación de su cancha y no la de la otra',async()=>{
    const seven=await reserve(19,false,false,7);await age(seven);
    await db.query("update cm_reservations set status='expired' where id=$1",[seven.id]);await reserve(19);
    await event(seven);const r=await command('admin_detail',{id:seven.id},actor);
    expect(r.reservation.status).toBe('confirmed');expect(r.reservation.balance_cents).toBe(2000000);
  });
  it('cancelar o vencer una reserva no afecta la reserva paralela',async()=>{
    const a=await reserve(19),b=await reserve(19,false,false,7);await event(a);
    const quote=await command('admin_cancel_quote',{id:a.id},actor);
    await command('admin_cancel',{id:a.id,expected_eligible:quote.eligible,expected_refund_cents:quote.refund_cents},actor);
    expect((await command('admin_detail',{id:b.id},actor)).reservation.status).toBe('pending');
    await age(b);await db.query("update cm_reservations set reconciled_at=clock_timestamp(),reconciliation_ok=true where id=$1",[b.id]);await command('expire');
    expect((await command('admin_detail',{id:a.id},actor)).reservation.status).toBe('cancelled');
  });
  it('una cancha deshabilitada y una cancha inexistente no aceptan reservas',async()=>{
    await db.exec('update cm_courts set enabled=false where id=7');
    await expect(reserve(19,true,false,7)).rejects.toThrow('COURT_DISABLED');await expect(reserve(19,false,false,9)).rejects.toThrow('COURT_NOT_FOUND');
  });
});
describe('reservas transaccionales sobre PostgreSQL',()=>{
  it('crea retención con importes inmutables y fecha de vencimiento',async()=>{
    const r=await reserve();expect(r.total_cents).toBe(2000000);expect(r.deposit_cents).toBe(500000);expect(r.balance_cents).toBe(2000000);
    expect(Date.parse(r.expires_at)-Date.parse(r.created_at)).toBe(15*60_000);expect(r.status).toBe('pending');
  });
  it('dos solicitudes simultáneas obtienen un solo turno',async()=>{
    const result=await Promise.allSettled([reserve(),reserve()]);expect(result.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(result.filter(x=>x.status==='rejected')).toHaveLength(1);
  });
  it('una reserva manual y una pública comparten exclusividad',async()=>{
    const result=await Promise.allSettled([reserve(15,true),reserve(15)]);expect(result.filter(x=>x.status==='fulfilled')).toHaveLength(1);
  });
  it('la restricción SQL también impide saltarse la API',async()=>{
    const r=await reserve();
    await expect(db.query("insert into cm_reservations(id,code,request_id,token_hash,day,hour,start_at,end_at,full_name,phone,status,source,total_cents,deposit_cents,expires_at) select gen_random_uuid(),'CM-QA',gen_random_uuid(),repeat('b',64),day,hour,start_at,end_at,full_name,phone,status,source,total_cents,deposit_cents,expires_at from cm_reservations where id=$1",[r.id])).rejects.toThrow(/cm_one_reservation_per_slot/);
  });
  it('reintentar la creación no duplica reserva ni reinicia plazo',async()=>{
    const p=input();const a=await command('reserve',p);const b=await command('reserve',p);expect(b.id).toBe(a.id);expect(b.expires_at).toBe(a.expires_at);
  });
  it('las reservas manuales también tienen 15 minutos si no hay excepción',async()=>{
    const r=await reserve(15,true);
    expect(Date.parse(r.expires_at)-Date.parse(r.created_at)).toBe(15*60_000);
  });
  it('reintentar una reserva anterior conserva su vencimiento guardado',async()=>{
    const p=input();const r=await command('reserve',p);
    await db.query("update cm_reservations set expires_at=created_at+interval '30 minutes' where id=$1",[r.id]);
    const retried=await command('reserve',p);
    expect(Date.parse(retried.expires_at)-Date.parse(retried.created_at)).toBe(30*60_000);
  });
  it('rechaza un formulario con fecha pasada aunque estuviera abierto',async()=>{
    const old={...input(),day:'2020-01-01'};await expect(command('reserve',old)).rejects.toThrow('SLOT_STARTED');
    await expect(command('admin_reserve',{...old,no_expiry:true},actor)).rejects.toThrow('SLOT_STARTED');
  });
  it('recorta el plazo al inicio con la misma regla SQL usada por reservas',async()=>{
    const r=await db.query<{deadline:string}>("select cm_payment_deadline('2026-12-03T20:55:00-03:00','2026-12-03T21:00:00-03:00')::text as deadline");expect(Date.parse(r.rows[0].deadline)).toBe(Date.parse('2026-12-03T21:00:00-03:00'));
  });
  it('vence en el servidor, sin depender de un navegador',async()=>{
    const r=await reserve();await age(r);await command('reconciled',{id:r.id,ok:true});await command('expire');const state=await command('read',{token_hash:r.token_hash||'unused'}).catch(()=>null);
    const status=await db.query<{status:string}>('select status from cm_reservations where id=$1',[r.id]);expect(status.rows[0].status).toBe('expired');expect((await reserve()).id).not.toBe(r.id);
  });
  it('un pago en procesamiento conserva el turno antes del límite y luego registra incidencia',async()=>{
    const r=await reserve();await age(r);await event(r,'in_process');await command('reconciled',{id:r.id,ok:true});await command('expire');await expect(reserve()).rejects.toThrow('SLOT_TAKEN');
    await age(r,121);await command('expire');expect((await reserve()).id).not.toBe(r.id);
    expect((await db.query('select * from cm_incidents')).rows).toHaveLength(1);
  });
  it('una falla de conciliación no libera inmediatamente y no bloquea indefinidamente',async()=>{
    const r=await reserve();await age(r,1);await command('reconciled',{id:r.id,ok:false});await command('expire');await expect(reserve()).rejects.toThrow('SLOT_TAKEN');
    await age(r,16);await command('expire');expect((await reserve()).id).not.toBe(r.id);
  });
  it('la excepción manual no vence y se identifica',async()=>{
    const r=await reserve(15,true,true);await command('expire');expect(r.no_expiry).toBe(true);expect(r.expires_at).toBeNull();await expect(reserve()).rejects.toThrow('SLOT_TAKEN');
  });
  it('cambiar precios no modifica reservas anteriores',async()=>{
    const a=await reserve();await command('admin_prices',{total_cents:3000000,deposit_cents:700000},actor);const b=await reserve(16);
    expect(a.total_cents).toBe(2000000);expect(b.total_cents).toBe(3000000);expect(b.deposit_cents).toBe(700000);
  });
});
describe('pagos, idempotencia y conciliación',()=>{
  it('un pago aprobado registra la seña y conserva ARS 15.000 de saldo',async()=>{
    const r=await reserve();await event(r);const full=(await command('admin_detail',{id:r.id},actor)).reservation;expect(full.status).toBe('confirmed');expect(full.deposit_paid_cents).toBe(500000);expect(full.balance_cents).toBe(1500000);
  });
  it('rechazo y reintento conservan reserva y plazo',async()=>{
    const r=await reserve();await event(r,'rejected','123');await event(r,'approved','124');const full=(await command('admin_detail',{id:r.id},actor)).reservation;expect(full.id).toBe(r.id);expect(full.expires_at).toBe(r.expires_at);expect(full.charges).toHaveLength(1);
  });
  it('notificaciones repetidas y fuera de orden no duplican ni revierten cobros',async()=>{
    const r=await reserve();await event(r,'approved','123','2026-12-03T18:10:00Z');await event(r,'approved','123','2026-12-03T18:10:00Z');await event(r,'rejected','123','2026-12-03T18:00:00Z');
    const full=(await command('admin_detail',{id:r.id},actor)).reservation;expect(full.charges).toHaveLength(1);expect(full.payment_status).toBe('approved');expect(full.attempts[0].status).toBe('approved');
  });
  it('aprobación tardía con turno ocupado requiere gestión y no confirma dos',async()=>{
    const r=await reserve();await age(r);await command('reconciled',{id:r.id,ok:true});await command('expire');const other=await reserve();await event(r);
    const full=(await command('admin_detail',{id:r.id},actor)).reservation;expect(full.status).toBe('needs_attention');expect(full.charges).toHaveLength(1);expect(full.incidents[0].kind).toBe('late_payment');
    expect((await db.query('select id from cm_reservations where status in (\'pending\',\'confirmed\')')).rows).toEqual([{id:other.id}]);
  });
  it('aprobación tardía puede recuperar un turno futuro libre',async()=>{
    const r=await reserve();await age(r);await command('reconciled',{id:r.id,ok:true});await command('expire');await event(r);expect((await command('admin_detail',{id:r.id},actor)).reservation.status).toBe('confirmed');
  });
  it('detecta pagos adicionales sin ocultar el primero',async()=>{
    const r=await reserve();await event(r,'approved','123');await event(r,'approved','124');const full=(await command('admin_detail',{id:r.id},actor)).reservation;
    expect(full.charges).toHaveLength(2);expect(full.incidents[0].kind).toBe('additional_payment');expect(full.deposit_paid_cents).toBe(500000);
  });
  it('registra seña y saldo manuales una sola vez',async()=>{
    const r=await reserve(15,true);const deposit={id:r.id,request_id:randomUUID(),amount_cents:500000,kind:'deposit',method:'cash'};
    await command('admin_charge',deposit,actor);await command('admin_charge',deposit,actor);const full=await command('admin_charge',{id:r.id,request_id:randomUUID(),amount_cents:1500000,kind:'balance',method:'transfer'},actor);
    expect(full.charges).toHaveLength(2);expect(full.balance_cents).toBe(0);expect(full.deposit_paid_cents).toBe(500000);
  });
});
describe('cancelación y devolución',()=>{
  it.each([[61,true],[60,true],[59,false]])('regla SQL inclusiva a %i minutos',async(minutes,expected)=>{
    const result=await db.query<{eligible:boolean}>("select cm_refund_eligible('2026-12-03T21:00:00-03:00'::timestamptz,'2026-12-03T21:00:00-03:00'::timestamptz-make_interval(mins=>$1)) as eligible",[minutes]);expect(result.rows[0].eligible).toBe(expected);
  });
  it('si cambia la condición exige confirmar de nuevo y conserva reserva',async()=>{
    const r=await reserve();await event(r);const result=await command('admin_cancel',{id:r.id,expected_eligible:false,expected_refund_cents:0},actor);
    expect(result.condition_changed).toBe(true);expect(result.quote.refund_cents).toBe(500000);expect((await command('admin_detail',{id:r.id},actor)).reservation.status).toBe('confirmed');
  });
  it('una reserva sin pagos no crea devolución',async()=>{
    const r=await reserve();await command('admin_cancel',{id:r.id,expected_eligible:true,expected_refund_cents:0},actor);expect((await db.query('select * from cm_refunds')).rows).toHaveLength(0);expect((await reserve()).id).not.toBe(r.id);
  });
  it('reembolso fallido se reintenta con una sola clave e ignora respuestas de un lease antiguo',async()=>{
    const r=await reserve();await event(r);const cancelled=await command('admin_cancel',{id:r.id,expected_eligible:true,expected_refund_cents:500000},actor);const id=cancelled.reservation.refunds[0].id,lease=randomUUID();
    const a=await command('refund_claim',{id,lease_id:lease});await command('refund_result',{id,lease_id:lease,status:'error'});
    const next=randomUUID(),b=await command('refund_claim',{id,lease_id:next});expect(b.idempotency_key).toBe(a.idempotency_key);
    await command('refund_result',{id,lease_id:lease,status:'completed'});expect((await db.query<{status:string}>('select status from cm_refunds')).rows[0].status).toBe('processing');
    await command('refund_result',{id,lease_id:next,status:'completed',provider_refund_id:'321'});expect((await db.query('select * from cm_refunds')).rows).toHaveLength(1);
  });
  it('seña en efectivo genera devolución manual que se completa y audita',async()=>{
    const r=await reserve(15,true);await command('admin_charge',{id:r.id,request_id:randomUUID(),amount_cents:500000,kind:'deposit',method:'cash'},actor);
    const result=await command('admin_cancel',{id:r.id,expected_eligible:true,expected_refund_cents:500000},actor);const f=result.reservation.refunds[0];expect(f.status).toBe('manual_pending');
    await command('admin_refund_complete',{id:f.id,method:'Efectivo entregado al jugador'},actor);const full=(await command('admin_detail',{id:r.id},actor)).reservation;expect(full.refunds[0].status).toBe('completed');expect(full.history.some((x:any)=>x.action==='Devolución manual completada')).toBe(true);
  });
});
describe('lluvia, disponibilidad y privacidad',()=>{
  it('bloquear un día conserva reservas y pagos; reapertura respeta bloqueos individuales',async()=>{
    const r=await reserve();await event(r);await command('admin_block',{day,hour:17,active:true},actor);await command('admin_block',{day,hour:null,active:true},actor);
    expect((await command('availability',{day})).rain_closed).toBe(true);await expect(reserve(16)).rejects.toThrow('SLOT_BLOCKED');
    await command('admin_block',{day,hour:null,active:false},actor);await expect(reserve(17)).rejects.toThrow('SLOT_BLOCKED');expect((await reserve(16)).status).toBe('pending');
    const full=(await command('admin_detail',{id:r.id},actor)).reservation;expect(full.status).toBe('confirmed');expect(full.charges).toHaveLength(1);expect(full.refunds).toHaveLength(0);
  });
  it('pago de una reserva anterior al cierre se conserva y marca afectación por lluvia',async()=>{
    const r=await reserve();await command('admin_block',{day,hour:null,active:true},actor);await event(r);
    const full=(await command('admin_detail',{id:r.id},actor)).reservation;expect(full.status).toBe('confirmed');expect(full.affected_by_rain).toBe(true);
  });
  it('disponibilidad pública nunca contiene contactos o importes de otras reservas',async()=>{
    await reserve();const result=await command('availability',{day});const text=JSON.stringify(result);expect(text).not.toContain('Jugador de prueba');expect(text).not.toContain('+549');expect(text).not.toContain('token_hash');expect(result.slots).toHaveLength(9);
    const last=result.slots.at(-1);expect(last.hour).toBe(23);expect(Date.parse(last.end_at)-Date.parse(last.start_at)).toBe(3600000);expect(new Date(last.end_at).getUTCHours()).toBe(3);
  });
  it('todas las horas de una fecha pasada siguen visibles con X',async()=>{
    const result=await command('availability',{day:'2020-01-01'});expect(result.slots).toHaveLength(9);expect(result.slots.every((s:any)=>s.elapsed)).toBe(true);
  });
  it('registrarse no otorga rol administrador',async()=>await expect(command('admin_agenda',{day},outsider)).rejects.toThrow('FORBIDDEN'));
  it('no se consulta una reserva por nombre, teléfono ni ID',async()=>{
    const r=await reserve();await expect(command('read',{id:r.id,full_name:r.full_name,phone:r.phone})).rejects.toThrow('NOT_FOUND');
  });
  it('anon y authenticated no leen tablas ni invocan RPC',async()=>{
    for(const role of ['anon','authenticated']){
      await db.exec('set role '+role);
      try {await expect(db.query('select * from cm_reservations')).rejects.toThrow(/permission denied/);await expect(db.query("select cm_command('availability','{}',null)")).rejects.toThrow(/permission denied/);}
      finally{await db.exec('reset role');}
    }
  });
});


describe('protecciones en cambios concurrentes de condiciones',()=>{
  it('rechaza reservar con un precio que cambió después de abrir el formulario',async()=>{
    const p={...input(),quoted_total_cents:2000000,quoted_deposit_cents:500000};
    await command('admin_prices',{total_cents:2500000,deposit_cents:600000},actor);
    await expect(command('reserve',p)).rejects.toThrow('PRICE_CHANGED');
    expect((await db.query('select * from cm_reservations')).rows).toHaveLength(0);
  });
  it('la tarea programada vuelve a conciliar reservas vencidas para detectar aprobaciones tardías',async()=>{
    const r=await reserve();await age(r);await command('reconciled',{id:r.id,ok:true});await command('expire');
    await db.query("update cm_reservations set reconciled_at=clock_timestamp()-interval '6 minutes' where id=$1",[r.id]);
    const due=await command('due');expect(due.some((x:any)=>x.id===r.id)).toBe(true);
  });
  it('una aprobación tard�a no recupera un turno bloqueado',async()=>{
    const r=await reserve();await age(r);await command('reconciled',{id:r.id,ok:true});await command('expire');
    await command('admin_block',{day,hour:15,active:true},actor);await event(r);
    expect((await command('admin_detail',{id:r.id},actor)).reservation.status).toBe('needs_attention');
  });
  it('otros cobros no se devuelven aplicando una política inventada',async()=>{
    const r=await reserve(15,true);
    await command('admin_charge',{id:r.id,request_id:randomUUID(),amount_cents:500000,kind:'deposit',method:'cash'},actor);
    await command('admin_charge',{id:r.id,request_id:randomUUID(),amount_cents:1500000,kind:'balance',method:'cash'},actor);
    const result=await command('admin_cancel',{id:r.id,expected_eligible:true,expected_refund_cents:500000},actor);
    expect(result.reservation.refunds).toHaveLength(1);expect(result.reservation.refunds[0].amount_cents).toBe(500000);
    expect(result.reservation.incidents.some((x:any)=>x.kind==='other_charges')).toBe(true);
  });
});

