// Prueba opcional de carrera con DOS CONEXIONES PostgreSQL independientes, solo en localhost.
import pg from 'pg';
import { readdir,readFile } from 'node:fs/promises';
import { randomUUID,createHash } from 'node:crypto';
import assert from 'node:assert/strict';
try{process.loadEnvFile('.env');}catch{}
const target=process.env.TEST_DATABASE_URL;
if(!target)throw new Error('Configurá TEST_DATABASE_URL para una base local vacía de pruebas.');
const parsed=new URL(target);
if(!['127.0.0.1','localhost','[::1]'].includes(parsed.hostname))throw new Error('Este script solo permite PostgreSQL en localhost.');
const pool=new pg.Pool({connectionString:target,max:3});
try{
  const existing=await pool.query("select tablename from pg_tables where schemaname='public'");
  if(existing.rows.some(r=>!r.tablename.startsWith('cm_')))throw new Error('Usá una base dedicada de pruebas.');
  if(!existing.rows.length){
    await pool.query("create schema if not exists auth; create table if not exists auth.users(id uuid primary key,email text)");
    for(const role of ['anon','authenticated','service_role']){
      const found=await pool.query('select 1 from pg_roles where rolname=$1',[role]);
      if(!found.rowCount)await pool.query('create role '+role);
    }
    const dir=new URL('../supabase/migrations/',import.meta.url);
    for(const f of(await readdir(dir)).filter(f=>f.endsWith('.sql')).sort())await pool.query(await readFile(new URL(f,dir),'utf8'));
  }
  const clean=await pool.query('select count(*)::int as count from cm_reservations');
  if(clean.rows[0].count!==0)throw new Error('La base de pruebas debe estar vacía de reservas.');
  const actor=randomUUID();
  await pool.query('insert into auth.users(id,email) values($1,$2)',[actor,'race-test@example.invalid']);
  await pool.query('insert into cm_admins(user_id) values($1)',[actor]);
  const day=(await pool.query("select ((now() at time zone 'America/Argentina/Buenos_Aires')::date+2)::text as day")).rows[0].day;
  for(const manual of [false,true]){
    const hour=manual?16:15;
    const create=async(who)=>{
      const client=await pool.connect();
      try{
        const params={day,hour,full_name:'Prueba local de carrera',phone:'+5493415551234',token_hash:createHash('sha256').update(randomUUID()).digest('hex'),request_id:randomUUID(),accepted_policy:true,no_expiry:false};
        return await client.query("select cm_command($1,$2::jsonb,$3::uuid)",[who?'admin_reserve':'reserve',JSON.stringify(params),who]);
      }finally{client.release();}
    };
    const result=await Promise.allSettled([create(null),create(manual?actor:null)]);
    assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
    console.log(manual?'Carrera manual/pública: una sola reserva.':'Carrera pública/pública: una sola reserva.');
  }
  // Borrar únicamente el juego de datos de esta base LOCAL y vacía verificada arriba.
  await pool.query('delete from cm_audit where reservation_id in(select id from cm_reservations where created_by=$1 or full_name=$2)',[actor,'Prueba local de carrera']);
  await pool.query('delete from cm_reservations where full_name=$1',['Prueba local de carrera']);
  await pool.query('delete from cm_admins where user_id=$1',[actor]);
  await pool.query('delete from auth.users where id=$1',[actor]);
}finally{await pool.end();}
