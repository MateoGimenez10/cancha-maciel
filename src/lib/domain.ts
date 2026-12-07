export const TIMEZONE = 'America/Argentina/Buenos_Aires';
export const HOURS = [15,16,17,18,19,20,21,22,23];
export const PAYMENT_WINDOW_MINUTES = 15;
export const POLICY = 'La seña se devuelve si cancelás con al menos 1 hora de anticipación al inicio del turno. Si falta menos de 1 hora, la cancelación será sin devolución de la seña';
export const DEFAULT_SETTINGS = { name:'Cancha YPF', timezone:TIMEZONE, total_cents:2000000, deposit_cents:500000, court_id:5 as const };
export const COURTS = [{id:5 as const,name:'Fútbol 5',enabled:true},{id:7 as const,name:'Fútbol 7',enabled:true}];
export const courtName = (id:5|7 = 5) => id===7?'Fútbol 7':'Fútbol 5';
export const defaultCourtSettings = (id:5|7) => ({...DEFAULT_SETTINGS,court_id:id,total_cents:id===7?2500000:2000000});
export const money = (cents: number) => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0}).format(cents/100);
export const localDay = (now: Date|number = new Date()) => new Intl.DateTimeFormat('en-CA',{timeZone:TIMEZONE,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export function shiftDay(day: string, count: number) {
  const value = new Date(day+'T12:00:00-03:00'); value.setUTCDate(value.getUTCDate()+count); return localDay(value);
}
export const formatDay = (day: string, long = false) => new Intl.DateTimeFormat('es-AR',{timeZone:TIMEZONE,weekday:long?'long':'short',day:'numeric',month:long?'long':'short'}).format(new Date(day+'T12:00:00-03:00'));
export const formatTime = (iso: string) => new Intl.DateTimeFormat('es-AR',{timeZone:TIMEZONE,hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(iso));
export const hourLabel = (hour:number) => String(hour).padStart(2,'0')+':00';
export const endLabel = (hour:number) => hour===23?'00:00 (+1 día)':hourLabel(hour+1);
export const isElapsed = (start: string, serverNow: number) => new Date(start).getTime()<=serverNow;
export const expiresAt = (created: number, start: number) => Math.min(created+PAYMENT_WINDOW_MINUTES*60_000,start);
export const refundEligible = (now: number, start: number) => start-now>=60*60_000;
export function normalizePhone(raw:string) {
  let digits=raw.replace(/\D/g,'');
  if(digits.startsWith('0054')) digits=digits.slice(2);
  if(digits.startsWith('549') && digits.length===13) return '+'+digits;
  if(digits.startsWith('54')) digits=digits.slice(2);
  if(digits.startsWith('0')) digits=digits.slice(1);
  // Formatos locales: 011 15 xxxx xxxx; 0341 15 xxx xxxx; 03476 15 xx xxxx.
  for(const areaLength of [2,3,4]) {
    if(digits.length===12 && digits.slice(areaLength,areaLength+2)==='15') {
      digits=digits.slice(0,areaLength)+digits.slice(areaLength+2); break;
    }
  }
  if(digits.length!==10 || !/^[1-9]\d{9}$/.test(digits)) throw new Error('Ingresá el teléfono con código de área, por ejemplo 341 555 1234.');
  return '+549'+digits;
}
export function countdown(expires:string|null,now:number) {
  if(!expires) return 'Sin vencimiento de pago';
  const seconds=Math.max(0,Math.ceil((new Date(expires).getTime()-now)/1000));
  return Math.floor(seconds/60).toString().padStart(2,'0')+':'+(seconds%60).toString().padStart(2,'0');
}

