import { afterEach, describe, expect, it, vi } from 'vitest';
import { config, withDeployment } from '../netlify/lib/runtime';
import { handle } from '../netlify/functions/api';

const productionEnv = {
  APP_ENV:'production',
  SUPABASE_URL:'https://psqmhgrmzqxmlycbbaxm.supabase.co',
  APP_URL:'https://canchapelado.netlify.app',
};
const deployment=(context:string,published=true)=>({deploy:{context,published,id:'test-deploy'}});
afterEach(()=>vi.unstubAllEnvs());

describe('metadatos reales de Netlify Functions',()=>{
  it('habilita producción con context.deploy aunque CONTEXT no exista en el runtime',async()=>{
    const result=await withDeployment(deployment('production'),productionEnv.APP_URL,async()=>config(productionEnv));
    expect(result.environment).toBe('production');
    expect(result.appUrl).toBe(productionEnv.APP_URL);
  });

  it('el contexto de plataforma tiene prioridad sobre una variable CONTEXT errónea',async()=>{
    await expect(withDeployment(deployment('deploy-preview'),'https://preview.example',async()=>
      config({...productionEnv,CONTEXT:'production'}))).rejects.toThrow('Este entorno no puede usar la base de producción');
  });

  it('rechaza una versión de producción que ya no está publicada',async()=>{
    await expect(withDeployment(deployment('production',false),'https://old-deploy.example',async()=>
      config(productionEnv))).rejects.toThrow('Este entorno no puede usar la base de producción');
  });

  it('mantiene bloqueada la base real en desarrollo local',async()=>{
    await expect(withDeployment(deployment('dev'),'http://localhost:8888',async()=>
      config(productionEnv))).rejects.toThrow('Este entorno no puede usar la base de producción');
  });

  it('usa el origen real del preview sin depender de DEPLOY_PRIME_URL',async()=>{
    const result=await withDeployment(deployment('deploy-preview'),'https://preview.example/api/availability',async()=>
      config({APP_ENV:'testing',SUPABASE_URL:'https://testingref.supabase.co',APP_URL:productionEnv.APP_URL}));
    expect(result.environment).toBe('testing');
    expect(result.appUrl).toBe('https://preview.example');
  });

  it('puede usar URL, la variable disponible durante la ejecución de Functions',async()=>{
    const result=await withDeployment(deployment('production'),undefined,async()=>
      config({APP_ENV:'production',URL:productionEnv.APP_URL}));
    expect(result.appUrl).toBe(productionEnv.APP_URL);
  });

  it('aísla los contextos de invocaciones concurrentes',async()=>{
    const results=await Promise.allSettled([
      withDeployment(deployment('production'),productionEnv.APP_URL,async()=>{await new Promise(resolve=>setTimeout(resolve,10));return config(productionEnv).environment;}),
      withDeployment(deployment('deploy-preview'),'https://preview.example',async()=>{await Promise.resolve();return config(productionEnv).environment;}),
    ]);
    expect(results[0]).toEqual({status:'fulfilled',value:'production'});
    expect(results[1].status).toBe('rejected');
    expect(()=>config(productionEnv)).toThrow();
  });

  it('el endpoint real de diagnóstico recibe el contexto de plataforma',async()=>{
    vi.stubEnv('APP_ENV','production');
    vi.stubEnv('CONTEXT','');
    vi.stubEnv('SUPABASE_URL',productionEnv.SUPABASE_URL);
    const result=await handle(new Request(productionEnv.APP_URL+'/api/health'),{ip:'127.0.0.1',...deployment('production')});
    expect((await result.json()).environment).toBe('production');
  });

  it('un encabezado del visitante no puede convertir un preview en producción',async()=>{
    vi.stubEnv('APP_ENV','production');
    vi.stubEnv('CONTEXT','production');
    vi.stubEnv('SUPABASE_URL',productionEnv.SUPABASE_URL);
    const request=new Request('https://preview.example/api/health',{headers:{'x-netlify-deploy-context':'production'}});
    const result=await handle(request,{ip:'127.0.0.1',...deployment('deploy-preview')});
    expect((await result.json()).environment).toBe('configuración pendiente');
  });
});
