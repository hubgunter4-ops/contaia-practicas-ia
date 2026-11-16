-- ALINEACIÓN SUPABASE (solo registro de versión, NO aplicar de nuevo).
-- Esta migración YA está aplicada en NoraCFDI (rjdhfajtttejskhuplzq), donde quedó
-- registrada con la versión 20261019085208. Su contenido es idéntico al archivo local original
-- 20261019031500_alias_service_bridge.sql (versión local 20261019031500), que se aplicó en remoto con otro timestamp y por eso el
-- check "Supabase Preview" reportaba "Remote migration versions not found in
-- local migrations directory". Este archivo existe únicamente para que el listado
-- local cubra la versión remota; no cambia el esquema si se vuelve a evaluar.
-- No borrar ni el archivo original ni este: ambos forman parte del historial.

create or replace function public.resolve_login_email_for_service(login_identifier text)
returns text
language sql
stable
security definer
set search_path = private
as $$
  select private.resolve_login_email(login_identifier);
$$;

revoke all on function public.resolve_login_email_for_service(text) from public, anon, authenticated;
grant execute on function public.resolve_login_email_for_service(text) to service_role;
