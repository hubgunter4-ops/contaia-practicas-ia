-- Bloque 46: medición de uso por usuario para el piloto del contador.
-- Una fila por acción medida: respuestas de Nora (servidor), guardados de
-- análisis CFDI y demás acciones que el servidor registra. Solo conteos,
-- tokens y metadatos sin identificadores fiscales: nunca XML, RFC, UUID de
-- CFDI, folios, e.firma ni contraseñas.
-- Sin aplicar en remoto todavía: la aplicación en NoraCFDI y la variable
-- PILOT_EXEMPT_USER_IDS en Vercel quedan fuera de este bloque.
create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  tool_key text not null,
  action text not null,
  quantity integer not null default 1,
  tokens_in integer,
  tokens_out integer,
  model text,
  provider text not null default 'local',
  duration_ms integer,
  metadata jsonb not null default '{}'::jsonb,
  constraint usage_events_tool_key_length check (char_length(tool_key) between 1 and 32),
  constraint usage_events_action_format check (action ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  constraint usage_events_quantity_non_negative check (quantity >= 0),
  constraint usage_events_tokens_non_negative check (
    (tokens_in is null or tokens_in >= 0)
    and (tokens_out is null or tokens_out >= 0)
  ),
  constraint usage_events_provider check (provider in ('local', 'gateway')),
  constraint usage_events_duration_non_negative check (duration_ms is null or duration_ms >= 0),
  constraint usage_events_metadata_object check (jsonb_typeof(metadata) = 'object')
);

create index usage_events_owner_created_idx
  on public.usage_events (user_id, created_at desc);
create index usage_events_tool_created_idx
  on public.usage_events (tool_key, created_at desc);

alter table public.usage_events enable row level security;

revoke all on table public.usage_events from public, anon, authenticated;
grant select, insert on table public.usage_events to authenticated;

create policy usage_events_select_own
  on public.usage_events for select to authenticated
  using ((select auth.uid()) = user_id);

create policy usage_events_insert_own
  on public.usage_events for insert to authenticated
  with check ((select auth.uid()) = user_id);
