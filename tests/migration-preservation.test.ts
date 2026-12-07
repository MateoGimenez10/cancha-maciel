import { PGlite } from '@electric-sql/pglite';
import { readFile,readdir } from 'node:fs/promises';
import { randomUUID,createHash } from 'node:crypto';
import { expect,it } from 'vitest';

it('migra reservas, precios, pagos, devoluciones y enlaces anteriores sin perder datos',async()=>{
  const db=new PGlite();
  try {
    await db.exec("create schema auth; create table auth.users(id uuid primary key,email text); create role anon; create role authenticated; create role service_role bypassrls;");
    const dir=new URL('../supabase/migrations/',import.meta.url);
    const migrations=(await readdir(dir)).filter(f=>f.endsWith('.sql')).sort();
    for(const file of migrations.slice(0,-1))await db.exec(await readFile(new URL(file,dir),'utf8'));
    const actor=randomUUID();
    await db.query('insert into auth.users values($1,$2)',[actor,'owner@example.invalid']);
    await db.query('insert into cm_admins(user_id) values($1)',[actor]);
    await db.exec('update cm_settings set total_cents=2400000,deposit_cents=600000');
    const day=(await db.query<any>("select ((clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date+2)::text as day")).rows[0].day;
    const command=async(action:string,p:any={},who:string|null=null)=>(await db.query<any>('select cm_command($1,$2::jsonb,$3::uuid) as data',[action,JSON.stringify(p),who])).rows[0].data;
    const token=createHash('sha256').update(randomUUID()).digest('hex');
    const first=await command('admin_reserve',{day,hour:19,full_name:'Equipo histórico',phone:'+5493415551234',request_id:randomUUID(),token_hash:token,no_expiry:false},actor);
    await command('payment_event',{reservation_id:first.id,provider_id:'9876',status:'approved',amount_cents:600000,updated_at:new Date().toISOString()});
    await db.query("insert into cm_checkouts(reservation_id,preference_id,checkout_url) values($1,'previous-preference','https://www.mercadopago.com.ar/previous-checkout')",[first.id]);
    const second=await command('admin_reserve',{day,hour:20,full_name:'Reserva cancelada',phone:'+5493415559999',request_id:randomUUID(),token_hash:createHash('sha256').update(randomUUID()).digest('hex'),no_expiry:true},actor);
    await command('admin_charge',{id:second.id,kind:'deposit',method:'cash',amount_cents:600000,request_id:randomUUID()},actor);
    await command('admin_cancel',{id:second.id,expected_eligible:true,expected_refund_cents:600000},actor);
    await command('admin_block',{day,hour:null,active:true},actor);
    const tables=['cm_reservations','cm_blocks','cm_charges','cm_refunds','cm_payment_attempts','cm_checkouts','cm_audit','cm_admins'];
    const snapshot=async()=>Object.fromEntries(await Promise.all(tables.map(async table=>[table,(await db.query<any>(`select to_jsonb(t)-'court_id' as data from ${table} t order by to_jsonb(t)::text`)).rows.map(x=>x.data)])));
    const before=await snapshot();
    const originalSettings=(await db.query<any>('select to_jsonb(s) as data from cm_settings s')).rows[0].data;
    await db.exec(await readFile(new URL(migrations.at(-1)!,dir),'utf8'));
    expect(await snapshot()).toEqual(before);
    const five=(await db.query<any>('select to_jsonb(s) as data from cm_settings s where court_id=5')).rows[0].data;
    expect(five).toEqual({...originalSettings,name:'Cancha YPF',court_id:5});
    const seven=(await command('availability',{day,court_id:7}));
    expect(seven.settings.total_cents).toBe(2500000);expect(seven.settings.deposit_cents).toBe(500000);
    expect(seven.rain_closed).toBe(false);expect(seven.slots.find((s:any)=>s.hour===19).reserved).toBe(false);
    const legacy=await command('read',{token_hash:token,court_id:7});
    expect(legacy.reservation.id).toBe(first.id);expect(legacy.reservation.court_id).toBe(5);
    expect(legacy.reservation.paid_cents).toBe(600000);expect(legacy.reservation.balance_cents).toBe(1800000);
    expect(legacy.reservation.affected_by_rain).toBe(true);
    expect((await db.query<any>('select distinct court_id from cm_reservations')).rows).toEqual([{court_id:5}]);
    await db.exec('set role anon');
    await expect(db.query('select * from cm_courts')).rejects.toThrow(/permission denied/);
    await db.exec('reset role');
  } finally {await db.close();}
},60000);
