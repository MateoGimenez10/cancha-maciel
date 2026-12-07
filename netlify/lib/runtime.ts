import { createClient } from '@supabase/supabase-js';
import { createHash, createHmac } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Context } from '@netlify/functions';

export type FunctionContext = Pick<Context,'ip'> & Partial<Pick<Context,'deploy'>>;
const invocation = new AsyncLocalStorage<{context?:string;published?:boolean;origin?:string}>();

// Netlify entrega el contexto de publicación como metadatos de la invocación.
// CONTEXT y DEPLOY_PRIME_URL son variables de build, no de Functions.
export function withDeployment<T>(context:Partial<Pick<Context,'deploy'>>,requestUrl:string|undefined,work:()=>Promise<T>) {
  return invocation.run({
    context:context.deploy?.context,
    published:context.deploy?.published,
    origin:requestUrl?new URL(requestUrl).origin:undefined,
  },work);
}

export class AppError extends Error {
  constructor(public status:number, message:string, public code='REQUEST_FAILED') { super(message); }
}
export function config(env:NodeJS.ProcessEnv=process.env) {
  const url=env.SUPABASE_URL || '';
  const ref=url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/)?.[1];
  const production=env.APP_ENV==='production';
  const current=invocation.getStore();
  const deployContext=current?.context ?? env.CONTEXT;
  const deployedProduction=deployContext==='production' && current?.published!==false;
  const preview=!!deployContext && !deployedProduction && deployContext!=='dev';
  const productionRefs=new Set(['psqmhgrmzqxmlycbbaxm',env.PRODUCTION_SUPABASE_REF].filter(Boolean));
  if((production && !deployedProduction) || ((!production || preview) && productionRefs.has(ref))) {
    throw new AppError(503,'Este entorno no puede usar la base de producción. Configurá un proyecto Supabase de pruebas.','ENVIRONMENT_ISOLATION');
  }
  return {
    url, serviceKey:env.SUPABASE_SERVICE_ROLE_KEY || '', appUrl:((preview?(current?.origin||env.DEPLOY_PRIME_URL):env.APP_URL)||env.APP_URL||env.URL||'http://localhost:8888').replace(/\/$/,''),
    mpToken:env.MP_ACCESS_TOKEN || '', webhookSecret:env.MP_WEBHOOK_SECRET || '',
    collectorId:env.MP_COLLECTOR_ID || '', rateSecret:env.RATE_LIMIT_SECRET || '',
    environment:production?'production':'testing', production,
  };
}
export function database() {
  const c=config();
  if(!c.url || !c.serviceKey || /FICTICI|REEMPLAZAR/.test(c.serviceKey)) throw new AppError(503,'Falta configurar la conexión del servidor con Supabase.','SETUP_REQUIRED');
  return createClient(c.url,c.serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
}
const errors:Record<string,[number,string]>={
  COURT_NOT_FOUND:[404,'No encontramos esta cancha. Elegí Fútbol 5 o Fútbol 7.'],
  COURT_DISABLED:[409,'Esta cancha está pendiente de configuración y todavía no admite reservas.'],
  FORBIDDEN:[403,'Tu cuenta no tiene permiso de administrador.'],
  NOT_FOUND:[404,'No encontramos la reserva. Revisá el enlace privado.'],
  SLOT_TAKEN:[409,'Otra persona acaba de reservar este turno. Elegí otro horario.'],
  SLOT_BLOCKED:[409,'El horario fue bloqueado. Elegí otro turno.'],
  SLOT_STARTED:[409,'Este turno ya comenzó. Elegí un horario futuro.'],
  PAYMENT_WINDOW_CLOSED:[409,'El plazo para pagar terminó. Consultá el estado de tu reserva.'],
  CHECKOUT_BUSY:[409,'Estamos preparando tu pago. Reintentá en unos segundos.'],
  INVALID_DATE:[400,'Elegí una fecha dentro de los próximos 120 días.'],
  PRICE_CHANGED:[409,'El precio cambió. Revisá los importes actualizados y confirmá nuevamente.'],
  POLICY_REQUIRED:[400,'Aceptá la política de cancelación para continuar.'],
  NOT_CANCELLABLE:[409,'Esta reserva ya no se puede cancelar.'],
  NOT_CHARGEABLE:[409,'No se pueden registrar cobros en esta reserva.'],
  INVALID_CHARGE:[400,'Revisá el importe y el medio del cobro.'],
  INVALID_DEPOSIT:[400,'La seña debe coincidir con la acordada y registrarse una sola vez.'],
  DEPOSIT_REQUIRED:[400,'Registrá primero la seña acordada.'],
  INVALID_REFUND:[400,'Revisá el estado y el medio de devolución.'],
  IDEMPOTENCY_CONFLICT:[409,'Esta solicitud ya se usó para otra operación. Actualizá la página.'],
};
export async function rpc<T=any>(action:string,p:Record<string,unknown>={},actor:string|null=null):Promise<T> {
  const {data,error}=await database().rpc('cm_command',{p_action:action,p,p_actor:actor});
  if(error) {
    const entry=errors[error.message] || (error.code==='23505'?errors.SLOT_TAKEN:undefined);
    if(entry) throw new AppError(entry[0],entry[1],error.message);
    // No propagar mensajes SQL, datos personales ni credenciales a la respuesta.
    console.error('database_operation_failed',{action,code:error.code});
    throw new AppError(503,'No pudimos completar la operación. Reintentá en un momento.','DATABASE_UNAVAILABLE');
  }
  return data as T;
}
export function sha256(value:string) { return createHash('sha256').update(value).digest('hex'); }
export function requirePayments() {
  const c=config();
  if(!c.mpToken || /FICTICI/.test(c.mpToken) || !c.collectorId || !c.webhookSecret) throw new AppError(503,'Los pagos todavía no están habilitados. El administrador debe completar Mercado Pago.','PAYMENTS_NOT_CONFIGURED');
  return c;
}
export async function admin(request:Request) {
  const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if(!token) throw new AppError(401,'Iniciá sesión para continuar.','UNAUTHORIZED');
  const db=database();
  const {data,error}=await db.auth.getUser(token);
  if(error || !data.user) throw new AppError(401,'La sesión venció. Volvé a iniciar sesión.','UNAUTHORIZED');
  const {data:role,error:roleError}=await db.from('cm_admins').select('user_id').eq('user_id',data.user.id).maybeSingle();
  if(roleError) throw new AppError(503,'No pudimos comprobar los permisos. Reintentá.','AUTH_UNAVAILABLE');
  if(!role) throw new AppError(403,'Tu cuenta no tiene permiso de administrador.','FORBIDDEN');
  return data.user.id;
}
export async function rateLimit(request:Request,scope:string,limit:number,seconds:number,subject?:string, trustedIp?:string) {
  const c=config();
  if(c.rateSecret.length<32 || /REEMPLAZAR/.test(c.rateSecret)) throw new AppError(503,'Falta configurar la protección de solicitudes del servidor.','SETUP_REQUIRED');
  const key=scope+':'+createHmac('sha256',c.rateSecret).update(subject||trustedIp||'local-development').digest('hex');
  const result=await rpc<{allowed:boolean}>('rate_limit',{key,limit,seconds});
  if(!result.allowed) throw new AppError(429,'Hiciste demasiados intentos. Esperá unos minutos y volvé a intentar.','RATE_LIMITED');
}
export function json(data:unknown,status=200) {
  return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
}
export function checkOrigin(request:Request) {
  const origin=request.headers.get('origin');
  if(origin && origin!==new URL(config().appUrl).origin) throw new AppError(403,'El origen de la solicitud no está permitido.','INVALID_ORIGIN');
}

