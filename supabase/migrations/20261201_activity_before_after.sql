-- Falla 11 (prueba funcional 2026-12-01): el historial de actividad no guardaba
-- antes/después. private.log_activity acepta p_before/p_after, pero
-- private.log_client_activity no los pasaba. Aplicado en producción el 2026-12-01.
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
    v_after := to_jsonb(new) - 'updated_at';
  elsif new.deleted_at is not null and old.deleted_at is null then
    v_action := 'client_deleted';
    v_before := to_jsonb(old) - 'updated_at';
    v_after := null;
  elsif (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at')
    and (old.full_name, old.phone, old.status, old.assigned_to) is not distinct from (new.full_name, new.phone, new.status, new.assigned_to) then
    v_action := 'client_updated';
    v_before := to_jsonb(old) - 'updated_at';
    v_after := to_jsonb(new) - 'updated_at';
  else
    return new;
  end if;
  perform private.log_activity(new.business_id, v_action, 'client', new.id, new.id, null, null,
    jsonb_build_object('name', new.full_name), v_before, v_after);
  return new;
end
$function$;

-- Lote 2 (aplicado en producción el 2026-12-01, verificación por SELECT de
-- pg_get_functiondef: las 5 llamadas log_activity ya llevan antes/después).
-- Cada bloque reemplaza SOLO la llamada log_activity de su función y no cambia
-- nada si el patrón no coincide. No reescriben las funciones completas.
-- register_payment: antes = préstamo y cuotas antes del pago (l, v_before);
-- después = préstamo y cuotas después (v_newcp, v_new_status, v_changed).
-- void_payment: antes = pago activo y préstamo con el pago aplicado (l);
-- después = pago anulado y préstamo restaurado a p.state_before.
-- create_loan: antes = NULL; después = datos del préstamo nuevo.
-- set_application_status: antes = estado anterior (a.status);
-- después = estado nuevo (p_status) y motivo.
-- update_loan_terms: los objetos old/new que ya estaban en p_details pasan
-- a p_before/p_after; p_details queda en NULL.

do $do$
declare
  def text;
  pat text := $re$perform private\.log_activity\(v_biz, 'payment_registered', 'payment', v_payment_id, l\.client_id, p_loan_id,\s+t_cap \+ t_int \+ t_mora, jsonb_build_object\('receipt_number', v_receipt, 'type', p_payment_type\)\);$re$;
  rep text := $rep$perform private.log_activity(v_biz, 'payment_registered', 'payment', v_payment_id, l.client_id, p_loan_id, t_cap + t_int + t_mora, jsonb_build_object('receipt_number', v_receipt, 'type', p_payment_type), jsonb_build_object('loan', jsonb_build_object('current_principal', l.current_principal, 'status', l.status), 'installments', v_before), jsonb_build_object('loan', jsonb_build_object('current_principal', v_newcp, 'status', v_new_status), 'installments', v_changed));$rep$;
begin
  select pg_get_functiondef(oid) into def from pg_proc where proname = 'register_payment' and pronamespace = 'public'::regnamespace;
  if not (def ~ pat) then raise exception 'register_payment: call pattern not found'; end if;
  def := regexp_replace(def, pat, rep);
  execute def;
end
$do$;

do $do$
declare
  def text;
  pat text := $re$perform private\.log_activity\(v_biz, 'payment_voided', 'payment', p\.id, p\.client_id, p\.loan_id, p\.total_amount,\s+jsonb_build_object\('receipt_number', p\.receipt_number, 'reason', v_reason\)\);$re$;
  rep text := $rep$perform private.log_activity(v_biz, 'payment_voided', 'payment', p.id, p.client_id, p.loan_id, p.total_amount, jsonb_build_object('receipt_number', p.receipt_number, 'reason', v_reason), jsonb_build_object('payment', jsonb_build_object('status', 'active', 'total_amount', p.total_amount, 'receipt_number', p.receipt_number), 'loan', jsonb_build_object('current_principal', l.current_principal, 'status', l.status)), jsonb_build_object('payment', jsonb_build_object('status', 'voided', 'total_amount', p.total_amount, 'receipt_number', p.receipt_number, 'reason', v_reason), 'loan', jsonb_build_object('current_principal', (p.state_before -> 'loan' ->> 'current_principal')::numeric, 'status', (p.state_before -> 'loan' ->> 'status'))));$rep$;
begin
  select pg_get_functiondef(oid) into def from pg_proc where proname = 'void_payment' and pronamespace = 'public'::regnamespace;
  if not (def ~ pat) then raise exception 'void_payment: call pattern not found'; end if;
  def := regexp_replace(def, pat, rep);
  execute def;
end
$do$;

do $do$
declare
  def text;
  pat text := $re$perform private\.log_activity\(v_biz, 'loan_created', 'loan', v_loan_id, p_client_id, v_loan_id, p_principal,\s+jsonb_build_object\('loan_number', v_number, 'type', p_loan_type\)\);$re$;
  rep text := $rep$perform private.log_activity(v_biz, 'loan_created', 'loan', v_loan_id, p_client_id, v_loan_id, p_principal, jsonb_build_object('loan_number', v_number, 'type', p_loan_type), null, jsonb_build_object('loan_number', v_number, 'type', p_loan_type, 'principal', p_principal, 'interest_rate', p_interest_rate, 'term_installments', p_term_installments, 'frequency', p_frequency, 'start_date', v_start, 'first_payment_date', v_first));$rep$;
begin
  select pg_get_functiondef(oid) into def from pg_proc where proname = 'create_loan' and pronamespace = 'public'::regnamespace;
  if not (def ~ pat) then raise exception 'create_loan: call pattern not found'; end if;
  def := regexp_replace(def, pat, rep);
  execute def;
end
$do$;

do $do$
declare
  def text;
  pat text := $re$perform private\.log_activity\(v_biz, 'application_' \|\| p_status, 'loan_application', p_id, a\.client_id, null, a\.requested_amount,\s+jsonb_build_object\('from', a\.status, 'reason', p_reason\)\);$re$;
  rep text := $rep$perform private.log_activity(v_biz, 'application_' || p_status, 'loan_application', p_id, a.client_id, null, a.requested_amount, jsonb_build_object('from', a.status, 'reason', p_reason), jsonb_build_object('status', a.status), jsonb_build_object('status', p_status, 'reason', p_reason));$rep$;
begin
  select pg_get_functiondef(oid) into def from pg_proc where proname = 'set_application_status' and pronamespace = 'public'::regnamespace;
  if not (def ~ pat) then raise exception 'set_application_status: call pattern not found'; end if;
  def := regexp_replace(def, pat, rep);
  execute def;
end
$do$;

do $do$
declare
  def text;
  pat text := $re$perform private\.log_activity\(v_biz, 'loan_updated', 'loan', p_loan_id, l\.client_id, p_loan_id, v_principal,\s+jsonb_build_object\(\s+'old', jsonb_build_object\('principal', v_old_principal, 'interest_rate', v_old_rate, 'term_installments', v_old_term, 'frequency', v_old_freq\),\s+'new', jsonb_build_object\('principal', v_principal, 'interest_rate', v_rate, 'term_installments', v_term, 'frequency', v_freq\)\)\);$re$;
  rep text := $rep$perform private.log_activity(v_biz, 'loan_updated', 'loan', p_loan_id, l.client_id, p_loan_id, v_principal, null, jsonb_build_object('principal', v_old_principal, 'interest_rate', v_old_rate, 'term_installments', v_old_term, 'frequency', v_old_freq), jsonb_build_object('principal', v_principal, 'interest_rate', v_rate, 'term_installments', v_term, 'frequency', v_freq));$rep$;
begin
  select pg_get_functiondef(oid) into def from pg_proc where proname = 'update_loan_terms' and pronamespace = 'public'::regnamespace;
  if not (def ~ pat) then raise exception 'update_loan_terms: call pattern not found'; end if;
  def := regexp_replace(def, pat, rep);
  execute def;
end
$do$;

-- Corrección 2026-12-01 19:12 AST (aplicada en producción y verificada por
-- SELECT de pg_get_functiondef): en register_payment el Después usaba
-- v_changed, que guarda los valores ANTERIORES de las cuotas que cambiaron,
-- así que la cuota pagada se veía todavía como "pending" en el Después.
-- Ahora el Después usa una foto actual de las cuotas (subconsulta sobre
-- public.loan_installments). El Antes sigue usando v_before.

do $do$
declare
  def text;
  pat text := $re$'installments', v_changed\)\);$re$;
  rep text := $rep$'installments', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'principal_due', x.principal_due, 'interest_due', x.interest_due, 'late_fee_due', x.late_fee_due, 'principal_paid', x.principal_paid, 'interest_paid', x.interest_paid, 'late_fee_paid', x.late_fee_paid, 'status', x.status)), '[]'::jsonb) from public.loan_installments x where x.loan_id = p_loan_id)));$rep$;
begin
  select pg_get_functiondef(oid) into def from pg_proc where proname = 'register_payment' and pronamespace = 'public'::regnamespace;
  if not (def ~ pat) then raise exception 'register_payment: after-installments pattern not found'; end if;
  def := regexp_replace(def, pat, rep);
  execute def;
end
$do$;
