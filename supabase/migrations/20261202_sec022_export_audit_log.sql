-- SEC-022: registrar las exportaciones en el historial de actividad.
-- Antes, ni las exportaciones de reportes ni el respaldo completo dejaban
-- registro en /actividad. Ahora:
--   * public.log_report_export(p_format, p_tab, p_period_from, p_period_to)
--     nueva RPC que registra un reporte exportado (formato, pestaña y período).
--     La llama Reports.tsx después de cada descarga.
--   * public.export_business_backup() registra 'backup_exported' antes de
--     devolver el JSON (así la fila no queda dentro del propio respaldo) y
--     cambia de STABLE a VOLATILE porque ahora escribe.
-- Detalle aprobado por JC 2026-12-02: formato, pestaña y período.
-- Aplicado en vivo 2026-12-02; log_report_export len 715, backup len 3466->3590.

create or replace function public.log_report_export(p_format text, p_tab text, p_period_from date, p_period_to date)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_biz uuid := private.current_business_id();
begin
  if v_biz is null then raise exception 'No autorizado' using errcode = '42501'; end if;
  if p_format not in ('csv', 'xlsx', 'pdf') then raise exception 'Formato no válido'; end if;
  perform private.log_activity(v_biz, 'report_exported', 'report', null, null, null, null,
    jsonb_build_object('format', p_format, 'tab', p_tab, 'period_from', p_period_from, 'period_to', p_period_to));
end
$function$;

do $$
declare
  v_def text;
  v_anchor_ret text := 'return r;';
  v_anchor_stable text := 'STABLE SECURITY DEFINER';
  v_new text;
begin
  select pg_get_functiondef(oid) into v_def from pg_proc
  where proname = 'export_business_backup' and pronamespace = 'public'::regnamespace;
  if v_def is null then raise exception 'export_business_backup no existe'; end if;
  if array_length(string_to_array(v_def, v_anchor_ret), 1) <> 2 then
    raise exception 'el ancla return r debe aparecer exactamente 1 vez';
  end if;
  if array_length(string_to_array(v_def, v_anchor_stable), 1) <> 2 then
    raise exception 'el ancla STABLE SECURITY DEFINER debe aparecer exactamente 1 vez';
  end if;
  if position('backup_exported' in v_def) > 0 then
    raise exception 'el registro del respaldo ya existe, no se aplica dos veces';
  end if;
  v_new := replace(v_def, v_anchor_ret, 'perform private.log_activity(v_biz, ''backup_exported'', ''business'', v_biz, null, null, null, jsonb_build_object(''format'', ''json''));' || chr(10) || v_anchor_ret);
  v_new := replace(v_new, v_anchor_stable, 'SECURITY DEFINER');
  execute v_new;
end $$;
