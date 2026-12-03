-- ============================================================
-- SEC-NEW: lote de fixes de seguridad (auditoría externa 2026-12-02)
-- Aplicado en vivo 2026-12-02. Verificación previa contra repo + vivo:
--  01 BYPASS MFA confirmado -> guarda AAL2 en current_business_id (a)
--  02 VISTAS: las 10 ya tienen security_invoker=true (verificado en vivo)
--     y las políticas SELECT de las tablas base ya filtran por negocio
--     -> SIN CAMBIO, solo verificación
--  03 PUSH confirmado -> política push_subscriptions por negocio + endpoint (b)
--  04 PROFILES: authenticated solo puede UPDATE en 4 columnas (verificado)
--     y is_platform_admin es SELECT solamente -> SIN CAMBIO
--  05 p_paid_at sin límite confirmado -> futuro rechazado, retroactivo de
--     no-dueño queda en auditoría (c) [la cola offline manda queued_at]
--  06 hashes del portal en /actividad confirmado (7 filas) -> quitarlos (d)
--  08 portal sin FOR UPDATE confirmado -> bloqueo de fila + dummy crypt (e)
--  10 nextex_key en claro dentro del respaldo confirmado -> quitarlo (f)
--     + límite por IP para portal-unlock (g)
--  13 buckets sin MIME/tamaño -> límites por bucket (h)
-- ============================================================

-- ---------- (a) SEC-NEW-01: guarda AAL2 en private.current_business_id ----------
-- Si el usuario tiene un factor TOTP verificado pero su sesión no es aal2
-- (solo contraseña), no devuelve ningún negocio: la app muestra el reto 2FA.
-- Sin sesión (service_role, cron) auth.uid() es null y el exists es falso: pasa.
create or replace function private.current_business_id()
 returns uuid
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
begin
  if exists (select 1 from auth.mfa_factors where user_id = (select auth.uid()) and status = 'verified')
     and coalesce((auth.jwt() ->> 'aal'), 'aal1') <> 'aal2' then
    return null;
  end if;
  return (select business_id from public.business_members where user_id = (select auth.uid()) and is_active limit 1);
end;
$function$;

-- ---------- (b) SEC-NEW-03: política push_subscriptions por negocio + endpoint ----------
drop policy if exists push_subscriptions_own on public.push_subscriptions;
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (auth.uid() = user_id and business_id = private.current_business_id())
  with check (auth.uid() = user_id and business_id = private.current_business_id()
    and endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.apple\.com|services\.mozilla\.com|notify\.windows\.com)/');

-- ---------- (c) SEC-NEW-05: register_payment ----------
-- c1: la fecha del pago nunca puede ser futura.
do $$
declare
  v_def text;
  v_anchor text := 'if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_count int;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
    where proname = 'register_payment' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'register_payment no existe'; end if;
  if position('La fecha del pago no puede ser futura' in v_def) > 0 then
    raise notice 'SEC-NEW-05 futuro: ya aplicado, se salta';
    return;
  end if;
  select count(*) into v_count from (select 1 from regexp_matches(v_def, regexp_replace(v_anchor, '([.\^$*+?()\[\]{}|\\])', '\\\1', 'g'), 'g')) s;
  if v_count <> 1 then raise exception 'ancla futuro no aparece exactamente 1 vez en register_payment: %', v_count; end if;
  execute replace(v_def, v_anchor, v_anchor || chr(10) ||
    '  -- SEC-NEW-05: la fecha del pago nunca puede ser futura.' || chr(10) ||
    '  if p_paid_at is not null and p_paid_at > now() + interval ''5 minutes'' then' || chr(10) ||
    '    raise exception ''La fecha del pago no puede ser futura'' using errcode = ''22008'';' || chr(10) ||
    '  end if;');
end $$;

-- c2: un pago retroactivo de un no-dueño queda registrado como alerta auditable
-- (la cola offline legítima manda p_paid_at = queued_at, por eso no se rechaza).
do $$
declare
  v_def text;
  v_anchor text := 'from public.loan_installments x where x.loan_id = p_loan_id)));';
  v_count int;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
    where proname = 'register_payment' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'register_payment no existe'; end if;
  if position('backdated_payment' in v_def) > 0 then
    raise notice 'SEC-NEW-05 retroactivo: ya aplicado, se salta';
    return;
  end if;
  select count(*) into v_count from (select 1 from regexp_matches(v_def, regexp_replace(v_anchor, '([.\^$*+?()\[\]{}|\\])', '\\\1', 'g'), 'g')) s;
  if v_count <> 1 then raise exception 'ancla retroactivo no aparece exactamente 1 vez en register_payment: %', v_count; end if;
  execute replace(v_def, v_anchor, v_anchor || chr(10) ||
    '  -- SEC-NEW-05: pago retroactivo de un no-dueño -> alerta auditable.' || chr(10) ||
    '  if v_today < private.today() and not private.is_owner() then' || chr(10) ||
    '    perform private.log_activity(v_biz, ''backdated_payment'', ''payment'', v_payment_id, l.client_id, p_loan_id, t_cap + t_int + t_mora, jsonb_build_object(''paid_at'', p_paid_at, ''today'', private.today()));' || chr(10) ||
    '  end if;');
end $$;

-- ---------- (d) SEC-NEW-06: quitar las columnas del portal del log de clientes ----------
create or replace function private.strip_client_portal(p_row jsonb)
 returns jsonb
 language sql
 immutable security definer
 set search_path to ''
as $function$
  select p_row - 'updated_at' - 'portal_pin_hash' - 'portal_pin_set_at' - 'portal_pin_failed_attempts' - 'portal_pin_locked_until' - 'portal_pin_lockout_count' - 'portal_unlock_code_hash' - 'portal_unlock_code_expires_at' - 'portal_unlock_attempts' - 'portal_unlock_requested_at'
$function$;

create or replace function private.log_client_activity()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
  declare
    v_action text;
    v_before jsonb;
    v_after jsonb;
  begin
    if tg_op = 'INSERT' then
      v_action := 'client_created';
      v_before := null;
      v_after := private.strip_client_portal(to_jsonb(new));
    elsif tg_op = 'DELETE' and old.deleted_at is null then
      v_action := 'client_deleted';
      v_before := private.strip_client_portal(to_jsonb(old));
      v_after := null;
    elsif tg_op = 'UPDATE' and private.strip_client_portal(to_jsonb(old)) is distinct from private.strip_client_portal(to_jsonb(new))
      and (old.full_name, old.phone, old.status, old.assigned_to) is not distinct from (new.full_name, new.phone, new.status, new.assigned_to) then
      v_action := 'client_updated';
      v_before := private.strip_client_portal(to_jsonb(old));
      v_after := private.strip_client_portal(to_jsonb(new));
    else
      return new;
    end if;
    perform private.log_activity(new.business_id, v_action, 'client', new.id, new.id, null, null,
      jsonb_build_object('name', new.full_name), v_before, v_after);
    return new;
  end;
$function$;

-- Limpieza de las filas que ya guardaron los hashes (7 filas, antes/después se
-- llaman before_state / after_state). La tabla activity_logs tiene un guard
-- append-only (private.append_only_guard) que bloquea UPDATE: se desactivan sus
-- triggers solo durante esta limpieza, dentro de la misma transacción; si algo
-- falla, el rollback los restaura. Al final se verifica que queden activos.
do $$
declare r record;
begin
  for r in select tgname from pg_trigger where tgrelid = 'public.activity_logs'::regclass and not tgisinternal loop
    execute format('alter table public.activity_logs disable trigger %I', r.tgname);
  end loop;
end $$;

update public.activity_logs
set before_state = private.strip_client_portal(before_state),
    after_state = private.strip_client_portal(after_state)
where before_state ? 'portal_pin_hash' or before_state ? 'portal_unlock_code_hash'
   or after_state ? 'portal_pin_hash' or after_state ? 'portal_unlock_code_hash';

do $$
declare r record;
begin
  for r in select tgname from pg_trigger where tgrelid = 'public.activity_logs'::regclass and not tgisinternal loop
    execute format('alter table public.activity_logs enable trigger %I', r.tgname);
  end loop;
end $$;
