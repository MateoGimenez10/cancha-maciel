import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminEntryToken, validAdminEntry } from '../netlify/lib/admin-access';
import { ownerEntry } from '../netlify/functions/owner-entry';
import { admin } from '../netlify/lib/runtime';
import { appRoute } from '../src/lib/routes';

const authMock=vi.hoisted(()=>({getUser:vi.fn(),role:vi.fn()}));
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({
  auth:{getUser:authMock.getUser},
  from:()=>({select:()=>({eq:()=>({maybeSingle:authMock.role})})}),
})}));
const key='test-only-server-key-never-used-outside-tests';
const entry='/canchero/'+adminEntryToken(key);
const origin='https://cancha.example';
const pageContext=()=>({deploy:{context:'production',published:true,id:'test'},rewrite:vi.fn(async()=>new Response('<html>Application</html>',{headers:{'Content-Type':'text/html','Cache-Control':'public, max-age=3600'}}))});
beforeEach(()=>{
  vi.stubEnv('APP_ENV','production');
  vi.stubEnv('SUPABASE_URL','https://psqmhgrmzqxmlycbbaxm.supabase.co');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY',key);
  vi.stubEnv('APP_URL',origin);
  vi.stubEnv('CONTEXT','production');
  authMock.getUser.mockReset();authMock.role.mockReset();
});
afterEach(()=>vi.unstubAllEnvs());

describe('entrada privada del canchero',()=>{
  it('verifica el enlace con la clave del servidor y admite la barra final',()=>{
    expect(validAdminEntry(entry,key)).toBe(true);
    expect(validAdminEntry(entry+'/',key)).toBe(true);
    expect(validAdminEntry(entry,'another-server-key')).toBe(false);
  });
  it.each(['/admin','/admin/agenda','/canchero','/canchero/guess','/canchero/'+'0'.repeat(64),entry+'/agenda'])('rechaza una ruta pública o un token incorrecto: %s',path=>expect(validAdminEntry(path,key)).toBe(false));
  it('acepta la ruta interna de la función sin abrirla sin token',()=>{
    expect(validAdminEntry('/.netlify/functions/owner-entry/'+adminEntryToken(key),key)).toBe(true);
    expect(validAdminEntry('/.netlify/functions/owner-entry',key)).toBe(false);
  });
  it('la rotación de la clave invalida el enlace anterior',()=>{
    expect(adminEntryToken(key)).not.toBe(adminEntryToken('rotated-server-key'));
    expect(validAdminEntry(entry,'')).toBe(false);
  });
  it('sirve la aplicación solamente para el enlace válido y sin caché ni referer',async()=>{
    const context=pageContext();
    const response=await ownerEntry(new Request(origin+entry),context);
    expect(response.status).toBe(200);
    expect(context.rewrite).toHaveBeenCalledWith(new URL('/index.html',origin));
    expect(await response.text()).toContain('Application');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
  });
  it.each(['/admin','/admin?token='+adminEntryToken(key),'/canchero/'+'0'.repeat(64)])('devuelve HTTP 404 y no sirve el panel: %s',async path=>{
    const context=pageContext();
    const response=await ownerEntry(new Request(origin+path),context);
    expect(response.status).toBe(404);expect(context.rewrite).not.toHaveBeenCalled();
  });
  it('no acepta POST para abrir la página',async()=>{
    const context=pageContext();
    expect((await ownerEntry(new Request(origin+entry,{method:'POST'}),context)).status).toBe(404);
    expect(context.rewrite).not.toHaveBeenCalled();
  });
  it('HEAD conserva la privacidad y no entrega un cuerpo',async()=>{
    const response=await ownerEntry(new Request(origin+entry,{method:'HEAD'}),pageContext());
    expect(response.status).toBe(200);expect(await response.text()).toBe('');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });
  it('falla cerrado cuando falta la clave o se abre un preview de producción',async()=>{
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','');
    const context=pageContext();
    expect((await ownerEntry(new Request(origin+entry),context)).status).toBe(404);
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY',key);
    context.deploy.context='deploy-preview';
    expect((await ownerEntry(new Request(origin+entry),context)).status).toBe(404);
    expect(context.rewrite).not.toHaveBeenCalled();
  });
});

describe('permiso real de administrador en la API',()=>{
  const request=new Request(origin+'/api/admin/identity',{headers:{Authorization:'Bearer test-session'}});
  it('rechaza una sesión válida que no tiene rol de administrador',async()=>{
    authMock.getUser.mockResolvedValue({data:{user:{id:'ordinary-user'}},error:null});
    authMock.role.mockResolvedValue({data:null,error:null});
    await expect(admin(request)).rejects.toMatchObject({status:403,code:'FORBIDDEN'});
  });
  it('rechaza una sesión vencida antes de consultar el rol',async()=>{
    authMock.getUser.mockResolvedValue({data:{user:null},error:new Error('expired')});
    await expect(admin(request)).rejects.toMatchObject({status:401});
    expect(authMock.role).not.toHaveBeenCalled();
  });
  it('comprueba la sesión y el rol antes de devolver el actor autorizado',async()=>{
    authMock.getUser.mockResolvedValue({data:{user:{id:'owner'}},error:null});
    authMock.role.mockResolvedValue({data:{user_id:'owner'},error:null});
    expect(await admin(request)).toBe('owner');
    expect(authMock.getUser).toHaveBeenCalledWith('test-session');
  });
});

describe('rutas visibles de la aplicación',()=>{
  it('reserva el panel para la ruta privada y mantiene las reservas públicas',()=>{
    expect(appRoute('/')).toBe('public');expect(appRoute('/reserva')).toBe('reservation');
    expect(appRoute(entry)).toBe('admin');expect(appRoute('/admin')).toBe('not-found');
    expect(appRoute('/admin/agenda')).toBe('not-found');expect(appRoute('/canchero/guess')).toBe('not-found');
    expect(appRoute('/desconocido')).toBe('not-found');
  });
});
