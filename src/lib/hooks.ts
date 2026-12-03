import { useCallback, useEffect, useRef, useState } from 'react';
export function useClock(serverNow?:string) {
  const anchor=useRef({time:Date.now(),monotonic:performance.now()});
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{
    if(serverNow) { anchor.current={time:Date.parse(serverNow),monotonic:performance.now()}; setNow(anchor.current.time); }
  },[serverNow]);
  useEffect(()=>{
    const timer=window.setInterval(()=>setNow(anchor.current.time+performance.now()-anchor.current.monotonic),500);
    return ()=>clearInterval(timer);
  },[]);
  return now;
}
export function usePoll<T>(load:(signal:AbortSignal)=>Promise<T>,dependencies:unknown[],interval=15000) {
  const [data,setData]=useState<T|null>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const refreshRef=useRef<()=>Promise<void>>(async()=>{});
  useEffect(()=>{
    let alive=true;
    let controller:AbortController|null=null;
    let running=false;
    let timer:number;
    setLoading(true); setData(null); setError('');
    const run=async()=>{
      if(running) return;
      running=true; controller=new AbortController();
      try {const result=await load(controller.signal);if(alive){setData(result);setError('');}}
      catch(e) {if(alive && !(e instanceof Error&&e.name==='AbortError'))setError(e instanceof Error?e.message:'No pudimos actualizar los datos.');}
      finally {running=false;if(alive)setLoading(false);}
    };
    refreshRef.current=run;
    const visible=()=>{if(document.visibilityState==='visible')void run();};
    void run(); timer=window.setInterval(visible,interval);
    document.addEventListener('visibilitychange',visible);window.addEventListener('focus',visible);
    return ()=>{alive=false;controller?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visible);window.removeEventListener('focus',visible);};
    // dependencies define the request identity; polling keeps existing content visible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },dependencies);
  const refresh=useCallback(()=>refreshRef.current(),[]);
  return {data,error,loading,refresh};
}

