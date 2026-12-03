import { createClient } from '@supabase/supabase-js';
import type { Session } from '@supabase/supabase-js';
const url=import.meta.env.VITE_SUPABASE_URL;
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const auth = url&&key&&!/FICTICI|ejemplo/.test(url+key) ? createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}).auth : null;
export class ApiError extends Error { constructor(message:string,public status:number,public code:string) { super(message); } }
export async function api<T=any>(path:string, options:{body?:unknown;session?:Session|null;signal?:AbortSignal}={}):Promise<T> {
  let response:Response;
  try {
    response=await fetch('/api/'+path,{
      method:options.body===undefined?'GET':'POST', signal:options.signal,
      headers:{...(options.body!==undefined?{'Content-Type':'application/json'}:{}),...(options.session?{Authorization:'Bearer '+options.session.access_token}:{})},
      ...(options.body!==undefined?{body:JSON.stringify(options.body)}:{}),
    });
  } catch(error) {
    if(error instanceof Error && error.name==='AbortError') throw error;
    throw new ApiError('No pudimos conectarnos. Revisá tu conexión y volvé a intentar.',0,'NETWORK_ERROR');
  }
  const text=await response.text();
  let result:any;
  try {result=JSON.parse(text);} catch {throw new ApiError('La aplicación no está disponible. Volvé a intentar en unos minutos.',503,'SERVER_UNAVAILABLE');}
  if(!response.ok) throw new ApiError(result.error||'No pudimos completar la operación.',response.status,result.code);
  return result as T;
}
export function createSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
}
export function privateLink(token:string) { return window.location.origin+'/reserva#'+token; }
export function rememberReservation(token:string) {
  try { localStorage.setItem('cm-last-reservation',token); } catch { /* El enlace también permanece en pantalla. */ }
}
export function lastReservation() {
  try { return localStorage.getItem('cm-last-reservation'); } catch { return null; }
}

