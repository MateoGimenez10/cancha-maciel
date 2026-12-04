import { existsSync, writeFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const {values}=parseArgs({options:{env:{type:'string'},output:{type:'string'}}});
const envFile=values.env||(existsSync('.env.netlify')?'.env.netlify':'.env');
if(existsSync(envFile))process.loadEnvFile(envFile);
const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!key||/FICTICI|REEMPLAZAR/.test(key))throw new Error('Completá la clave privada de Supabase en el archivo de entorno.');
const base=(process.env.APP_URL||'http://localhost:8888').replace(/\/$/,'');
const token=createHmac('sha256',key).update('cancha-maciel:administrative-entry:v1').digest('hex');
const output=resolve(values.output||'ACCESO-ADMINISTRADOR.txt');
writeFileSync(output,[
  'Acceso privado del canchero · Cancha Maciel',
  '',
  base+'/canchero/'+token,
  '',
  'Abrí este enlace y usá tu cuenta de administrador. Guardalo como favorito.',
  'No lo compartas con los jugadores. El enlace no reemplaza la contraseña ni el permiso administrativo.',
  'Si cambiás la clave privada de Supabase, ejecutá npm run admin:link para actualizarlo.',
  '',
].join('\n'),{encoding:'utf8',mode:0o600});
console.log('Enlace guardado en '+output+'. No se imprimieron claves ni el enlace privado.');
