-- MIGRACIÓN SEC-042 — portfolio_risk_report: filtro explícito de negocio
-- Fecha: 2026-12-02
-- Hallazgo: la función calculaba v_biz := private.current_business_id() y
-- rechazaba si era nulo, pero NUNCA usaba v_biz en ninguna consulta.
-- Las 4 consultas leían public.collection_accounts y public.loan_balances
-- sin filtrar por negocio, y ambas vistas son de postgres (superusuario),
-- por lo que el RLS de las tablas base no se aplica al leerlas.
-- Resultado: cualquier usuario autenticado de cualquier negocio veía los
-- totales de cartera de TODOS los negocios (vigente, vencida, PAR,
-- castigos, por colaborador y por producto).
-- Exposición medida 2026-12-02: el otro negocio tenía 2 préstamos activos
-- (capital RD$1,916.67) mezclados en el reporte de CAPITALIA, y viceversa.
-- Arreglo: filtro business_id = v_biz en las 4 consultas. La función sigue
-- siendo SECURITY INVOKER y STABLE, como era. Aplicado en vivo 2026-12-02
-- 13:32–13:34 AST y verificado con lectura estructurada (4/4 filtros true,
-- prosecdef = false). Esta migración deja el arreglo guardado en el repo.
-- La función NO tenía definición en el repo antes de esta migración.

CREATE OR REPLACE FUNCTION public.portfolio_risk_report()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
declare
  v_biz uuid := private.current_business_id();
  v_vigente numeric; v_vencida numeric; v_total numeric; v_par numeric;
  v_castigos_count int; v_castigos_monto numeric;
  v_por_colaborador jsonb; v_por_producto jsonb;
begin
  if v_biz is null then raise exception 'No autorizado' using errcode = '42501'; end if;

  select coalesce(sum(total_pending) filter (where days_overdue = 0), 0),
         coalesce(sum(total_pending) filter (where days_overdue > 0), 0)
    into v_vigente, v_vencida
    from public.collection_accounts where business_id = v_biz;
  v_total := v_vigente + v_vencida;
  v_par := case when v_total > 0 then round(v_vencida / v_total * 100, 1) else 0 end;

  select count(*), coalesce(sum(total_pending), 0) into v_castigos_count, v_castigos_monto
    from public.collection_accounts where collection_override = 'written_off' and business_id = v_biz;

  select coalesce(jsonb_agg(jsonb_build_object('colaborador_name', full_name, 'total_pending', total_pending)), '[]'::jsonb)
    into v_por_colaborador
    from (
      select coalesce(p.full_name, 'Sin asignar') as full_name, sum(ca.total_pending) as total_pending
        from public.collection_accounts ca left join public.profiles p on p.id = ca.assigned_to
         where ca.business_id = v_biz
         group by p.full_name order by sum(ca.total_pending) desc
    ) x;

  select coalesce(jsonb_agg(jsonb_build_object('loan_type', loan_type, 'total_pending', total_pending)), '[]'::jsonb) into v_por_producto
    from (select loan_type, sum(pending_principal + pending_interest + pending_late_fee) as total_pending
      from public.loan_balances where status = 'active' and business_id = v_biz group by loan_type) x;

  return jsonb_build_object(
    'cartera_vigente', v_vigente, 'cartera_vencida', v_vencida, 'cartera_total', v_total, 'par', v_par,
    'castigos_count', v_castigos_count, 'castigos_monto', v_castigos_monto,
    'por_colaborador', v_por_colaborador, 'por_producto', v_por_producto
  );
end;
$function$;
