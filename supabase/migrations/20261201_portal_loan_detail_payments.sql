-- Parche aplicado en producción 2026-12-01: portal_get_loan_detail no devolvía
-- la clave 'payments' y el frontend hacía data.payments.length, lo que dejaba
-- el detalle del préstamo del portal en pantalla en blanco. Esta versión agrega
-- 'payments' (incluidos los anulados) desde public.payments.
BEGIN;
CREATE OR REPLACE FUNCTION public.portal_get_loan_detail(p_token text, p_loan_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_client uuid; v_out jsonb;
begin
  select client_id into v_client from private.portal_resolve_token(p_token);
  if v_client is null then raise exception 'Sesión expirada. Vuelve a entrar.'; end if;
  if not exists (select 1 from public.loans where id = p_loan_id and client_id = v_client and deleted_at is null) then
    raise exception 'Préstamo no encontrado';
  end if;
  select jsonb_build_object(
    'loan', (select jsonb_build_object('id', l.id, 'loan_number', l.loan_number, 'status', l.status, 'principal', l.principal, 'current_principal', l.current_principal, 'interest_rate', l.interest_rate, 'frequency', l.frequency, 'first_payment_date', l.first_payment_date) from public.loans l where l.id = p_loan_id and l.deleted_at is null),
    'installments', coalesce((select jsonb_agg(jsonb_build_object(
      'number', i.number, 'due_date', i.due_date, 'total_due', i.total_due, 'total_paid', i.total_paid, 'total_pending', i.total_pending, 'effective_status', i.effective_status
    ) order by i.number) from public.installment_details i where i.loan_id = p_loan_id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
      'receipt_number', p.receipt_number, 'paid_at', p.paid_at, 'total_amount', p.total_amount,
      'payment_type', p.payment_type, 'payment_method', p.payment_method, 'status', p.status
    ) order by p.paid_at desc, p.receipt_number desc) from public.payments p where p.loan_id = p_loan_id), '[]'::jsonb)
  ) into v_out;
  return v_out;
end
$function$;
COMMIT;
