import { createClient } from '@supabase/supabase-js';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
try { process.loadEnvFile('.env'); } catch {}
const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!url||!key||/FICTICI/.test(key))throw new Error('Completá SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en .env (sin prefijo VITE_).');
if(!process.stdin.isTTY)throw new Error('Ejecutá este asistente en una terminal interactiva. La contraseña no se admite por argumentos.');
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
let muted=false;
const output=new Writable({write(chunk,encoding,callback){if(!muted)process.stdout.write(chunk);callback();}});
const rl=createInterface({input:process.stdin,output,terminal:true});
try {
  console.log('Crear el primer administrador en: '+new URL(url).hostname);
  const email=(await rl.question('Correo del canchero: ')).trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw new Error('Correo inválido.');
  process.stdout.write('Contraseña nueva (mínimo 12 caracteres, no se muestra): ');muted=true;
  const password=await rl.question('');muted=false;process.stdout.write('\n');
  if(password.length<12)throw new Error('La contraseña debe tener al menos 12 caracteres.');
  const {data,error}=await db.auth.admin.createUser({email,password,email_confirm:true});
  if(error||!data.user)throw new Error('No se pudo crear el usuario. Si ya existe, asigná su UUID en cm_admins desde el SQL Editor; no se cambió su contraseña.');
  const role=await db.from('cm_admins').insert({user_id:data.user.id});
  if(role.error)throw new Error('El usuario se creó sin permisos. Agregá su UUID a cm_admins con el SQL Editor.');
  console.log('Administrador creado. Ejecutá npm run admin:link y abrí ACCESO-ADMINISTRADOR.txt para entrar con el correo y la contraseña elegidos.');
} catch(error) { muted=false;console.error(error instanceof Error?error.message:'No se pudo crear el administrador.');process.exitCode=1; }
finally {rl.close();}
