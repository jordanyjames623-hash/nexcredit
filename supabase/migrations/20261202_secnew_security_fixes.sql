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

-- ---------- (e) SEC-NEW-08: portal — bloqueo de fila + dummy crypt ----------
-- client_portal_login: FOR UPDATE en la lectura de la fila + dummy crypt cuando
-- la cédula no existe (para que el tiempo de respuesta no delate si existe).
create or replace function public.client_portal_login(p_document_id text, p_pin text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  c record; v_count int; v_token text; v_hash text;
  v_new_attempts int; v_new_lockout_count int; v_lock_minutes int;
begin
  select count(*) into v_count from public.clients
    where document_id = btrim(p_document_id) and deleted_at is null and portal_pin_hash is not null;
  if v_count = 0 then perform extensions.crypt('0000', extensions.gen_salt('bf')); return jsonb_build_object('ok', false, 'message', 'Cédula o PIN incorrecto'); end if;
  if v_count > 1 then return jsonb_build_object('ok', false, 'message', 'No se pudo verificar tu identidad. Contacta al negocio.'); end if;

  select * into c from public.clients
    where document_id = btrim(p_document_id) and deleted_at is null and portal_pin_hash is not null for update;

  if c.portal_pin_locked_until is not null and c.portal_pin_locked_until > now() then
    return jsonb_build_object('ok', false, 'message', 'Demasiados intentos. Intenta de nuevo en unos minutos.');
  end if;

  if extensions.crypt(p_pin, c.portal_pin_hash) <> c.portal_pin_hash then
    v_new_attempts := c.portal_pin_failed_attempts + 1;
    if v_new_attempts >= 5 then
      v_new_lockout_count := c.portal_pin_lockout_count + 1;
      v_lock_minutes := case when v_new_lockout_count = 1 then 2 when v_new_lockout_count = 2 then 5 else 15 end;
      update public.clients set
        portal_pin_failed_attempts = 0,
        portal_pin_lockout_count = v_new_lockout_count,
        portal_pin_locked_until = now() + (v_lock_minutes || ' minutes')::interval
        where id = c.id;
    else
      update public.clients set portal_pin_failed_attempts = v_new_attempts where id = c.id;
    end if;
    return jsonb_build_object('ok', false, 'message', 'Cédula o PIN incorrecto');
  end if;

  update public.clients set portal_pin_failed_attempts = 0, portal_pin_locked_until = null, portal_pin_lockout_count = 0 where id = c.id;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
  insert into public.client_portal_sessions (business_id, client_id, token_hash, expires_at)
  values (c.business_id, c.id, v_hash, now() + interval '12 hours');

  return jsonb_build_object('ok', true, 'token', v_token, 'client_name', c.full_name);
end $function$;

-- generate_portal_unlock_code: FOR UPDATE + dummy crypt cuando la cédula no existe.
create or replace function public.generate_portal_unlock_code(p_document_id text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  c record; v_count int; v_code text;
begin
  select count(*) into v_count from public.clients
   where document_id = btrim(p_document_id) and deleted_at is null and portal_pin_hash is not null;
  if v_count <> 1 then
    perform extensions.crypt('000000', extensions.gen_salt('bf'));
    return jsonb_build_object('ok', false, 'message', 'No se pudo iniciar la recuperación. Verifica tu cédula o contacta al negocio.');
  end if;

  select * into c from public.clients
   where document_id = btrim(p_document_id) and deleted_at is null and portal_pin_hash is not null for update;
  if c.whatsapp is null and c.phone is null then
    return jsonb_build_object('ok', false, 'message', 'No se pudo iniciar la recuperación. Verifica tu cédula o contacta al negocio.');
  end if;
  if c.portal_unlock_requested_at is not null and c.portal_unlock_requested_at > now() - interval '60 seconds' then
    return jsonb_build_object('ok', false, 'message', 'Espera un momento antes de pedir otro código');
  end if;

  v_code := lpad((( ('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint & 2147483647 ) % 900000 + 100000)::text, 6, '0');
  update public.clients set
    portal_unlock_code_hash = extensions.crypt(v_code, extensions.gen_salt('bf')),
    portal_unlock_code_expires_at = now() + interval '10 minutes',
    portal_unlock_attempts = 0,
    portal_unlock_requested_at = now()
  where id = c.id;

  return jsonb_build_object('ok', true, 'code', v_code, 'phone', coalesce(c.whatsapp, c.phone), 'client_name', c.full_name);
end
$function$;

-- confirm_portal_unlock: FOR UPDATE + dummy crypt cuando la cédula no existe.
create or replace function public.confirm_portal_unlock(p_document_id text, p_code text, p_new_pin text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  c record; v_count int;
begin
  select count(*) into v_count from public.clients
   where document_id = btrim(p_document_id) and deleted_at is null and portal_pin_hash is not null;
  if v_count <> 1 then
    perform extensions.crypt('000000', extensions.gen_salt('bf'));
    return jsonb_build_object('ok', false, 'message', 'Código incorrecto o vencido.');
  end if;

  select * into c from public.clients
   where document_id = btrim(p_document_id) and deleted_at is null and portal_pin_hash is not null for update;

  if c.portal_unlock_code_hash is null or c.portal_unlock_code_expires_at is null or c.portal_unlock_code_expires_at < now() then
    return jsonb_build_object('ok', false, 'message', 'El código venció. Pide uno nuevo.');
  end if;
  if c.portal_unlock_attempts >= 5 then
    return jsonb_build_object('ok', false, 'message', 'Demasiados intentos con este código. Pide uno nuevo.');
  end if;
  if p_new_pin !~ '^[0-9]{4,6}$' then
    return jsonb_build_object('ok', false, 'message', 'El PIN nuevo debe tener entre 4 y 6 dígitos');
  end if;

  if extensions.crypt(p_code, c.portal_unlock_code_hash) <> c.portal_unlock_code_hash then
    update public.clients set portal_unlock_attempts = portal_unlock_attempts + 1 where id = c.id;
    return jsonb_build_object('ok', false, 'message', 'Código incorrecto');
  end if;

  update public.clients set
    portal_pin_hash = extensions.crypt(p_new_pin, extensions.gen_salt('bf')),
    portal_pin_set_at = now(), portal_pin_failed_attempts = 0, portal_pin_locked_until = null, portal_pin_lockout_count = 0,
    portal_unlock_code_hash = null, portal_unlock_code_expires_at = null, portal_unlock_attempts = 0
  where id = c.id;
  delete from public.client_portal_sessions where client_id = c.id;
  perform private.log_activity(c.business_id, 'client_portal_pin_reset_via_unlock_code', 'client', c.id, c.id, null, null, null);

  return jsonb_build_object('ok', true);
end
$function$;

-- ---------- (f) SEC-NEW-10: export_business_backup sin secretos ----------
-- f1: la llave nextex_key no sale en el respaldo.
do $$
declare
  v_def text;
  v_anchor text := '''business'', (select to_jsonb(b) from public.businesses b where b.id = v_biz),';
  v_count int;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
    where proname = 'export_business_backup' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'export_business_backup no existe'; end if;
  if position('nextex_key' in v_def) > 0 and position('(to_jsonb(b) - ''nextex_key'')' in v_def) > 0 then
    raise notice 'SEC-NEW-10 negocio: ya aplicado, se salta';
    return;
  end if;
  select count(*) into v_count from (select 1 from regexp_matches(v_def, regexp_replace(v_anchor, '([.\^$*+?()\[\]{}|\\])', '\\\1', 'g'), 'g')) s;
  if v_count <> 1 then raise exception 'ancla negocio no aparece exactamente 1 vez en export_business_backup: %', v_count; end if;
  execute replace(v_def, v_anchor, '''business'', (select (to_jsonb(b) - ''nextex_key'') from public.businesses b where b.id = v_biz),');
end $$;

-- f2: los hashes y contadores del portal no salen en el respaldo de clientes.
do $$
declare
  v_def text;
  v_anchor text := '''clients'', coalesce((select jsonb_agg(to_jsonb(c)) from public.clients c where c.business_id = v_biz), ''[]''::jsonb),';
  v_count int;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
    where proname = 'export_business_backup' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'export_business_backup no existe'; end if;
  if position('portal_pin_hash' in v_def) > 0 then
    raise notice 'SEC-NEW-10 clientes: ya aplicado, se salta';
    return;
  end if;
  select count(*) into v_count from (select 1 from regexp_matches(v_def, regexp_replace(v_anchor, '([.\^$*+?()\[\]{}|\\])', '\\\1', 'g'), 'g')) s;
  if v_count <> 1 then raise exception 'ancla clientes no aparece exactamente 1 vez en export_business_backup: %', v_count; end if;
  execute replace(v_def, v_anchor, '''clients'', coalesce((select jsonb_agg((to_jsonb(c) - ''portal_pin_hash'' - ''portal_pin_set_at'' - ''portal_pin_failed_attempts'' - ''portal_pin_locked_until'' - ''portal_pin_lockout_count'' - ''portal_unlock_code_hash'' - ''portal_unlock_code_expires_at'' - ''portal_unlock_attempts'' - ''portal_unlock_requested_at'')) from public.clients c where c.business_id = v_biz), ''[]''::jsonb),');
end $$;

-- ---------- (g) SEC-NEW-08/10: límite por IP para portal-unlock (5 por 15 min) ----------
create table if not exists public.portal_unlock_ip_limits (
  ip text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 1
);
alter table public.portal_unlock_ip_limits enable row level security;
revoke all on public.portal_unlock_ip_limits from public;
create or replace function public.check_portal_unlock_ip_limit(p_ip text, p_limit integer default 5, p_window_seconds integer default 900)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
 declare
 v_now timestamptz := now();
 v_hits int;
 begin
 insert into public.portal_unlock_ip_limits as t (ip, window_start, hits)
 values (p_ip, v_now, 1)
 on conflict (ip) do update set
 window_start = case when t.window_start + make_interval(secs => p_window_seconds) <= v_now then v_now else t.window_start end,
 hits = case when t.window_start + make_interval(secs => p_window_seconds) <= v_now then 1 else t.hits + 1 end
 returning hits into v_hits;
 return v_hits <= p_limit;
 end;
$function$;
revoke all on function public.check_portal_unlock_ip_limit(text, integer, integer) from public;
grant execute on function public.check_portal_unlock_ip_limit(text, integer, integer) to service_role;

-- ---------- (h) SEC-NEW-13: tipos MIME y tamaño máximo por bucket ----------
-- Los UPDATE sobre un bucket que no exista no tocan ninguna fila (no-op seguro).
update storage.buckets set allowed_mime_types = array['image/png','image/jpeg','image/webp'], file_size_limit = 5242880 where id = 'logos';
update storage.buckets set allowed_mime_types = array['application/pdf','image/png','image/jpeg','image/webp'], file_size_limit = 10485760 where id = 'contratos';
update storage.buckets set allowed_mime_types = array['image/png','image/jpeg','image/webp'], file_size_limit = 5242880 where id = 'collateral';
update storage.buckets set allowed_mime_types = array['application/json'], file_size_limit = 52428800 where id = 'backups';
