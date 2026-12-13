-- Total a cobrar pendiente guardado en cada pago (2026-12-13, pedido de JC):
-- el recibo muestra al final el capital pendiente y el total pendiente
-- (capital + intereses + mora). Al registrar el pago, register_payment guarda
-- pending_total_after para que las reimpresiones desde Pagos también lo muestren.
-- Los pagos anteriores quedan en null (no se puede reconstruir hacia atrás).

alter table public.payments add column if not exists pending_total_after numeric;

create or replace view public.payment_details as
SELECT p.id,
    p.business_id,
    p.loan_id,
    l.loan_number,
    p.client_id,
    c.full_name AS client_name,
    c.phone AS client_phone,
    c.whatsapp AS client_whatsapp,
    p.receipt_number,
    p.payment_type,
    p.principal_amount,
    p.interest_amount,
    p.late_fee_amount,
    p.total_amount,
    p.paid_at,
    p.status,
    p.notes,
    p.device_info,
    p.created_by,
    cb.full_name AS created_by_name,
    p.voided_at,
    p.voided_by,
    vb.full_name AS voided_by_name,
    p.void_reason,
    p.pending_principal_after,
    p.next_due_date,
    p.next_installment_number,
    p.next_installment_amount,
    p.payment_method,
    p.pending_total_after
   FROM payments p
     LEFT JOIN loans l ON l.id = p.loan_id AND l.business_id = p.business_id
     LEFT JOIN clients c ON c.id = p.client_id AND c.business_id = p.business_id
     LEFT JOIN profiles cb ON cb.id = p.created_by
     LEFT JOIN profiles vb ON vb.id = p.voided_by;

-- CREATE OR REPLACE VIEW pierde security_invoker; se restaura.
alter view public.payment_details set (security_invoker = true);

-- register_payment vive solo en la base; se parcha con reemplazos protegidos
-- sobre su definición viva (falla sin tocar nada si las anclas no coinciden).
do $$
declare
  src text;
  patched text;
begin
  select pg_get_functiondef(oid) into src
  from pg_proc
  where proname = 'register_payment' and pronamespace = 'public'::regnamespace;
  if src is null then raise exception 'register_payment no encontrada'; end if;
  if position('pending_total_after' in src) > 0 then raise exception 'pending_total_after ya existe en register_payment'; end if;
  if (length(src) - length(replace(src, 'pending_principal_after, next_due_date,', ''))) / length('pending_principal_after, next_due_date,') <> 1 then
    raise exception 'Ancla A no aparece exactamente una vez';
  end if;
  if (length(src) - length(replace(src, 'v_newcp, v_next.due_date,', ''))) / length('v_newcp, v_next.due_date,') <> 1 then
    raise exception 'Ancla B no aparece exactamente una vez';
  end if;
  patched := replace(src,
    'pending_principal_after, next_due_date,',
    'pending_principal_after, pending_total_after, next_due_date,');
  patched := replace(patched,
    'v_newcp, v_next.due_date,',
    'v_newcp, greatest(coalesce((select sum(d.total_pending) from public.installment_details d where d.loan_id = p_loan_id and d.status <> ''paid''), 0), 0), v_next.due_date,');
  execute patched;
end $$;
