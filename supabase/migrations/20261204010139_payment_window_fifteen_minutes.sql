-- Nuevas reservas: 15 minutos o hasta el comienzo del turno, lo que ocurra primero.
-- No se alteran los vencimientos ni los pagos de reservas ya creadas.
create or replace function public.cm_payment_deadline(created timestamptz,starts timestamptz)
returns timestamptz language sql immutable security invoker set search_path=public,pg_temp
as $$ select least(created+interval '15 minutes',starts) $$;
revoke all on function public.cm_payment_deadline(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.cm_payment_deadline(timestamptz,timestamptz) to service_role;
