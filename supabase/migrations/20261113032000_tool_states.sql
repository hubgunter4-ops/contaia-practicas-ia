-- Bloque 53: persistencia fuera de la sesión (Fase 3 de Papeles y cimiento
-- del software). Una fila por usuario y herramienta con el estado ya
-- saneado por cada módulo: borradores y decisiones de Pólizas, asientos
-- del Libro diario, entradas de Conciliación, revisión DIOT (incluida la
-- elección del manifiesto) y papeles de trabajo. Solo el estado, nunca
-- XML, nunca el sello completo del CFDI (solo selloFin cuando el módulo
-- lo guarda), nunca e.firma, CSD ni contraseñas. Tope de 900 KB por fila,
-- como cfdi_analysis_runs: lo que no cabe sigue viviendo solo en la
-- sesión y el guardado en servidor lo rechaza como demasiado grande.
create table public.tool_states (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  tool_key text not null,
  state jsonb not null default '{}'::jsonb,
  schema_version text not null,
  updated_at timestamptz not null default now(),
  constraint tool_states_tool_key check (tool_key in ('journal', 'ledger', 'reconciliation', 'diot', 'workpapers')),
  constraint tool_states_schema_version_length check (char_length(schema_version) between 1 and 120),
  constraint tool_states_state_object check (
    jsonb_typeof(state) = 'object'
    and octet_length(state::text) <= 900000
  ),
  constraint tool_states_unique_owner_tool unique (user_id, tool_key)
);

create index tool_states_owner_updated_idx
  on public.tool_states (user_id, updated_at desc);

alter table public.tool_states enable row level security;

revoke all on table public.tool_states from public, anon, authenticated;
grant select, insert, update, delete on table public.tool_states to authenticated;

create policy tool_states_select_own
  on public.tool_states for select to authenticated
  using ((select auth.uid()) = user_id);

create policy tool_states_insert_own
  on public.tool_states for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy tool_states_update_own
  on public.tool_states for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy tool_states_delete_own
  on public.tool_states for delete to authenticated
  using ((select auth.uid()) = user_id);
