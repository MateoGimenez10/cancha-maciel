import type { Context } from '@netlify/functions';
import { validAdminEntry } from '../lib/admin-access';
import { config, withDeployment } from '../lib/runtime';

type PageContext=Partial<Pick<Context,'deploy'>> & Pick<Context,'rewrite'>;
const privateHeaders={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};

export async function ownerEntry(request:Request,context:PageContext) {
  return withDeployment(context,request.url,async()=>{
    try {
      if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:404,headers:privateHeaders});
      const settings=config();
      if(!validAdminEntry(new URL(request.url).pathname,settings.serviceKey))
        return new Response('Página no encontrada',{status:404,headers:{...privateHeaders,'Content-Type':'text/plain; charset=utf-8'}});
      // El enlace habilita solamente el inicio de sesión. Cada operación privada
      // y la apertura del panel vuelven a verificar el usuario y su rol en servidor.
      const page=await context.rewrite(new URL('/index.html',request.url));
      const headers=new Headers(page.headers);
      for(const [name,value]of Object.entries(privateHeaders))headers.set(name,value);
      return new Response(request.method==='HEAD'?null:page.body,{status:page.status,headers});
    } catch {
      return new Response('Página no encontrada',{status:404,headers:{...privateHeaders,'Content-Type':'text/plain; charset=utf-8'}});
    }
  });
}
export default ownerEntry;
