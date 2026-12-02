-- MIGRACIÓN SEC-034 — create_loan: validación de montos y rangos en el servidor
-- Fecha: 2026-12-02. Autorizado por JC 2026-12-02 14:51 AST; tasa máx 100% y
-- renovación 1–99 confirmados 14:55 AST.
-- Hallazgo: create_loan validaba negocio, cliente, asignación, renovación,
-- plazo obligatorio, mora porcentual <= 100 y primera cuota >= inicio, pero
-- NO validaba principal > 0, tasa, plazo > 0, gracia >= 0 ni rango de
-- renovación: un préstamo de RD$0 o con tasa negativa pasaba por el servidor.
-- Los formularios ya limitan (principal min 0.01, tasa min 0 y max 100 en el
-- formulario simple, plazo min 1, gracia min 0, renovación min 1 max 99),
-- pero eso es solo HTML: el servidor no lo imponía.
-- Arreglo: 5 validaciones nuevas justo antes del INSERT. La función sigue
-- siendo SECURITY DEFINER y conserva el guard Fase 4B (is_read_only).
-- Aplicado en vivo 2026-12-02 14:58–14:59 AST y verificado con lectura
-- estructurada (5/5 checks true, guard_4b true, security definer true,
-- len 5761). Conteo previo: 0 de 11 préstamos existentes violan los límites.
-- La función NO tenía definición en el repo antes de esta migración.
-- Esta migración se reconstruyó desde la definición leída en vivo
-- (pg_get_functiondef, 2026-12-02 14:51–14:57 AST) + las 5 líneas nuevas.

CREATE OR REPLACE FUNCTION public.create_loan(p_client_id uuid, p_loan_type loan_type, p_principal numeric, p_interest_rate numeric, p_rate_basis rate_basis DEFAULT 'per_term'::rate_basis, p_amortization_method amortization_method DEFAULT 'fixed_on_principal'::amortization_method, p_frequency payment_frequency DEFAULT 'monthly'::payment_frequency, p_term_installments integer DEFAULT NULL::integer, p_start_date date DEFAULT NULL::date, p_first_payment_date date DEFAULT NULL::date, p_late_fee_type late_fee_type DEFAULT 'none'::late_fee_type, p_late_fee_value numeric DEFAULT 0, p_grace_days integer DEFAULT 0, p_notes text DEFAULT NULL::text, p_assigned_to uuid DEFAULT NULL::uuid, p_renewal_threshold_percent numeric DEFAULT 50, p_renewed_from_loan_id uuid DEFAULT NULL::uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_biz uuid := private.current_business_id();
  v_start date := coalesce(p_start_date, private.today());
  v_first date;
  v_basis public.rate_basis := p_rate_basis;
  v_method public.amortization_method := p_amortization_method;
  v_late_type public.late_fee_type := coalesce(p_late_fee_type, 'none');
  v_late_val numeric := coalesce(p_late_fee_value, 0);
  v_assigned uuid;
  v_loan_id uuid;
  v_number int;
begin
  if v_biz is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  if private.is_read_only() then raise exception 'Tu rol es de solo lectura' using errcode = '42501'; end if;
  if not exists (select 1 from public.clients where id = p_client_id and business_id = v_biz and deleted_at is null) then
    raise exception 'Cliente no encontrado';
  end if;
  if p_assigned_to is not null and p_assigned_to <> (select auth.uid()) and not private.is_owner() then
    raise exception 'Solo el propietario puede asignar el préstamo a otra persona' using errcode = '42501';
  end if;
  v_assigned := coalesce(p_assigned_to, (select auth.uid()));
  if p_renewed_from_loan_id is not null and not exists (
    select 1 from public.loans where id = p_renewed_from_loan_id and business_id = v_biz and client_id = p_client_id
  ) then
    raise exception 'El préstamo original de la renovación no es válido para este cliente';
  end if;
  if p_loan_type = 'interest_only' then
    v_basis := 'per_period'; v_method := null;
  elsif p_term_installments is null then
    raise exception 'El plazo es obligatorio para préstamos de capital + interés';
  end if;
  if v_late_type = 'none' then v_late_val := 0; end if;
  if v_late_type = 'percent' and v_late_val > 100 then raise exception 'La mora porcentual no puede superar 100%%'; end if;
  v_first := coalesce(p_first_payment_date, private.add_period(v_start, p_frequency, 1));
  if v_first < v_start then raise exception 'La fecha del primer pago no puede ser anterior a la fecha de inicio'; end if;
  if p_principal is null or p_principal <= 0 then raise exception 'El monto del préstamo debe ser mayor que cero'; end if;
  if p_interest_rate is null or p_interest_rate < 0 or p_interest_rate > 100 then raise exception 'La tasa de interés debe estar entre 0%% y 100%%'; end if;
  if p_term_installments is not null and p_term_installments <= 0 then raise exception 'El plazo debe ser mayor que cero'; end if;
  if coalesce(p_grace_days, 0) < 0 then raise exception 'Los días de gracia no pueden ser negativos'; end if;
  if coalesce(p_renewal_threshold_percent, 50) < 1 or coalesce(p_renewal_threshold_percent, 50) > 99 then raise exception 'El umbral de renovación debe estar entre 1%% y 99%%'; end if;

  insert into public.loans (business_id, client_id, loan_type, principal, current_principal, interest_rate, rate_basis,
    amortization_method, frequency, term_installments, start_date, first_payment_date,
    late_fee_type, late_fee_value, grace_days, notes, assigned_to,
    renewal_threshold_percent, renewed_from_loan_id)
  values (v_biz, p_client_id, p_loan_type, p_principal, p_principal, p_interest_rate, v_basis,
    v_method, p_frequency, p_term_installments, v_start, v_first,
    v_late_type, v_late_val, coalesce(p_grace_days, 0), nullif(btrim(p_notes), ''), v_assigned,
    coalesce(p_renewal_threshold_percent, 50), p_renewed_from_loan_id)
  returning id, loan_number into v_loan_id, v_number;

  insert into public.loan_installments (business_id, loan_id, number, due_date, principal_due, interest_due)
  select v_biz, v_loan_id, s.number, s.due_date, s.principal_due, s.interest_due
  from private.build_schedule(p_loan_type, v_method, p_principal, p_interest_rate, v_basis, p_frequency, p_term_installments, v_first) s;

  perform private.log_activity(v_biz, 'loan_created', 'loan', v_loan_id, p_client_id, v_loan_id, p_principal, jsonb_build_object('loan_number', v_number, 'loan_type', p_loan_type, 'principal', p_principal, 'interest_rate', p_interest_rate, 'term_installments', p_term_installments, 'frequency', p_frequency, 'first_payment_date', v_first));
  if p_renewed_from_loan_id is not null then
    perform private.log_activity(v_biz, 'loan_renewed', 'loan', v_loan_id, p_client_id, v_loan_id, p_principal,
    jsonb_build_object('loan_number', v_number, 'renewed_from_loan_id', p_renewed_from_loan_id));
  end if;

  perform private.award_points(v_biz, v_assigned, 'loan_disbursed', 'loan', v_loan_id, p_client_id, v_loan_id, null::jsonb);
  if p_renewed_from_loan_id is not null then
    perform private.award_points(v_biz, v_assigned, 'renewal_disbursed', 'loan', v_loan_id, p_client_id, v_loan_id, null::jsonb);
  end if;

  return v_loan_id;
end;
$function$;
