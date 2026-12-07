-- Segunda cancha sin modificar reservas, cobros, enlaces ni reglas anteriores.
-- Futbol 7 confirmado: mismos dias/horarios y duracion que Futbol 5; ARS 25.000 / seña 5.000.
create table public.cm_courts (
  id smallint primary key check(id>0),
  name text not null unique,
  enabled boolean not null default false
);
insert into public.cm_courts(id,name,enabled) values(5,'Fútbol 5',true),(7,'Fútbol 7',true);
alter table public.cm_courts enable row level security;
revoke all on public.cm_courts from public,anon,authenticated;
grant all on public.cm_courts to service_role;

alter table public.cm_settings add column court_id smallint not null default 5 references public.cm_courts(id);
alter table public.cm_settings drop constraint cm_settings_pkey;
alter table public.cm_settings add primary key(court_id);
alter table public.cm_settings alter column name set default 'Cancha YPF';
update public.cm_settings set name='Cancha YPF' where court_id=5;
insert into public.cm_settings(id,court_id,name,timezone,total_cents,deposit_cents)
  select true,7,'Cancha YPF',timezone,2500000,500000 from public.cm_settings where court_id=5;

alter table public.cm_reservations add column court_id smallint not null default 5 references public.cm_courts(id);
alter table public.cm_blocks add column court_id smallint not null default 5 references public.cm_courts(id);
drop index public.cm_one_reservation_per_slot;
create unique index cm_one_reservation_per_slot on public.cm_reservations(court_id,day,hour) where status in ('pending','confirmed');
drop index public.cm_block_scope;
create unique index cm_block_scope on public.cm_blocks(court_id,day,coalesce(hour,0));

-- RPC transaccional exclusiva de la capa de servidor.
create or replace function public.cm_booking_json(rid uuid, history boolean default false)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
select (to_jsonb(r) - 'token_hash' - 'reconciliation_ok') || jsonb_build_object(
  'paid_cents',coalesce((select sum(amount_cents) from cm_charges where reservation_id=r.id),0),
  'deposit_paid_cents',coalesce((select sum(amount_cents) from cm_charges where reservation_id=r.id and kind='deposit'),0),
  'balance_cents',greatest(0,r.total_cents-coalesce((select sum(amount_cents) from cm_charges where reservation_id=r.id),0)),
  'payment_status',case
    when exists(select 1 from cm_charges where reservation_id=r.id and kind='deposit') then 'approved'
    when exists(select 1 from cm_payment_attempts where reservation_id=r.id and status in ('pending','in_process','authorized','in_mediation')) then 'processing'
    when exists(select 1 from cm_payment_attempts where reservation_id=r.id and status='rejected') then 'rejected'
    else 'unpaid' end,
  'court_name',(select name from cm_courts where id=r.court_id),
  'affected_by_rain',exists(select 1 from cm_blocks where court_id=r.court_id and day=r.day and hour is null and active),
  'charges',coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from cm_charges c where c.reservation_id=r.id),'[]'::jsonb),
  'attempts',coalesce((select jsonb_agg(to_jsonb(a) order by a.provider_updated_at desc) from cm_payment_attempts a where a.reservation_id=r.id),'[]'::jsonb),
  'refunds',coalesce((select jsonb_agg(to_jsonb(f) - 'lease_id' - 'idempotency_key' order by f.created_at) from cm_refunds f where f.reservation_id=r.id),'[]'::jsonb),
  'incidents',coalesce((select jsonb_agg(to_jsonb(i) order by i.created_at desc) from cm_incidents i where i.reservation_id=r.id),'[]'::jsonb),
  'history',case when history then coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc,a.id desc) from cm_audit a where a.reservation_id=r.id),'[]'::jsonb) else '[]'::jsonb end
) from cm_reservations r where r.id=rid;
$$;

create or replace function public.cm_command(p_action text,p jsonb default '{}'::jsonb,p_actor uuid default null)
returns jsonb language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  r cm_reservations%rowtype;
  c cm_charges%rowtype;
  f cm_refunds%rowtype;
  s cm_settings%rowtype;
  b cm_checkouts%rowtype;
  d date;
  h integer;
  starts timestamptz;
  n timestamptz := clock_timestamp();
  paid bigint;
  dep bigint;
  amt integer;
  eligible boolean;
  blocked boolean;
  occupied boolean;
  processing boolean;
  result jsonb;
  rid uuid;
  q record;
  cid smallint := coalesce((p->>'court_id')::smallint,5);
begin
  -- El servidor verifica JWT con Supabase Auth. PostgreSQL vuelve a verificar el rol.
  if p_action like 'admin\_%' escape '\' and
    (p_actor is null or not exists(select 1 from cm_admins where user_id=p_actor)) then
    raise exception using message='FORBIDDEN',errcode='42501';
  end if;
  -- Cancha única: lock global breve para serializar reservas, bloqueos, cobros y devoluciones.
  perform pg_advisory_xact_lock(71625519);
  n := clock_timestamp();
  select * into s from cm_settings where id and court_id=cid;
  if p_action in ('availability','admin_agenda','reserve','admin_reserve','admin_prices','admin_block') and not found then raise exception 'COURT_NOT_FOUND'; end if;
  if p_action='rate_limit' then
    delete from cm_rate_limits where expires_at<n;
    insert into cm_rate_limits(key,hits,expires_at)
      values(p->>'key',1,n+make_interval(secs=>(p->>'seconds')::integer))
      on conflict(key) do update set hits=cm_rate_limits.hits+1 returning hits into amt;
    return jsonb_build_object('allowed',amt<=(p->>'limit')::integer);
  elsif p_action='availability' then
    d := (p->>'day')::date;
    if d > (n at time zone s.timezone)::date + 120 then raise exception 'INVALID_DATE'; end if;
    select jsonb_agg(jsonb_build_object(
      'hour',x,'start_at',((d+make_time(x,0,0)) at time zone s.timezone),
      'end_at',((d+make_time(x,0,0)) at time zone s.timezone)+interval '1 hour',
      'elapsed',((d+make_time(x,0,0)) at time zone s.timezone)<=n,
      'blocked',exists(select 1 from cm_blocks where court_id=cid and day=d and active and (hour is null or hour=x)),
      'reserved',exists(select 1 from cm_reservations where court_id=cid and day=d and hour=x and status in ('pending','confirmed'))
    ) order by x) into result from generate_series(15,23) x;
    return jsonb_build_object('server_now',n,'settings',to_jsonb(s),
      'court',(select to_jsonb(ct) from cm_courts ct where ct.id=cid),
      'courts',(select jsonb_agg(to_jsonb(ct) order by ct.id) from cm_courts ct),'slots',result,
      'rain_closed',exists(select 1 from cm_blocks where court_id=cid and day=d and hour is null and active));
  elsif p_action='admin_identity' then
    return jsonb_build_object('user_id',p_actor);
  elsif p_action='admin_agenda' then
    d := (p->>'day')::date;
    return jsonb_build_object('server_now',n,'settings',to_jsonb(s),
      'court',(select to_jsonb(ct) from cm_courts ct where ct.id=cid),
      'courts',(select jsonb_agg(to_jsonb(ct) order by ct.id) from cm_courts ct),
      'reservations',coalesce((select jsonb_agg(cm_booking_json(id,false) order by hour,created_at desc)
        from cm_reservations where court_id=cid and day=d),'[]'::jsonb),
      'blocks',coalesce((select jsonb_agg(to_jsonb(x)) from cm_blocks x where court_id=cid and day=d and active),'[]'::jsonb),
      'incidents',coalesce((select jsonb_agg(to_jsonb(x) order by created_at desc) from
        (select i.*,rr.court_id,coalesce(ct.name,'General') as court_name from cm_incidents i left join cm_reservations rr on rr.id=i.reservation_id left join cm_courts ct on ct.id=rr.court_id where i.resolved_at is null and (rr.court_id=cid or i.reservation_id is null) order by i.created_at desc limit 100) x),'[]'::jsonb));
  elsif p_action='reserve' or p_action='admin_reserve' then
    select * into r from cm_reservations where request_id=(p->>'request_id')::uuid;
    if found then
      if r.token_hash<>p->>'token_hash' or r.court_id<>cid then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
      return cm_booking_json(r.id,true);
    end if;
    if not exists(select 1 from cm_courts where id=cid and enabled) then raise exception 'COURT_DISABLED'; end if;
    d := (p->>'day')::date; h := (p->>'hour')::integer;
    if h not between 15 and 23 or d>(n at time zone s.timezone)::date+120 then raise exception 'INVALID_DATE'; end if;
    starts := (d+make_time(h,0,0)) at time zone s.timezone;
    if starts<=n then raise exception 'SLOT_STARTED'; end if;
    if exists(select 1 from cm_blocks where court_id=cid and day=d and active and (hour is null or hour=h)) then raise exception 'SLOT_BLOCKED'; end if;
    if exists(select 1 from cm_reservations where court_id=cid and day=d and hour=h and status in ('pending','confirmed')) then raise exception 'SLOT_TAKEN'; end if;
    if p_action='reserve' and coalesce((p->>'accepted_policy')::boolean,false) is not true then raise exception 'POLICY_REQUIRED'; end if;
    if p ? 'quoted_total_cents' and ((p->>'quoted_total_cents')::integer<>s.total_cents or (p->>'quoted_deposit_cents')::integer<>s.deposit_cents) then raise exception 'PRICE_CHANGED'; end if;
    insert into cm_reservations(court_id,request_id,token_hash,day,hour,start_at,end_at,full_name,phone,source,total_cents,deposit_cents,expires_at,no_expiry,created_by,created_at,updated_at)
      values(cid,(p->>'request_id')::uuid,p->>'token_hash',d,h,starts,starts+interval '1 hour',
      trim(p->>'full_name'),p->>'phone',case when p_action='reserve' then 'public' else 'manual' end,
      s.total_cents,s.deposit_cents,
      case when p_action='admin_reserve' and coalesce((p->>'no_expiry')::boolean,false) then null else cm_payment_deadline(n,starts) end,
      p_action='admin_reserve' and coalesce((p->>'no_expiry')::boolean,false),p_actor,n,n) returning * into r;
    insert into cm_audit(reservation_id,actor_id,action,detail) values(r.id,p_actor,'Reserva creada',jsonb_build_object('source',r.source,'no_expiry',r.no_expiry,'court_id',r.court_id));
    return cm_booking_json(r.id,true);
  elsif p_action='read' or p_action='admin_detail' then
    if p_action='read' then select * into r from cm_reservations where token_hash=p->>'token_hash';
    else select * into r from cm_reservations where id=(p->>'id')::uuid; end if;
    if not found then raise exception 'NOT_FOUND'; end if;
    return jsonb_build_object('server_now',n,'reservation',cm_booking_json(r.id,p_action='admin_detail'));
  elsif p_action='due' then
    return coalesce((select jsonb_agg(to_jsonb(x)) from
      (select id,expires_at,start_at from cm_reservations
        where (status='pending' and not no_expiry and expires_at<=n)
          or (status in ('expired','cancelled','needs_attention') and not no_expiry
            and created_at>n-interval '24 hours'
            and (reconciled_at is null or reconciled_at<n-interval '5 minutes')
            and not exists(select 1 from cm_charges charge_check where charge_check.reservation_id=cm_reservations.id and charge_check.method='mercadopago'))
        order by reconciled_at nulls first,expires_at limit 12) x),'[]'::jsonb);
  elsif p_action='reconciled' then
    update cm_reservations set reconciled_at=n,reconciliation_ok=(p->>'ok')::boolean where id=(p->>'id')::uuid;
    return '{}'::jsonb;
  elsif p_action='expire' then
    for r in select * from cm_reservations where status='pending' and not no_expiry and expires_at<=n loop
      processing := exists(select 1 from cm_payment_attempts where reservation_id=r.id and status in ('pending','in_process','authorized','in_mediation'));
      if processing and n<least(r.expires_at+interval '2 hours',r.start_at) then continue; end if;
      if (not r.reconciliation_ok or r.reconciled_at is null or r.reconciled_at<n-interval '2 minutes')
          and n<least(r.expires_at+interval '15 minutes',r.start_at) then continue; end if;
      if processing or not r.reconciliation_ok or r.reconciled_at is null or r.reconciled_at<n-interval '2 minutes' then
        insert into cm_incidents(reservation_id,kind,reference,message)
          values(r.id,'reconciliation',r.id::text,'Retención finalizada: el pago requiere conciliación manual. Una aprobación posterior se vuelve a validar.')
          on conflict(kind,reference) do nothing;
      end if;
      update cm_reservations set status='expired',updated_at=n where id=r.id;
      insert into cm_audit(reservation_id,action) values(r.id,'Reserva vencida');
    end loop;
    return '{}'::jsonb;
  elsif p_action='checkout_claim' then
    select * into r from cm_reservations where token_hash=p->>'token_hash';
    if not found then raise exception 'NOT_FOUND'; end if;
    if r.status<>'pending' or r.expires_at is null or r.expires_at<=n or r.start_at<=n then raise exception 'PAYMENT_WINDOW_CLOSED'; end if;
    -- Un checkout previo al cierre tampoco permite iniciar un nuevo pago tras el bloqueo.
    if exists(select 1 from cm_blocks where court_id=r.court_id and day=r.day and active and (hour is null or hour=r.hour)) then raise exception 'SLOT_BLOCKED'; end if;
    insert into cm_checkouts(reservation_id) values(r.id) on conflict do nothing;
    select * into b from cm_checkouts where reservation_id=r.id;
    if b.checkout_url is not null then return jsonb_build_object('url',b.checkout_url); end if;
    if b.lease_until>n then raise exception 'CHECKOUT_BUSY'; end if;
    update cm_checkouts set lease_until=n+interval '20 seconds',lease_id=(p->>'lease_id')::uuid where reservation_id=r.id;
    return jsonb_build_object('reservation',cm_booking_json(r.id,false));
  elsif p_action='checkout_save' then
    update cm_checkouts set preference_id=p->>'preference_id',checkout_url=p->>'url',lease_until=null
      where reservation_id=(p->>'id')::uuid and lease_id=(p->>'lease_id')::uuid;
    return '{}'::jsonb;
  elsif p_action='payment_event' then
    select * into r from cm_reservations where id=(p->>'reservation_id')::uuid;
    if not found then raise exception 'NOT_FOUND'; end if;
    if exists(select 1 from cm_payment_attempts where provider_id=p->>'provider_id' and
      (reservation_id<>r.id or provider_updated_at>=(p->>'updated_at')::timestamptz)) then return '{}'::jsonb; end if;
    insert into cm_payment_attempts(provider_id,reservation_id,status,amount_cents,provider_updated_at)
      values(p->>'provider_id',r.id,p->>'status',(p->>'amount_cents')::integer,(p->>'updated_at')::timestamptz)
      on conflict(provider_id) do update set status=excluded.status,provider_updated_at=excluded.provider_updated_at,updated_at=n;
    if p->>'status'='approved' and not exists(select 1 from cm_charges where provider_id=p->>'provider_id') then
      select coalesce(sum(amount_cents),0) into dep from cm_charges where reservation_id=r.id and kind='deposit';
      insert into cm_charges(reservation_id,amount_cents,kind,method,provider_id,idempotency_key)
        values(r.id,(p->>'amount_cents')::integer,case when dep=0 then 'deposit' else 'extra' end,'mercadopago',p->>'provider_id',gen_random_uuid());
      if dep>0 then
        insert into cm_incidents(reservation_id,kind,reference,message)
          values(r.id,'additional_payment',p->>'provider_id','Se recibió un cobro adicional. Revisar y gestionar su devolución.')
          on conflict do nothing;
      else
        occupied := exists(select 1 from cm_reservations where court_id=r.court_id and day=r.day and hour=r.hour and id<>r.id and status in ('pending','confirmed'));
        blocked := exists(select 1 from cm_blocks where court_id=r.court_id and day=r.day and active and (hour is null or hour=r.hour)
          and not(hour is null and r.status in ('pending','confirmed') and created_at>=r.created_at));
        if r.status in ('pending','confirmed') or
            (r.status='expired' and not occupied and not blocked and r.start_at>n) then
          -- Reserva vigente previa a lluvia conserva su pago; tardías deben ser futuras y libres.
          if r.status='pending' and (r.expires_at<=n or r.start_at<=n) and (occupied or blocked or r.start_at<=n) then
            update cm_reservations set status='needs_attention',updated_at=n where id=r.id;
          else
            update cm_reservations set status='confirmed',updated_at=n where id=r.id;
          end if;
        else
          if r.status<>'cancelled' then update cm_reservations set status='needs_attention',updated_at=n where id=r.id; end if;
        end if;
        select * into r from cm_reservations where id=r.id;
        if r.status in ('needs_attention','cancelled') then
          insert into cm_incidents(reservation_id,kind,reference,message)
            values(r.id,'late_payment',p->>'provider_id','Pago recibido sin turno asignable. Requiere gestión del administrador.')
            on conflict do nothing;
        end if;
      end if;
      insert into cm_audit(reservation_id,action,detail) values(r.id,'Pago de Mercado Pago verificado',jsonb_build_object('payment_id',p->>'provider_id','amount_cents',p->'amount_cents'));
    elsif p->>'status' in ('refunded','charged_back','cancelled') and exists(select 1 from cm_charges where provider_id=p->>'provider_id') then
      insert into cm_incidents(reservation_id,kind,reference,message)
        values(r.id,'payment_reversal',p->>'provider_id','Mercado Pago informa una reversión del pago. Revisar cobros y devoluciones.')
        on conflict do nothing;
    end if;
    return '{}'::jsonb;
  elsif p_action='incident' then
    insert into cm_incidents(reservation_id,kind,reference,message)
      values((p->>'id')::uuid,p->>'kind',p->>'reference',p->>'message') on conflict do nothing;
    return '{}'::jsonb;
  elsif p_action='cancel_quote' or p_action='cancel' or p_action='admin_cancel_quote' or p_action='admin_cancel' then
    if p_action like 'admin%' then select * into r from cm_reservations where id=(p->>'id')::uuid;
    else select * into r from cm_reservations where token_hash=p->>'token_hash'; end if;
    if not found then raise exception 'NOT_FOUND'; end if;
    if r.status not in ('pending','confirmed') then raise exception 'NOT_CANCELLABLE'; end if;
    select coalesce(sum(amount_cents),0) into dep from cm_charges where reservation_id=r.id and kind='deposit';
    eligible := cm_refund_eligible(r.start_at,n);
    amt := case when eligible then least(dep,r.deposit_cents)::integer else 0 end;
    result := jsonb_build_object('eligible',eligible,'refund_cents',amt,'server_now',n,
      'has_other_charges',exists(select 1 from cm_charges where reservation_id=r.id and kind<>'deposit'));
    if p_action in ('cancel_quote','admin_cancel_quote') then return result; end if;
    if (p->>'expected_eligible')::boolean is distinct from eligible or
       (p->>'expected_refund_cents')::integer is distinct from amt then
      return jsonb_build_object('condition_changed',true,'quote',result);
    end if;
    update cm_reservations set status='cancelled',updated_at=n where id=r.id;
    if amt>0 then
      select * into c from cm_charges where reservation_id=r.id and kind='deposit' order by created_at limit 1;
      insert into cm_refunds(reservation_id,charge_id,amount_cents,status)
        values(r.id,c.id,amt,case when c.method='mercadopago' then 'pending' else 'manual_pending' end) on conflict do nothing;
    end if;
    if (result->>'has_other_charges')::boolean then
      insert into cm_incidents(reservation_id,kind,reference,message)
        values(r.id,'other_charges',r.id::text,'Reserva cancelada con otros cobros: definir gestión de esos importes.') on conflict do nothing;
    end if;
    insert into cm_audit(reservation_id,actor_id,action,detail) values(r.id,p_actor,'Reserva cancelada',result);
    return jsonb_build_object('condition_changed',false,'reservation',cm_booking_json(r.id,true));
  elsif p_action='admin_charge' then
    select * into c from cm_charges where idempotency_key=(p->>'request_id')::uuid;
    if found then
      if c.reservation_id<>(p->>'id')::uuid then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
      return cm_booking_json(c.reservation_id,true);
    end if;
    select * into r from cm_reservations where id=(p->>'id')::uuid;
    if not found then raise exception 'NOT_FOUND'; end if;
    if r.status not in ('pending','confirmed') then raise exception 'NOT_CHARGEABLE'; end if;
    select coalesce(sum(amount_cents),0),coalesce(sum(amount_cents) filter(where kind='deposit'),0)
      into paid,dep from cm_charges where reservation_id=r.id;
    amt := (p->>'amount_cents')::integer;
    if amt<=0 or amt>r.total_cents-paid or p->>'method' not in ('cash','transfer','other') then raise exception 'INVALID_CHARGE'; end if;
    if p->>'kind'='deposit' and (dep>0 or amt<>r.deposit_cents) then raise exception 'INVALID_DEPOSIT'; end if;
    if p->>'kind'='balance' and dep=0 then raise exception 'DEPOSIT_REQUIRED'; end if;
    if p->>'kind' not in ('deposit','balance') then raise exception 'INVALID_CHARGE'; end if;
    insert into cm_charges(reservation_id,amount_cents,kind,method,idempotency_key,created_by)
      values(r.id,amt,p->>'kind',p->>'method',(p->>'request_id')::uuid,p_actor);
    update cm_reservations set status='confirmed',updated_at=n where id=r.id;
    insert into cm_audit(reservation_id,actor_id,action,detail)
      values(r.id,p_actor,'Cobro manual registrado',jsonb_build_object('amount_cents',amt,'method',p->>'method','kind',p->>'kind'));
    return cm_booking_json(r.id,true);
  elsif p_action='refund_due' then
    return coalesce((select jsonb_agg(to_jsonb(x)) from
      (select id from cm_refunds where status in ('pending','error','processing') and (lease_until is null or lease_until<n)
        order by updated_at limit 8) x),'[]'::jsonb);
  elsif p_action='refund_claim' then
    select * into f from cm_refunds where id=(p->>'id')::uuid;
    if not found or f.status in ('completed','manual_pending') or f.lease_until>n then return null; end if;
    update cm_refunds set status='processing',lease_until=n+interval '45 seconds',lease_id=(p->>'lease_id')::uuid,updated_at=n where id=f.id;
    select * into c from cm_charges where id=f.charge_id;
    return to_jsonb(f)||jsonb_build_object('payment_id',c.provider_id);
  elsif p_action='refund_result' then
    select * into f from cm_refunds where id=(p->>'id')::uuid and lease_id=(p->>'lease_id')::uuid;
    if not found then return '{}'::jsonb; end if;
    update cm_refunds set status=p->>'status',provider_refund_id=coalesce(p->>'provider_refund_id',provider_refund_id),
      lease_until=case when p->>'status'='processing' then n+interval '1 minute' else null end,updated_at=n where id=f.id;
    if p->>'status'='error' then
      insert into cm_incidents(reservation_id,kind,reference,message)
        values(f.reservation_id,'refund',f.id::text,'No se pudo verificar la devolución. Se reintentará con la misma clave de idempotencia.') on conflict do nothing;
    elsif p->>'status'='completed' then
      update cm_incidents set resolved_at=n where kind='refund' and reference=f.id::text;
    end if;
    insert into cm_audit(reservation_id,action,detail) values(f.reservation_id,'Devolución actualizada',jsonb_build_object('status',p->>'status','refund_id',f.id));
    return '{}'::jsonb;
  elsif p_action='admin_refund_retry' then
    select * into f from cm_refunds where id=(p->>'id')::uuid;
    if not found then raise exception 'NOT_FOUND'; end if;
    if f.status not in ('pending','error','processing') then raise exception 'INVALID_REFUND'; end if;
    insert into cm_audit(reservation_id,actor_id,action,detail) values(f.reservation_id,p_actor,'Reintento de devolución solicitado',jsonb_build_object('refund_id',f.id));
    return jsonb_build_object('id',f.id);
  elsif p_action='admin_refund_complete' then
    select * into f from cm_refunds where id=(p->>'id')::uuid;
    if not found then raise exception 'NOT_FOUND'; end if;
    if f.status='completed' then return '{}'::jsonb; end if;
    if f.status<>'manual_pending' or length(trim(p->>'method'))<3 then raise exception 'INVALID_REFUND'; end if;
    update cm_refunds set status='completed',completed_by=p_actor,method=p->>'method',updated_at=n where id=f.id;
    insert into cm_audit(reservation_id,actor_id,action,detail) values(f.reservation_id,p_actor,'Devolución manual completada',jsonb_build_object('method',p->>'method'));
    return '{}'::jsonb;
  elsif p_action='admin_block' then
    d := (p->>'day')::date; h := (p->>'hour')::integer;
    insert into cm_blocks(court_id,day,hour,reason,active,created_by)
      values(cid,d,h,case when h is null then 'Lluvia' else 'Bloqueo individual' end,(p->>'active')::boolean,p_actor)
      on conflict(court_id,day,(coalesce(hour,0))) do update set active=excluded.active,updated_at=n,created_by=p_actor,
        created_at=case when not cm_blocks.active and excluded.active then n else cm_blocks.created_at end;
    insert into cm_audit(actor_id,action,detail) values(p_actor,
      case when (p->>'active')::boolean then 'Horarios bloqueados' else 'Horarios reabiertos' end,p||jsonb_build_object('court_id',cid));
    return '{}'::jsonb;
  elsif p_action='admin_prices' then
    update cm_settings set total_cents=(p->>'total_cents')::integer,deposit_cents=(p->>'deposit_cents')::integer,updated_at=n where id and court_id=cid;
    insert into cm_audit(actor_id,action,detail) values(p_actor,'Precios actualizados',p||jsonb_build_object('court_id',cid));
    return '{}'::jsonb;
  elsif p_action='admin_resolve_incident' then
    update cm_incidents set resolved_at=n where id=(p->>'id')::uuid;
    insert into cm_audit(actor_id,action,detail) values(p_actor,'Incidencia marcada como gestionada',p);
    return '{}'::jsonb;
  end if;
  raise exception 'UNKNOWN_ACTION';
end $$;
revoke all on function public.cm_booking_json(uuid,boolean) from public,anon,authenticated;
revoke all on function public.cm_command(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.cm_booking_json(uuid,boolean) to service_role;
grant execute on function public.cm_command(text,jsonb,uuid) to service_role;
