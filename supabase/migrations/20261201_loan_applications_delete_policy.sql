-- Falla 10 (prueba funcional 2026-12-01): loan_applications no tenía política
-- RLS de DELETE, así que el botón "Eliminar solicitud" y la cascada al borrar
-- un cliente fallaban con "permission denied for table loan_applications".
-- Esta política permite borrar solo al propietario del negocio.
-- Aplicada en producción (Supabase) el 2026-12-01.
create policy loan_applications_delete on public.loan_applications
  for delete to authenticated
  using (
    business_id = (select private.current_business_id())
    and (select private.is_owner())
  );

-- La política sola no bastó: el rol authenticated solo tenía SELECT en esta
-- tabla. Sin el GRANT, el borrado seguía denegado. Aplicado el 2026-12-01.
grant delete on public.loan_applications to authenticated;
