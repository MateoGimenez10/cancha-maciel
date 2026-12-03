import { readFile,readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const expected=JSON.parse(await readFile(new URL('../supabase/schema-verification.json',import.meta.url),'utf8'));
const dir=new URL('../supabase/migrations/',import.meta.url);
const actual=[];
for(const file of (await readdir(dir)).filter(f=>f.endsWith('.sql')).sort()){
  const [,version,name]=file.match(/^(\d+)_(.+)\.sql$/);
  const source=await readFile(new URL(file,dir),'utf8');
  actual.push({version,name,source_md5:createHash('md5').update(source.replace(/\s/g,'')).digest('hex')});
}
if(actual.length!==expected.migrations.length || actual.some((m,i)=>['version','name','source_md5'].some(k=>m[k]!==expected.migrations[i]?.[k])))throw new Error('Hay migraciones locales diferentes a la última verificación remota. Revisar y volver a comparar con Supabase.');
console.log(actual.length+' migraciones locales coinciden con la evidencia remota de '+expected.verified_at+'.');
console.log('Este comando verifica esa evidencia guardada, no consulta en vivo a Supabase.');

const {PGlite}=await import('@electric-sql/pglite');
const db=new PGlite();
try{
  await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls;");
  for(const file of(await readdir(dir)).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile(new URL(file,dir),'utf8'));
  const functions=(await db.query("select proname as name,md5(prosrc) as source_md5 from pg_proc where pronamespace='public'::regnamespace and proname like 'cm_%' order by proname")).rows;
  if(functions.length!==expected.functions.length || functions.some((f,i)=>f.name!==expected.functions[i].name||f.source_md5!==expected.functions[i].source_md5))throw new Error('Las funciones generadas por las migraciones locales difieren del esquema remoto verificado.');
  console.log(functions.length+' funciones SQL locales coinciden con los cuerpos de las funciones verificadas en Supabase.');
}finally{await db.close();}

