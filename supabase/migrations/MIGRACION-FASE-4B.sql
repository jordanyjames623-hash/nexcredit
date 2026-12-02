-- MIGRACION-FASE-4B.sql — Nexcredit / Capitalia — Fase 4B (contable solo lectura)
-- Decisión de JC 2026-12-02 (Opción A): contable = collaborator sin ninguna
-- clave de escritura en true. No hay marcador explícito; el bloqueo se calcula.
--
-- Claves de escritura (lista cerrada; una clave nueva que no esté aquí deja al
-- usuario como solo lectura por defecto — fail-closed):
--   employees.manage, expenses.create, expenses.update, routes.manage,
--   ruteo.open, cash_sessions.close_any
-- Claves de lectura del preset Contable (no bloquean nada por sí solas):
--   expenses.view, expenses.view_all, routes.view_all, cash_sessions.view_all,
--   ruteo.view_all, reports.view_all, loans.view_all
--
-- Parte 1: helper private.is_read_only().
-- Parte 2: guard al inicio de las 13 RPC de escritura que hoy NO bloquean al
--   contable (reemplazo guardado sobre la definición viva: si el ancla no
--   aparece exactamente 1 vez, el bloque falla sin cambiar nada).
--   register_payment, create_loan, void_payment, update_loan_terms,
--   set_application_status, create_loan_application, complete_loan_application,
--   open_cash_session, close_cash_session, set_close_password,
--   mark_renewal_interest, record_gestion, set_collection_override.
-- Parte 3: RLS de escritura directa (PENDIENTE de la lectura en vivo de
--   pg_policies; se añade cuando llegue).
--
-- NO se toca (ya bloquean al contable o no son escritura de colaboradores):
--   open_ruteo (ya exige is_owner() o has_permission('ruteo.open')),
--   close_commission_period / adjust_closed_period / create_api_key /
--   revoke_api_key / set_member_branch / export_business_backup (solo dueño),
--   record_portfolio_snapshot (retorna en silencio si no es dueño),
--   update_collaborator_permissions / set_collaborator_active (Fase 4A: ya
--   exigen can_manage_collaborators), verify_close_password (solo lectura),
--   client_portal_login / confirm_portal_unlock / portal_logout /
--   set_client_portal_pin / clear_client_portal_pin / generate_portal_unlock_code
--   (autenticación de clientes del portal, no de colaboradores).
--
-- Anclas verificadas contra las definiciones vivas 2026-12-02 (CSV en
-- ~/workspace/nexmemory/fase4b-funciones-vivo-2026-12-02.csv, 28 funciones,
-- length(def) = len en los 28 casos). Longitudes vivas de referencia:
--   register_payment 16921, create_loan 4955, void_payment 5086,
--   update_loan_terms 10694, set_application_status 2321,
--   create_loan_application 1693, complete_loan_application 1604,
--   open_cash_session 1807, close_cash_session 2414, set_close_password 700,
--   mark_renewal_interest 842, record_gestion 1436, set_collection_override 1716.

-- ===================== Parte 1: helper =====================

create or replace function private.is_read_only()
returns boolean
language sql
stable security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.business_members m
    where m.user_id = (select auth.uid())
      and m.is_active
      and m.role = 'collaborator'
      and not coalesce((m.permissions ->> 'employees.manage')::boolean, false)
      and not coalesce((m.permissions ->> 'expenses.create')::boolean, false)
      and not coalesce((m.permissions ->> 'expenses.update')::boolean, false)
      and not coalesce((m.permissions ->> 'routes.manage')::boolean, false)
      and not coalesce((m.permissions ->> 'ruteo.open')::boolean, false)
      and not coalesce((m.permissions ->> 'cash_sessions.close_any')::boolean, false)
  )
$function$;

-- ===================== Parte 2: guards en las RPC =====================
-- Patrón por función: si el ancla no aparece exactamente 1 vez, falla.
-- El guard va justo después del chequeo de negocio (o antes de la primera
-- lectura en close_cash_session, que no tiene chequeo de v_biz).

-- register_payment
do $$
declare
  v_def text;
  v_anchor text := '  if v_biz is null then raise exception ''No autorizado'' using errcode = ''42501''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'register_payment' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'register_payment no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en register_payment';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- create_loan
do $$
declare
  v_def text;
  v_anchor text := '  if v_biz is null then raise exception ''No autorizado'' using errcode = ''42501''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'create_loan' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'create_loan no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en create_loan';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- void_payment
do $$
declare
  v_def text;
  v_anchor text := '  if v_biz is null then raise exception ''No autorizado'' using errcode = ''42501''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'void_payment' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'void_payment no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en void_payment';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- update_loan_terms
do $$
declare
  v_def text;
  v_anchor text := '  if v_biz is null then raise exception ''No autorizado'' using errcode = ''42501''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'update_loan_terms' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'update_loan_terms no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en update_loan_terms';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- set_application_status
do $$
declare
  v_def text;
  v_anchor text := '  if v_biz is null then raise exception ''No autorizado'' using errcode = ''42501''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'set_application_status' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'set_application_status no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en set_application_status';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- create_loan_application
do $$
declare
  v_def text;
  v_anchor text := '  if v_biz is null then raise exception ''No autorizado'' using errcode = ''42501''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'create_loan_application' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'create_loan_application no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en create_loan_application';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- complete_loan_application
do $$
declare
  v_def text;
  v_anchor text := '  if v_biz is null then raise exception ''No autorizado'' using errcode = ''42501''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'complete_loan_application' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'complete_loan_application no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en complete_loan_application';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- open_cash_session
do $$
declare
  v_def text;
  v_anchor text := '  if v_biz is null then raise exception ''No perteneces a ningún negocio activo''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'open_cash_session' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'open_cash_session no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en open_cash_session';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- close_cash_session (sin chequeo de v_biz: el guard va antes de la lectura)
do $$
declare
  v_def text;
  v_anchor text := '  select * into v_session from public.cash_sessions where id = p_session_id and business_id = v_biz;';
  v_guard text := '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;' || chr(10);
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'close_cash_session' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'close_cash_session no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en close_cash_session';
  end if;
  v_new := replace(v_def, v_anchor, v_guard || v_anchor);
  execute v_new;
end $$;

-- set_close_password (sin chequeo de v_biz: el guard va tras el chequeo de sesión)
do $$
declare
  v_def text;
  v_anchor text := '  if v_uid is null then raise exception ''No has iniciado sesión''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'set_close_password' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'set_close_password no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en set_close_password';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- mark_renewal_interest
do $$
declare
  v_def text;
  v_anchor text := '  if v_biz is null then raise exception ''No autorizado'' using errcode = ''42501''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'mark_renewal_interest' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'mark_renewal_interest no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en mark_renewal_interest';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- record_gestion
do $$
declare
  v_def text;
  v_anchor text := '  if v_biz is null then raise exception ''No autorizado'' using errcode = ''42501''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'record_gestion' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'record_gestion no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en record_gestion';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- set_collection_override
do $$
declare
  v_def text;
  v_anchor text := '  if v_biz is null then raise exception ''No autorizado'' using errcode = ''42501''; end if;';
  v_guard text := chr(10) || '  if private.is_read_only() then raise exception ''Tu rol es de solo lectura'' using errcode = ''42501''; end if;';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'set_collection_override' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'set_collection_override no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor), 1) <> 2 then
    raise exception 'ancla debe aparecer exactamente 1 vez en set_collection_override';
  end if;
  v_new := replace(v_def, v_anchor, v_anchor || v_guard);
  execute v_new;
end $$;

-- ===================== Parte 3: RLS de escritura directa =====================
-- Lecturas en vivo 2026-12-02 (pg_policies + ALL + storage + grants):
--   * RLS activado (rowsecurity=true) en las 23 tablas revisadas.
--   * Las 10 tablas de configuración (collection_rules, commission_levels,
--     commission_settings, communication_templates, loan_products,
--     point_release_rules, point_rules, quality_tiers, risk_factors,
--     risk_levels) YA son solo dueño vía sus políticas *_write (cmd='ALL').
--   * push_subscriptions_own (cmd='ALL') es solo la suscripción propia
--     (auth.uid() = user_id): SE QUEDA, es un caso permitido.
--   * profiles_update es solo la fila propia: SE QUEDA (widgets propios).
--   * branches/businesses/settings/loan_applications_delete/visibility_grants
--     ya son solo dueño; expenses_insert ya exige expenses.create: no se tocan
--     (el guard sería redundante: is_owner() y has_permission ya devuelven
--     false para el contable).
--   * SE RECREAN (DROP + CREATE en una transacción; si un CREATE falla, todo
--     vuelve atrás) con AND NOT private.is_read_only() en USING y WITH CHECK:
--       public: clients_insert, clients_update, contracts_insert,
--         contracts_update, expenses_update, loans_update,
--         route_clients_insert/delete/update, route_collectors_insert/delete,
--         routes_insert/update.
--       storage.objects: contratos_insert/update/delete,
--         collateral_write/update/delete.
--     (contratos solo pedía misma carpeta de negocio; collateral pedía
--     can_manage_record, que un contable asignado SÍ cumple.)
--   * NO se tocan: backups_* y logos_* (solo dueño), logos_public_read y
--     collateral_read (lectura), ni las políticas SELECT.
--   * Misterio abierto (no bloquea la 4B; se verifica en vivo con el contable
--     de prueba): authenticated NO tiene ningún grant sobre clients (ni PUBLIC
--     tampoco) y sin embargo la app crea clientes con insert directo
--     (NewClient.tsx:34). La verificación con has_table_privilege va abajo.
--
-- Patrón de recreación: new_expr = (old_expr AND (NOT ( SELECT
-- private.is_read_only() AS is_read_only))). Las expresiones viejas son las
-- transcritas verbatim de pg_policies 2026-12-02 (CSV
-- ~/workspace/nexmemory/fase4b-policies-vivo-2026-12-02.csv, fragmentos
-- reensamblados y verificados contra el reporte).

begin;

-- ---- public.clients ----
drop policy if exists clients_insert on public.clients;
create policy clients_insert on public.clients for insert to authenticated
with check ((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

drop policy if exists clients_update on public.clients;
create policy clients_update on public.clients for update to authenticated
using (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND ((deleted_at IS NULL) OR ( SELECT private.is_owner() AS is_owner))) AND (NOT ( SELECT private.is_read_only() AS is_read_only)))
with check (((business_id = private.current_business_id()) AND ((deleted_at IS NULL) OR (NOT (EXISTS ( SELECT 1 FROM loans l WHERE ((l.client_id = clients.id) AND (l.status = 'active'::loan_status) AND (l.deleted_at IS NULL))))))) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

-- ---- public.contracts ----
drop policy if exists contracts_insert on public.contracts;
create policy contracts_insert on public.contracts for insert to authenticated
with check ((business_id = private.current_business_id()) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

drop policy if exists contracts_update on public.contracts;
create policy contracts_update on public.contracts for update to authenticated
using ((business_id = private.current_business_id()) AND (NOT ( SELECT private.is_read_only() AS is_read_only)))
with check ((business_id = private.current_business_id()) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

-- ---- public.expenses (solo update: el insert ya exige expenses.create) ----
drop policy if exists expenses_update on public.expenses;
create policy expenses_update on public.expenses for update to authenticated
using (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND ((deleted_at IS NULL) OR ( SELECT private.is_owner() AS is_owner)) AND private.can_manage_record(business_id, created_by, created_by)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)))
with check ((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

-- ---- public.loans ----
drop policy if exists loans_update on public.loans;
create policy loans_update on public.loans for update to authenticated
using (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND ((deleted_at IS NULL) OR ( SELECT private.is_owner() AS is_owner))) AND (NOT ( SELECT private.is_read_only() AS is_read_only)))
with check ((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

-- ---- public.route_clients ----
drop policy if exists route_clients_delete on public.route_clients;
create policy route_clients_delete on public.route_clients for delete to authenticated
using (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND (( SELECT private.is_owner() AS is_owner) OR ( SELECT private.has_permission('routes.manage'::text) AS has_permission) OR private.is_route_collector(route_id))) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

drop policy if exists route_clients_insert on public.route_clients;
create policy route_clients_insert on public.route_clients for insert to authenticated
with check (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND (( SELECT private.is_owner() AS is_owner) OR ( SELECT private.has_permission('routes.manage'::text) AS has_permission) OR private.is_route_collector(route_id)) AND (EXISTS ( SELECT 1 FROM clients c WHERE (c.id = route_clients.client_id)))) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

drop policy if exists route_clients_update on public.route_clients;
create policy route_clients_update on public.route_clients for update to authenticated
using (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND ( SELECT private.has_permission('routes.manage'::text) AS has_permission)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)))
with check (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND ( SELECT private.has_permission('routes.manage'::text) AS has_permission)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

-- ---- public.route_collectors ----
drop policy if exists route_collectors_delete on public.route_collectors;
create policy route_collectors_delete on public.route_collectors for delete to authenticated
using (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND ( SELECT private.has_permission('routes.manage'::text) AS has_permission)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

drop policy if exists route_collectors_insert on public.route_collectors;
create policy route_collectors_insert on public.route_collectors for insert to authenticated
with check (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND ( SELECT private.has_permission('routes.manage'::text) AS has_permission)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

-- ---- public.routes ----
drop policy if exists routes_insert on public.routes;
create policy routes_insert on public.routes for insert to authenticated
with check (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND ( SELECT private.has_permission('routes.manage'::text) AS has_permission)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

drop policy if exists routes_update on public.routes;
create policy routes_update on public.routes for update to authenticated
using (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND ( SELECT private.has_permission('routes.manage'::text) AS has_permission) AND ((deleted_at IS NULL) OR ( SELECT private.is_owner() AS is_owner))) AND (NOT ( SELECT private.is_read_only() AS is_read_only)))
with check (((business_id = ( SELECT private.current_business_id() AS current_business_id)) AND ( SELECT private.has_permission('routes.manage'::text) AS has_permission)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

-- ---- storage.objects: contratos (solo pedía misma carpeta de negocio) ----
drop policy if exists contratos_insert on storage.objects;
create policy contratos_insert on storage.objects for insert to authenticated
with check (((bucket_id = 'contratos'::text) AND ((storage.foldername(name))[1] = (private.current_business_id())::text)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

drop policy if exists contratos_update on storage.objects;
create policy contratos_update on storage.objects for update to authenticated
using (((bucket_id = 'contratos'::text) AND ((storage.foldername(name))[1] = (private.current_business_id())::text)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)))
with check (((bucket_id = 'contratos'::text) AND ((storage.foldername(name))[1] = (private.current_business_id())::text)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

drop policy if exists contratos_delete on storage.objects;
create policy contratos_delete on storage.objects for delete to authenticated
using (((bucket_id = 'contratos'::text) AND ((storage.foldername(name))[1] = (private.current_business_id())::text)) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

-- ---- storage.objects: collateral (pedía can_manage_record: contable asignado pasaba) ----
drop policy if exists collateral_write on storage.objects;
create policy collateral_write on storage.objects for insert to authenticated
with check (((bucket_id = 'collateral'::text) AND (EXISTS ( SELECT 1 FROM loans l WHERE (((l.id)::text = (storage.foldername(objects.name))[1]) AND private.can_manage_record(l.business_id, l.created_by, l.assigned_to))))) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

drop policy if exists collateral_update on storage.objects;
create policy collateral_update on storage.objects for update to authenticated
using (((bucket_id = 'collateral'::text) AND (EXISTS ( SELECT 1 FROM loans l WHERE (((l.id)::text = (storage.foldername(objects.name))[1]) AND private.can_manage_record(l.business_id, l.created_by, l.assigned_to))))) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

drop policy if exists collateral_delete on storage.objects;
create policy collateral_delete on storage.objects for delete to authenticated
using (((bucket_id = 'collateral'::text) AND (EXISTS ( SELECT 1 FROM loans l WHERE (((l.id)::text = (storage.foldername(objects.name))[1]) AND private.can_manage_record(l.business_id, l.created_by, l.assigned_to))))) AND (NOT ( SELECT private.is_read_only() AS is_read_only)));

commit;

-- ===================== Verificación =====================
-- Debe devolver 13 filas con contiene_guard = true:
-- select proname, strpos(pg_get_functiondef(oid), 'is_read_only') > 0 as contiene_guard
-- from pg_proc
-- where proname in ('register_payment','create_loan','void_payment','update_loan_terms',
--   'set_application_status','create_loan_application','complete_loan_application',
--   'open_cash_session','close_cash_session','set_close_password',
--   'mark_renewal_interest','record_gestion','set_collection_override')
--   and pronamespace = 'public'::regnamespace;
-- Y el helper:
-- select proname, length(pg_get_functiondef(oid)) from pg_proc
-- where proname = 'is_read_only' and pronamespace = 'private'::regnamespace;
-- Parte 3: deben ser 19 políticas (13 public + 6 storage) con is_read_only:
-- select schemaname, tablename, policyname, cmd,
--   (strpos(coalesce(qual,'') || coalesce(with_check,''), 'is_read_only') > 0) as tiene_guard
-- from pg_policies
-- where policyname in ('clients_insert','clients_update','contracts_insert','contracts_update',
--   'expenses_update','loans_update','route_clients_delete','route_clients_insert',
--   'route_clients_update','route_collectors_delete','route_collectors_insert',
--   'routes_insert','routes_update','contratos_insert','contratos_update','contratos_delete',
--   'collateral_write','collateral_update','collateral_delete')
-- order by schemaname, tablename, policyname;
-- Misterio clients (grant de escritura de authenticated sobre clients):
-- select has_table_privilege('authenticated', 'public.clients', 'INSERT') as clientes_insert,
--   has_table_privilege('authenticated', 'public.clients', 'UPDATE') as clientes_update,
--   has_table_privilege('authenticated', 'public.contracts', 'INSERT') as contratos_insert,
--   has_table_privilege('authenticated', 'public.loans', 'UPDATE') as prestamos_update;
