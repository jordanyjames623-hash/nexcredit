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
