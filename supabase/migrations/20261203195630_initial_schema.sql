-- Cancha Maciel. Importes en centavos ARS; acceso solo desde Functions.
create table public.cm_settings (
  id boolean primary key default true check (id),
  name text not null default 'Cancha Maciel',
  timezone text not null default 'America/Argentina/Buenos_Aires',
  total_cents integer not null default 2000000 check (total_cents > 0),
  deposit_cents integer not null default 500000 check (deposit_cents > 0 and deposit_cents <= total_cents),
  updated_at timestamptz not null default now()
);
insert into public.cm_settings(id) values(true);
create table public.cm_admins (
  user_id uuid primary key references auth.users(id),
  created_at timestamptz not null default now()
);
create table public.cm_blocks (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  hour smallint check (hour between 15 and 23),
  reason text not null,
  active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index cm_block_scope on public.cm_blocks(day, coalesce(hour,0));
create table public.cm_reservations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('CM-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
  request_id uuid not null unique,
  token_hash text not null unique check (length(token_hash)=64),
  day date not null,
  hour smallint not null check(hour between 15 and 23),
  start_at timestamptz not null,
  end_at timestamptz not null,
  full_name text not null check(length(full_name) between 3 and 100),
  phone text not null check(phone ~ '^\+549[0-9]{10}$'),
  status text not null default 'pending' check(status in ('pending','confirmed','cancelled','expired','needs_attention')),
  source text not null check(source in ('public','manual')),
  total_cents integer not null check(total_cents>0),
  deposit_cents integer not null check(deposit_cents>0 and deposit_cents<=total_cents),
  expires_at timestamptz,
  no_expiry boolean not null default false,
  policy_version text not null default '2026-12-03',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reconciled_at timestamptz,
  reconciliation_ok boolean not null default false,
  check(end_at = start_at + interval '1 hour'),
  check(start_at = ((day + make_time(hour,0,0)) at time zone 'America/Argentina/Buenos_Aires')),
  check((no_expiry and source='manual' and expires_at is null) or (not no_expiry and expires_at is not null))
);
-- Una misma protección para reservas manuales, públicas y aprobaciones tardías.
create unique index cm_one_reservation_per_slot on public.cm_reservations(day,hour)
  where status in ('pending','confirmed');
create index cm_reservation_due on public.cm_reservations(expires_at) where status='pending';
create table public.cm_payment_attempts (
  provider_id text primary key,
  reservation_id uuid not null references public.cm_reservations(id),
  status text not null,
  amount_cents integer not null,
  provider_updated_at timestamptz not null,
  updated_at timestamptz not null default now()
);
create index cm_attempt_reservation on public.cm_payment_attempts(reservation_id);
create table public.cm_checkouts (
  reservation_id uuid primary key references public.cm_reservations(id),
  preference_id text,
  checkout_url text,
  lease_until timestamptz,
  lease_id uuid
);
create table public.cm_charges (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.cm_reservations(id),
  amount_cents integer not null check(amount_cents>0),
  kind text not null check(kind in ('deposit','balance','extra')),
  method text not null check(method in ('mercadopago','cash','transfer','other')),
  provider_id text unique,
  idempotency_key uuid not null unique,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  check((method='mercadopago') = (provider_id is not null))
);
create index cm_charge_reservation on public.cm_charges(reservation_id);
create table public.cm_refunds (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null references public.cm_reservations(id),
  charge_id uuid not null unique references public.cm_charges(id),
  amount_cents integer not null check(amount_cents>0),
  status text not null default 'pending' check(status in ('pending','processing','completed','error','manual_pending')),
  provider_refund_id text,
  idempotency_key uuid not null unique default gen_random_uuid(),
  lease_until timestamptz,
  lease_id uuid,
  method text,
  completed_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cm_refund_reservation on public.cm_refunds(reservation_id);
create table public.cm_incidents (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid references public.cm_reservations(id),
  kind text not null,
  reference text not null,
  message text not null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique(kind,reference)
);
create index cm_incident_reservation on public.cm_incidents(reservation_id);
create table public.cm_audit (
  id bigint generated always as identity primary key,
  reservation_id uuid references public.cm_reservations(id),
  actor_id uuid references auth.users(id),
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index cm_audit_reservation on public.cm_audit(reservation_id);
create table public.cm_rate_limits (
  key text primary key,
  hits integer not null default 1,
  expires_at timestamptz not null
);
-- Ninguna tabla se expone al navegador, tampoco a usuarios autenticados.
do $$
declare t text;
begin
  foreach t in array array['cm_settings','cm_admins','cm_blocks','cm_reservations','cm_payment_attempts','cm_checkouts','cm_charges','cm_refunds','cm_incidents','cm_audit','cm_rate_limits'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant all on public.%I to service_role',t);
  end loop;
end $$;
revoke all on sequence public.cm_audit_id_seq from anon, authenticated;
grant all on sequence public.cm_audit_id_seq to service_role;

