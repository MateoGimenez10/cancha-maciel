// QA de interfaz con fixtures interceptados solo en el navegador. Nunca usa Supabase ni Mercado Pago.
import { chromium } from 'playwright-core';
import { mkdir,writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:5173';
await mkdir('test-results',{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--enable-unsafe-swiftshader']});
const courts=[{id:5,name:'Fútbol 5',enabled:true},{id:7,name:'Fútbol 7',enabled:true}];
const settings={name:'Cancha YPF',timezone:'America/Argentina/Buenos_Aires',total_cents:2000000,deposit_cents:500000,court_id:5};
const day='2026-12-07',now=day+'T17:30:00-03:00',token='a'.repeat(64);
const adminPath='/canchero/'+'b'.repeat(64); // Solo fixture; no es un enlace real.
const base={court_id:5,court_name:"Fútbol 5",id:'5a95f47f-7e68-44d7-9a17-374ce8718562',code:'CM-QA12345678',day,hour:19,start_at:day+'T19:00:00-03:00',end_at:day+'T20:00:00-03:00',full_name:'Equipo de prueba',phone:'+5493415551234',status:'confirmed',source:'public',total_cents:2000000,deposit_cents:500000,paid_cents:500000,deposit_paid_cents:500000,balance_cents:1500000,payment_status:'approved',expires_at:day+'T17:45:00-03:00',no_expiry:false,affected_by_rain:false,created_at:now,charges:[{id:'charge',kind:'deposit',amount_cents:500000,method:'mercadopago',provider_id:'123456',created_at:now}],refunds:[],incidents:[],attempts:[{provider_id:'123456',status:'approved',provider_updated_at:now}],history:[{id:1,action:'Reserva creada',actor_id:null,detail:{source:'public'},created_at:now}]};
const slots=[15,16,17,18,19,20,21,22,23].map(hour=>({hour,start_at:day+'T'+hour+':00:00-03:00',end_at:hour===23?'2026-12-08T00:00:00-03:00':day+'T'+(hour+1)+':00:00-03:00',elapsed:hour<=17,blocked:hour===22,reserved:hour===19}));
const pending={...base,id:'2a95f47f-7e68-44d7-9a17-374ce8718562',code:'CM-QAPENDING',hour:20,full_name:'Reserva manual de prueba',start_at:day+'T20:00:00-03:00',end_at:day+'T21:00:00-03:00',status:'pending',source:'manual',payment_status:'unpaid',paid_cents:0,deposit_paid_cents:0,balance_cents:2000000,charges:[],attempts:[]};
const session={access_token:'qa-only-never-sent-to-supabase',user:{email:'qa@example.invalid',id:base.id}};
const seven={...base,id:'7a95f47f-7e68-44d7-9a17-374ce8718562',court_id:7,court_name:'Fútbol 7',full_name:'Equipo de Fútbol 7',hour:20,start_at:day+'T20:00:00-03:00',end_at:day+'T21:00:00-03:00',total_cents:2500000,balance_cents:2000000};
const results=[];
const consoleErrors=[];
async function pageFor({admin=false,authorized=true,reducedMotion='reduce'}={}) {
  const context=await browser.newContext({reducedMotion});
  const page=await context.newPage(); page.setDefaultTimeout(45000);
  page.on('pageerror',e=>consoleErrors.push(e.message));
  await page.route('https://**/*',route=>route.abort()); // Prohibir servicios externos en esta prueba.
  if(admin) await page.route('**/src/lib/client.ts*',async route=>{
    const response=await route.fetch();let body=await response.text();
    body=body.replace(/export const auth =[\s\S]*? : null;/,
      'export const auth = { getSession:async()=>({data:{session:'+JSON.stringify(session)+'}}), onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}), signOut:async()=>location.assign("/") };');
    await route.fulfill({response,body,contentType:'application/javascript'});
  });
  let changed=false,currentReservation=base;
  const actions=[];
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    const courtId=Number(url.searchParams.get('court_id')||5),court=courts.find(c=>c.id===courtId);
    const selectedSettings={...settings,court_id:courtId,total_cents:courtId===7?2500000:2000000};
    if(route.request().method()==='POST')actions.push({path,body:route.request().postDataJSON()});
    let data={};
    if(path.endsWith('/health'))data={database:true,payments:true,auth:true,environment:'testing'};
    else if(path.endsWith('/availability'))data={server_now:now,settings:selectedSettings,court,courts,slots:courtId===5?slots:slots.map(s=>({...s,blocked:false,reserved:s.hour===20})),rain_closed:false};
    else if(path.endsWith('/admin/identity')){
      if(!authorized)return route.fulfill({status:403,json:{error:'Tu cuenta no tiene permiso de administrador.',code:'FORBIDDEN'}});
      data={user_id:base.id};
    }
    else if(path.endsWith('/admin/agenda'))data={server_now:now,settings:selectedSettings,court,courts,reservations:courtId===5?[base,pending]:[seven],blocks:courtId===5?[{day,hour:22}]:[],incidents:[]};
    else if(path.endsWith('/admin/detail'))data={server_now:now,reservation:url.searchParams.get('id')===seven.id?seven:base};
    else if(path.endsWith('/cancel-quote'))data={eligible:true,refund_cents:500000,server_now:now,has_other_charges:false};
    else if(path.endsWith('/cancel')){data=changed?{reservation:{...base,status:'cancelled'},server_now:now}:{condition_changed:true,quote:{eligible:false,refund_cents:0,server_now:now,has_other_charges:false}};changed=true;}
    else if(path.endsWith('/reservation'))data={reservation:currentReservation,server_now:now};
    else if(path.endsWith('/reservations')){const input=route.request().postDataJSON();currentReservation={...(input.court_id===7?seven:base),hour:input.hour};data={reservation:currentReservation,token};}
    await route.fulfill({json:data});
  });
  return {context,page,actions};
}
async function noOverflow(page,label) {
  const sizes=await page.evaluate(()=>({viewport:innerWidth,page:document.documentElement.scrollWidth}));
  assert.ok(sizes.page<=sizes.viewport,label+': desbordamiento '+JSON.stringify(sizes));results.push(label+': sin desplazamiento horizontal');
}
function contrast(a,b){
  const luminance=color=>{
    const values=color.match(/[\d.]+/g).slice(0,3).map(Number).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});
    return values[0]*.2126+values[1]*.7152+values[2]*.0722;
  };
  const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);
  return (values[0]+.05)/(values[1]+.05);
}
try {
  const publicQA=await pageFor();
  for(const [label,width,height] of [['desktop',1440,1100],['mobile',390,844],['small-mobile',320,780]]){
    await publicQA.page.setViewportSize({width,height});await publicQA.page.goto(origin,{waitUntil:'domcontentloaded',timeout:90000});
    await publicQA.page.getByRole('heading',{name:'Fútbol 5',exact:true}).waitFor();
    await publicQA.page.locator('.football-canvas[data-renderer="webgl"]').waitFor();
    const copy=await publicQA.page.locator('body').innerText();
    for(const removed of ['Juntá a tu equipo.','Nos vemos en la cancha.','EMPIEZA ACÁ.','60 MINUTOS.','TODO EL FÚTBOL.','Horarios de Argentina · Importes en ARS'])assert.equal(copy.includes(removed),false);
    assert.equal(await publicQA.page.locator('.public-footer p,.hero-pitch,.pitch-tag').count(),0);
    assert.equal(await publicQA.page.locator('a[href^="/admin"],a[href^="/canchero"]').count(),0);
    await publicQA.page.getByText('Tenés hasta 15 minutos para pagar, o hasta el inicio del turno si falta menos.').waitFor();
    assert.equal(await publicQA.page.locator('.public-top').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(79, 157, 69)');
    await publicQA.page.getByRole('button',{name:/^18:00/}).waitFor();
    assert.equal(await publicQA.page.getByRole('button',{name:/^15:00/}).isDisabled(),true);
    assert.equal(await publicQA.page.getByRole('button',{name:/^22:00/}).isDisabled(),true);
    await publicQA.page.getByRole('button',{name:/^18:00/}).click();
    const selectedColors=await publicQA.page.locator('.public-slot.selected').evaluate(el=>({
      background:getComputedStyle(el).backgroundColor,
      label:getComputedStyle(el.querySelector('small')).color,
      time:getComputedStyle(el.children[1]).color,
    }));
    assert.ok(contrast(selectedColors.background,selectedColors.label)>=4.5);
    assert.ok(contrast(selectedColors.background,selectedColors.time)>=4.5);
    await publicQA.page.getByText('18:00 — 19:00').waitFor();
    await noOverflow(publicQA.page,'Reserva pública '+label);
    if(label!=='small-mobile')await publicQA.page.screenshot({path:'test-results/public-'+label+'.png',fullPage:true});
  }
  results.push('Horarios pasados y bloqueados deshabilitados; selección actualiza resumen');
  results.push('Verde césped, título Futbol 5 y eliminación de las frases solicitadas');
  await publicQA.page.getByRole('button',{name:'Fútbol 7',exact:true}).click();
  await publicQA.page.getByRole('heading',{name:'Fútbol 7',exact:true}).waitFor();
  await publicQA.page.waitForFunction(()=>document.querySelector('.price-summary')?.innerText.includes('25.000'));
  assert.equal(await publicQA.page.locator('.public-slot.selected').count(),0);
  await publicQA.page.getByRole('button',{name:/^19:00/}).click();
  await publicQA.page.getByText('19:00 — 20:00').waitFor();
  await publicQA.page.screenshot({path:'test-results/public-seven-mobile.png',fullPage:true});
  await noOverflow(publicQA.page,'Fútbol 7 celular');
  await publicQA.page.getByRole('button',{name:'Fútbol 5',exact:true}).click();
  await publicQA.page.waitForFunction(()=>document.querySelector('.price-summary')?.innerText.includes('20.000'));
  assert.equal(await publicQA.page.locator('.public-slot.selected').count(),0);
  assert.equal(await publicQA.page.getByRole('button',{name:/^19:00/}).isDisabled(),true);
  results.push('Cambiar de cancha limpia la selección y actualiza precios, bloqueos y disponibilidad');
  await publicQA.context.close();
  results.push('Página pública sin enlaces al panel y plazo de pago de 15 minutos');
  const bookingQA=await pageFor();
  await bookingQA.page.goto(origin,{waitUntil:'domcontentloaded',timeout:90000});
  await bookingQA.page.getByRole('button',{name:'Fútbol 7',exact:true}).click();
  await bookingQA.page.getByRole('button',{name:/^19:00/}).waitFor();
  await bookingQA.page.getByRole('button',{name:/^19:00/}).click();
  await bookingQA.page.locator('#full-name').fill('Equipo público QA');
  await bookingQA.page.locator('#phone').fill('3415551234');
  await bookingQA.page.locator('input[name="policy"]').check();
  await bookingQA.page.getByRole('button',{name:'Reservar y pagar seña',exact:true}).click();
  await bookingQA.page.getByRole('heading',{name:'TU RESERVA',exact:true}).waitFor();
  const booking=bookingQA.actions.find(a=>a.path==='/api/reservations');
  assert.equal(booking.body.court_id,7);assert.equal(booking.body.quoted_total_cents,2500000);
  await bookingQA.page.locator('.slot-heading').getByText('Fútbol 7 ·',{exact:false}).waitFor();
  await bookingQA.page.getByRole('button',{name:'Cancelar reserva',exact:true}).click();
  await bookingQA.page.locator('dialog[open] .slot-heading').getByText('Fútbol 7 ·',{exact:false}).waitFor();
  results.push('Reserva pública, consulta privada y cancelación identifican Fútbol 7 y envían sus importes');
  await bookingQA.context.close();
  const motionQA=await pageFor({reducedMotion:'no-preference'});
  await motionQA.page.goto(origin,{waitUntil:'domcontentloaded',timeout:90000});
  await motionQA.page.locator('.football-canvas[data-renderer="webgl"]').waitFor();
  await motionQA.page.waitForFunction(()=>document.querySelector('.football-scene')?.dataset.motion==='running');
  const firstBall=await motionQA.page.locator('.football-scene').screenshot();
  await motionQA.page.waitForTimeout(400);
  const nextBall=await motionQA.page.locator('.football-scene').screenshot();
  assert.equal(firstBall.equals(nextBall),false);
  await motionQA.page.locator('.public-footer').scrollIntoViewIfNeeded();
  await motionQA.page.waitForFunction(()=>document.querySelector('.football-scene')?.dataset.motion==='paused');
  await motionQA.page.emulateMedia({reducedMotion:'reduce'});
  await motionQA.page.evaluate(()=>scrollTo(0,0));
  await motionQA.page.waitForFunction(()=>document.querySelector('.football-scene')?.dataset.motion==='reduced');
  assert.equal(await motionQA.page.locator('.football-body').evaluate(el=>getComputedStyle(el).animationName),'none');
  results.push('Pelota 3D renderizada con WebGL; animación visible y pausada fuera de pantalla');
  results.push('Preferencia de movimiento reducido: pelota estática, sin bucle de animación');
  await motionQA.context.close();
  const adminQA=await pageFor({admin:true});
  for(const [label,width,height] of [['desktop',1440,1100],['mobile',390,844],['small-mobile',320,780]]){
    await adminQA.page.setViewportSize({width,height});await adminQA.page.goto(origin+adminPath,{waitUntil:'domcontentloaded',timeout:90000});
    await adminQA.page.getByText('Equipo de prueba',{exact:true}).waitFor();
    await noOverflow(adminQA.page,'Agenda administrativa '+label);
    if(label!=='small-mobile')await adminQA.page.screenshot({path:'test-results/admin-'+label+'.png',fullPage:true});
  }
  await adminQA.page.setViewportSize({width:390,height:844});
  await adminQA.page.getByText('Equipo de prueba',{exact:true}).click();
  await adminQA.page.getByRole('heading',{name:'Detalle de la reserva'}).waitFor();
  await adminQA.page.getByRole('button',{name:'Cancelar reserva',exact:true}).click();
  await adminQA.page.getByRole('button',{name:'Confirmar cancelación'}).waitFor();
  assert.equal(await adminQA.page.locator('dialog[open]').count(),2);
  const headingIds=await adminQA.page.locator('dialog[open]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-labelledby')));
  assert.equal(new Set(headingIds).size,2);
  await adminQA.page.getByRole('button',{name:'Confirmar cancelación'}).click();
  await adminQA.page.getByText('Cambió la condición de devolución.',{exact:false}).waitFor();
  assert.equal(await adminQA.page.locator('dialog[open]').count(),2);
  results.push('Cancelación: cambio de condición exige una nueva confirmación; diálogos identificados y foco protegido');
  await adminQA.page.getByRole('button',{name:'Mantener reserva'}).click();
  await adminQA.page.getByRole('button',{name:'Cerrar ventana'}).click();
  await adminQA.page.getByRole('button',{name:'Bloquear día por lluvia'}).click();
  await adminQA.page.getByText('¿Bloquear todos los horarios del día seleccionado?',{exact:false}).waitFor();
  await adminQA.page.getByText('Fútbol 5 ·',{exact:false}).first().waitFor();
  results.push('Cierre por lluvia: confirmación y fecha afectada visibles');
  await adminQA.page.getByRole('button',{name:'Volver',exact:true}).click();
  await adminQA.page.getByRole('button',{name:'Fútbol 7',exact:true}).click();
  await adminQA.page.getByText('Equipo de Fútbol 7',{exact:true}).waitFor();
  assert.equal(await adminQA.page.getByText('Equipo de prueba',{exact:true}).count(),0);
  await noOverflow(adminQA.page,'Agenda Fútbol 7 celular');
  await adminQA.page.screenshot({path:'test-results/admin-seven-mobile.png',fullPage:true});
  await adminQA.page.getByRole('button',{name:'Nueva reserva',exact:true}).click();
  await adminQA.page.locator('#manual-name').fill('Equipo manual QA');
  await adminQA.page.locator('#manual-phone').fill('3415551234');
  await adminQA.page.getByRole('button',{name:'Crear reserva',exact:true}).click();
  await adminQA.page.getByRole('heading',{name:'Reserva manual creada',exact:true}).waitFor();
  const manual=adminQA.actions.find(a=>a.path.endsWith('/admin/reservations'));
  assert.equal(manual.body.court_id,7);assert.equal(manual.body.quoted_total_cents,2500000);
  results.push('Reserva manual de Fútbol 7 envía su cancha y sus importes al servidor');
  await adminQA.context.close();
  const loginQA=await pageFor();
  await loginQA.page.setViewportSize({width:390,height:844});await loginQA.page.goto(origin+adminPath,{waitUntil:'domcontentloaded',timeout:90000});
  await loginQA.page.getByRole('heading',{name:'BIENVENIDO, CANCHERO.'}).waitFor();
  await noOverflow(loginQA.page,'Inicio de sesión celular');
  await loginQA.page.screenshot({path:'test-results/login-mobile.png',fullPage:true});
  await loginQA.context.close();
  const blockedQA=await pageFor({admin:true,authorized:false});
  await blockedQA.page.goto(origin+adminPath,{waitUntil:'domcontentloaded',timeout:90000});
  await blockedQA.page.getByRole('heading',{name:'Acceso no disponible'}).waitFor();
  assert.equal(await blockedQA.page.locator('.admin-app,.sidebar').count(),0);
  results.push('Cuenta sin rol: no se muestra la estructura del panel administrativo');
  await blockedQA.page.goto(origin+'/admin',{waitUntil:'domcontentloaded',timeout:90000});
  await blockedQA.page.getByRole('heading',{name:'Página no encontrada'}).waitFor();
  assert.equal(await blockedQA.page.locator('.admin-app,.login-page').count(),0);
  results.push('/admin no muestra el panel ni el formulario de acceso');
  await blockedQA.context.close();
  assert.deepEqual(consoleErrors,[]);
  await writeFile('test-results/browser-report.json',JSON.stringify({fixtures:true,externalRequestsBlocked:true,results,consoleErrors},null,2));
  console.log(JSON.stringify({passed:results.length,results,consoleErrors},null,2));
}finally{await browser.close();}
