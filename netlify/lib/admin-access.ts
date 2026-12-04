import { createHmac, timingSafeEqual } from 'node:crypto';

const purpose='cancha-maciel:administrative-entry:v1';
export function adminEntryToken(serverKey:string) {
  return createHmac('sha256',serverKey).update(purpose).digest('hex');
}
export function validAdminEntry(pathname:string,serverKey:string) {
  const match=pathname.match(/^\/(?:canchero|\.netlify\/functions\/owner-entry)\/([a-f0-9]{64})\/?$/);
  if(!match||!serverKey||/FICTICI|REEMPLAZAR/.test(serverKey))return false;
  return timingSafeEqual(Buffer.from(match[1],'hex'),Buffer.from(adminEntryToken(serverKey),'hex'));
}
