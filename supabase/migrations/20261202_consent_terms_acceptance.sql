-- Consentimiento de términos y privacidad — 2026-12-02
-- Las columnas profiles.terms_accepted_at y profiles.terms_version ya existen en vivo
-- (lote 14-nov) pero nada las leía ni las escribía. Esta migración las documenta
-- (idempotente) y crea la RPC que registra la aceptación. No se toca el trigger
-- private.handle_new_user: el registro se hace desde el frente tras verificar el
-- correo (Signup) o desde la pantalla de consentimiento (Google y usuarios actuales).
alter table public.profiles add column if not exists terms_accepted_at timestamptz;
alter table public.profiles add column if not exists terms_version text;

create or replace function public.record_terms_acceptance(p_version text)
returns void
language sql
volatile
security definer
set search_path to ''
as $function$
  update public.profiles
     set terms_accepted_at = now(),
         terms_version = nullif(btrim(p_version), '')
   where id = (select auth.uid());
$function$;

revoke all on function public.record_terms_acceptance(text) from public;
grant execute on function public.record_terms_acceptance(text) to authenticated;
