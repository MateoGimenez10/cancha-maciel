export const isAdminEntryPath=(path:string)=>/^\/canchero\/[a-f0-9]{64}\/?$/.test(path);
export function appRoute(path:string) {
  if(path==='/')return 'public';
  if(path==='/reserva'||path==='/reserva/')return 'reservation';
  if(isAdminEntryPath(path))return 'admin';
  return 'not-found';
}
