-- Bloque 62: licencias del software de escritorio (Fase 6).
--
-- Una fila por licencia comprada: la llave NUNCA se guarda en texto
-- plano, solo su hash SHA-256 (key_hash). La llave se deriva de forma
-- determinista del id de la sesión de Stripe + LICENSE_KEY_SECRET
-- (secreto solo del servidor), así que la página de éxito del checkout
-- puede volver a calcularla sin que el texto plano viva en la base de
-- datos. El webhook de Stripe crea la fila al pago exitoso y la revoca
-- al cancelar la suscripción o al reembolsar el cargo.
--
-- La app de escritorio valida con correo + llave contra
-- POST /api/license/validate, que consulta con la service_role del
-- servidor (la validación ocurre antes de iniciar sesión, así que la
-- RLS por usuario no aplica ahí). La RLS existe para que un usuario
-- autenticado solo pueda leer sus propias licencias (user_id) desde
-- el cliente; insertar/actualizar/borrar solo lo hace el servidor
-- (service_role, que no pasa por RLS). user_id es nulo hasta que el
-- comprador vincule su cuenta (pendiente: flujo de vinculación).
create table public.licenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  email text not null,
  key_hash text not null,
  status text not null default 'active',
  plan text not null default 'desktop',
  stripe_customer_id text,
  stripe_subscription_id text,
  stripe_session_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_validated_at timestamptz,
  revoked_at timestamptz,
  constraint licenses_email_format check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  constraint licenses_key_hash_format check (key_hash ~ '^[0-9a-f]{64}$'),
  constraint licenses_status check (status in ('active', 'revoked', 'refunded')),
  constraint licenses_plan check (plan in ('desktop')),
  constraint licenses_key_hash_unique unique (key_hash),
  constraint licenses_session_unique unique (stripe_session_id)
);

create index licenses_owner_created_idx
  on public.licenses (user_id, created_at desc);
create index licenses_customer_idx
  on public.licenses (stripe_customer_id);
create index licenses_subscription_idx
  on public.licenses (stripe_subscription_id);

alter table public.licenses enable row level security;

revoke all on table public.licenses from public, anon, authenticated;
grant select on table public.licenses to authenticated;

create policy licenses_select_own
  on public.licenses for select to authenticated
  using ((select auth.uid()) = user_id);
