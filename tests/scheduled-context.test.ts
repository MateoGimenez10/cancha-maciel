import type { Context } from '@netlify/functions';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../netlify/lib/mercadopago',()=>({maintenance:vi.fn()}));
import { maintenance } from '../netlify/lib/mercadopago';
import { config } from '../netlify/lib/runtime';
import reconcile from '../netlify/functions/reconcile';

describe('contexto de la tarea programada',()=>{
  it('usa los metadatos de Netlify también al conciliar vencimientos',async()=>{
    vi.mocked(maintenance).mockImplementation(async()=>{
      expect(config({APP_ENV:'production',SUPABASE_URL:'https://psqmhgrmzqxmlycbbaxm.supabase.co'}).production).toBe(true);
    });
    await reconcile(new Request('https://canchapelado.netlify.app/.netlify/functions/reconcile'),{
      deploy:{context:'production',id:'test',published:true},
    } as Context);
    expect(maintenance).toHaveBeenCalledExactlyOnceWith(true);
  });
});
